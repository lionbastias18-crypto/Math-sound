import type {
  InstrumentDef,
  NoteEvent,
  SampleEditParams,
  StudioProject,
  SynthParams,
  Track,
} from '../types/studio';
import { DEFAULT_SAMPLE_EDIT, findInstrument } from './instruments';
import { getActiveTrackNotes, midiToFrequency } from './musicTheory';

interface TrackNodes {
  input: GainNode;
  filter: BiquadFilterNode;
  drive: WaveShaperNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  pan: StereoPannerNode;
  volume: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  analyser: AnalyserNode;
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, Math.min(1, amount)) * 80;
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = k === 0 ? x : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1.5): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function createImpulseResponse(ctx: BaseAudioContext, decaySec: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1024, Math.floor(rate * Math.max(0.4, Math.min(5.0, decaySec))));
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.4);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
  }
  return impulse;
}

function interpolateAutomation(points: Array<{ time: number; value: number }>, tNorm: number): number {
  if (!points.length) return 1;
  const sorted = [...points].sort((a, b) => a.time - b.time);
  if (tNorm <= sorted[0].time) return sorted[0].value;
  if (tNorm >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (tNorm >= a.time && tNorm <= b.time) {
      const f = (tNorm - a.time) / Math.max(1e-5, b.time - a.time);
      return a.value + (b.value - a.value) * f;
    }
  }
  return 1;
}

function triggerSynthVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  synth: SynthParams,
  midi: number,
  velocity: number,
  startTime: number,
  durationSec: number,
  tuningHz: number
): void {
  const freq = midiToFrequency(midi, tuningHz);
  const vel = Math.max(0.05, Math.min(1, velocity));

  // Specialized drum synthesis
  if (synth.isDrum) {
    const outGain = ctx.createGain();
    outGain.connect(dest);

    if (synth.drumType === 'kick') {
      const osc = ctx.createOscillator();
      osc.type = synth.waveform;
      const baseFreq = Math.max(42, Math.min(95, freq * 0.45));
      osc.frequency.setValueAtTime(baseFreq * 3.2, startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, startTime + 0.055);
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, baseFreq * 0.65), startTime + Math.max(0.18, synth.decay));
      outGain.gain.setValueAtTime(vel * 1.15, startTime);
      outGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.15, synth.decay + synth.release));
      osc.connect(outGain);
      osc.start(startTime);
      osc.stop(startTime + Math.max(0.2, synth.decay + synth.release + 0.05));

      if (synth.noiseMix > 0.02) {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = noiseBuffer;
        const nFilter = ctx.createBiquadFilter();
        nFilter.type = 'lowpass';
        nFilter.frequency.setValueAtTime(1600, startTime);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(vel * synth.noiseMix * 0.5, startTime);
        nGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.04);
        nSrc.connect(nFilter).connect(nGain).connect(outGain);
        nSrc.start(startTime);
        nSrc.stop(startTime + 0.06);
      }
      return;
    }

    if (synth.drumType === 'snare' || synth.drumType === 'hihat' || synth.drumType === 'clap') {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = synth.filterType;
      filter.frequency.setValueAtTime(synth.filterCutoff, startTime);
      filter.Q.setValueAtTime(synth.filterResonance, startTime);

      const dur = Math.max(0.04, synth.decay + synth.release * 0.5);
      if (synth.drumType === 'clap') {
        outGain.gain.setValueAtTime(0.001, startTime);
        outGain.gain.linearRampToValueAtTime(vel * 0.85, startTime + 0.003);
        outGain.gain.exponentialRampToValueAtTime(0.25 * vel, startTime + 0.015);
        outGain.gain.linearRampToValueAtTime(vel * 0.9, startTime + 0.022);
        outGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      } else {
        outGain.gain.setValueAtTime(vel * (synth.drumType === 'hihat' ? 0.55 : 0.82), startTime);
        outGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      }
      nSrc.connect(filter).connect(outGain);
      nSrc.start(startTime);
      nSrc.stop(startTime + dur + 0.03);

      if (synth.drumType === 'snare') {
        const body = ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(195, startTime);
        body.frequency.exponentialRampToValueAtTime(110, startTime + 0.09);
        const bGain = ctx.createGain();
        bGain.gain.setValueAtTime(vel * 0.5, startTime);
        bGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.11);
        body.connect(bGain).connect(dest);
        body.start(startTime);
        body.stop(startTime + 0.13);
      }
      return;
    }

    // Tom / modular perc
    const osc = ctx.createOscillator();
    osc.type = synth.waveform;
    const base = Math.max(70, Math.min(880, freq));
    osc.frequency.setValueAtTime(base * 1.45, startTime);
    osc.frequency.exponentialRampToValueAtTime(base, startTime + 0.08);
    const dur = Math.max(0.07, synth.decay + synth.release);
    outGain.gain.setValueAtTime(vel * 0.72, startTime);
    outGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(outGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.04);
    return;
  }

  // Melodic/harmonic polyphonic synth voice
  const filter = ctx.createBiquadFilter();
  filter.type = synth.filterType;
  const baseCutoff = Math.max(80, Math.min(18000, synth.filterCutoff));
  filter.frequency.setValueAtTime(baseCutoff, startTime);
  filter.frequency.linearRampToValueAtTime(
    Math.max(80, Math.min(18000, baseCutoff + synth.filterEnvAmount * vel)),
    startTime + Math.max(0.005, synth.attack)
  );
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(80, baseCutoff),
    startTime + Math.max(0.02, synth.attack + synth.decay)
  );
  filter.Q.setValueAtTime(Math.max(0.4, Math.min(18, synth.filterResonance)), startTime);

  const envGain = ctx.createGain();
  const a = Math.max(0.002, synth.attack);
  const d = Math.max(0.01, synth.decay);
  const s = Math.max(0.001, Math.min(1, synth.sustain));
  const r = Math.max(0.02, synth.release);
  const noteOff = startTime + Math.max(0.04, durationSec);
  const peak = vel * (0.38 / Math.sqrt(Math.max(1, synth.unisonVoices)));

  envGain.gain.setValueAtTime(0.0001, startTime);
  envGain.gain.linearRampToValueAtTime(peak, startTime + a);
  envGain.gain.linearRampToValueAtTime(Math.max(0.0001, peak * s), startTime + a + d);
  envGain.gain.setValueAtTime(Math.max(0.0001, peak * s), noteOff);
  envGain.gain.exponentialRampToValueAtTime(0.0001, noteOff + r);

  filter.connect(envGain).connect(dest);

  const stopTime = noteOff + r + 0.05;
  const voices = Math.max(1, Math.min(4, Math.round(synth.unisonVoices)));
  const oscs: OscillatorNode[] = [];

  for (let v = 0; v < voices; v++) {
    const spread = voices === 1 ? 0 : ((v / (voices - 1)) * 2 - 1) * synth.detuneCents;
    const osc = ctx.createOscillator();
    osc.type = synth.waveform;
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime(spread, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(stopTime);
    oscs.push(osc);
  }

  if (synth.secondaryMix > 0.02) {
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = synth.secondaryWaveform;
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.setValueAtTime(synth.detuneCents * 0.5, startTime);
    g2.gain.setValueAtTime(synth.secondaryMix * 0.6, startTime);
    osc2.connect(g2).connect(filter);
    osc2.start(startTime);
    osc2.stop(stopTime);
    oscs.push(osc2);
  }

  if (synth.noiseMix > 0.02) {
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(synth.noiseMix * 0.3, startTime);
    nSrc.connect(nGain).connect(filter);
    nSrc.start(startTime);
    nSrc.stop(stopTime);
  }

  if (synth.lfoDepth > 0.01 && synth.lfoRate > 0.05) {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(synth.lfoRate, startTime);
    if (synth.lfoTarget === 'pitch') {
      lfoGain.gain.setValueAtTime(synth.lfoDepth * 45, startTime);
      for (const o of oscs) lfo.connect(lfoGain).connect(o.detune);
    } else if (synth.lfoTarget === 'filter') {
      lfoGain.gain.setValueAtTime(synth.lfoDepth * 1600, startTime);
      lfo.connect(lfoGain).connect(filter.frequency);
    } else {
      lfoGain.gain.setValueAtTime(synth.lfoDepth * peak * 0.45, startTime);
      lfo.connect(lfoGain).connect(envGain.gain);
    }
    lfo.start(startTime);
    lfo.stop(stopTime);
  }
}

function triggerSampleVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  edit: SampleEditParams,
  baseMidi: number,
  midi: number,
  velocity: number,
  startTime: number,
  durationSec: number
): void {
  const activeBuf = edit.reverse ? reverseBuffer(ctx, buffer) : buffer;
  const src = ctx.createBufferSource();
  src.buffer = activeBuf;

  const semitones = (midi - baseMidi) + edit.pitchSemitones;
  src.playbackRate.setValueAtTime(
    Math.max(0.15, Math.min(8, edit.playbackRate * Math.pow(2, semitones / 12))),
    startTime
  );

  const trimStartSec = Math.max(0, Math.min(0.98, edit.trimStart)) * activeBuf.duration;
  const trimEndSec = Math.max(trimStartSec + 0.02, Math.min(1, edit.trimEnd) * activeBuf.duration);

  if (edit.loopEnabled) {
    src.loop = true;
    src.loopStart = Math.max(trimStartSec, Math.min(trimEndSec - 0.01, edit.loopStart * activeBuf.duration));
    src.loopEnd = Math.max(src.loopStart + 0.01, Math.min(trimEndSec, edit.loopEnd * activeBuf.duration));
  }

  let peak = 1;
  if (edit.normalized) {
    let maxAbs = 0;
    for (let ch = 0; ch < activeBuf.numberOfChannels; ch++) {
      const data = activeBuf.getChannelData(ch);
      for (let i = 0; i < data.length; i += 8) {
        const a = Math.abs(data[i]);
        if (a > maxAbs) maxAbs = a;
      }
    }
    if (maxAbs > 0.001) peak = Math.min(4, 0.92 / maxAbs);
  }

  const g = ctx.createGain();
  const vol = Math.max(0.001, velocity * edit.gain * peak * 0.85);
  const stopAt = startTime + Math.max(0.06, durationSec);
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(vol, startTime + 0.008);
  g.gain.setValueAtTime(vol, stopAt);
  g.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.08);

  src.connect(g).connect(dest);
  if (edit.loopEnabled) {
    src.start(startTime, trimStartSec);
    src.stop(stopAt + 0.1);
  } else {
    src.start(startTime, trimStartSec, Math.max(0.02, trimEndSec - trimStartSec));
    src.stop(stopAt + 0.1);
  }
}

function reverseBuffer(ctx: BaseAudioContext, source: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const src = source.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[src.length - 1 - i];
    }
  }
  return out;
}

class StudioAudioEngine {
  public ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayReturn: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private trackNodes = new Map<string, TrackNodes>();
  private sampleBuffers = new Map<string, AudioBuffer>();
  private reverbDecayCached = 2.2;

  // Live scheduling state
  private isPlaying = false;
  private loopEnabled = true;
  private currentBeat = 0;
  private lastTickTime = 0;
  private schedulerTimer: number | null = null;
  private scheduledUntilBeat = 0;
  private currentProject: StudioProject | null = null;
  private customInstruments: InstrumentDef[] = [];
  private latencyHint: AudioContextLatencyCategory = 'interactive';
  private mediaDest: MediaStreamAudioDestinationNode | null = null;

  public onPlayheadUpdate?: (beat: number, playing: boolean) => void;

  public setLatencyHint(hint: AudioContextLatencyCategory): void {
    this.latencyHint = hint;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: this.latencyHint });
      this.noiseBuffer = createNoiseBuffer(this.ctx, 1.5);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -10;
      this.masterCompressor.knee.value = 18;
      this.masterCompressor.ratio.value = 4;
      this.masterCompressor.attack.value = 0.008;
      this.masterCompressor.release.value = 0.14;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 1024;
      this.masterAnalyser.smoothingTimeConstant = 0.78;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = createImpulseResponse(this.ctx, this.reverbDecayCached);
      this.reverbReturn = this.ctx.createGain();
      this.reverbReturn.gain.value = 0.55;
      this.reverbNode.connect(this.reverbReturn).connect(this.masterGain);

      this.delayNode = this.ctx.createDelay(2.0);
      this.delayNode.delayTime.value = 0.375;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.36;
      this.delayReturn = this.ctx.createGain();
      this.delayReturn.gain.value = 0.45;
      this.delayNode.connect(this.delayFeedback).connect(this.delayNode);
      this.delayNode.connect(this.delayReturn).connect(this.masterGain);

      this.masterGain.connect(this.masterCompressor).connect(this.masterAnalyser).connect(this.ctx.destination);
      this.trackNodes.clear();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getMediaStreamDestination(): MediaStreamAudioDestinationNode {
    const ctx = this.ensureContext();
    if (!this.mediaDest) {
      this.mediaDest = ctx.createMediaStreamDestination();
      this.masterAnalyser?.connect(this.mediaDest);
    }
    return this.mediaDest;
  }

  public registerSampleBuffer(id: string, buffer: AudioBuffer): void {
    this.sampleBuffers.set(id, buffer);
  }

  public getSampleBuffer(id: string): AudioBuffer | undefined {
    return this.sampleBuffers.get(id);
  }

  public removeSampleBuffer(id: string): void {
    this.sampleBuffers.delete(id);
  }

  public async decodeAudioBytes(bytes: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    return ctx.decodeAudioData(bytes.slice(0));
  }

  private getOrCreateTrackNodes(track: Track): TrackNodes {
    const ctx = this.ensureContext();
    const existing = this.trackNodes.get(track.id);
    if (existing) return existing;

    const input = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const drive = ctx.createWaveShaper();
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 220;
    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1100;
    eqMid.Q.value = 1.0;
    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 4200;
    const pan = ctx.createStereoPanner();
    const volume = ctx.createGain();
    const reverbSend = ctx.createGain();
    const delaySend = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;

    input
      .connect(filter)
      .connect(drive)
      .connect(eqLow)
      .connect(eqMid)
      .connect(eqHigh)
      .connect(pan)
      .connect(volume);

    volume.connect(analyser).connect(this.masterGain!);
    volume.connect(reverbSend).connect(this.reverbNode!);
    volume.connect(delaySend).connect(this.delayNode!);

    const nodes: TrackNodes = {
      input, filter, drive, eqLow, eqMid, eqHigh, pan, volume, reverbSend, delaySend, analyser,
    };
    this.trackNodes.set(track.id, nodes);
    return nodes;
  }

  public syncProject(project: StudioProject, customInstruments: InstrumentDef[]): void {
    this.currentProject = project;
    this.customInstruments = customInstruments;

    if (!this.ctx || !this.masterGain || !this.delayNode || !this.delayFeedback || !this.reverbNode) {
      return;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(project.masterVolume, now, 0.02);

    const beatSec = 60 / Math.max(30, project.bpm);
    this.delayNode.delayTime.setTargetAtTime(
      Math.max(0.05, Math.min(1.9, project.delayTimeBeats * beatSec)),
      now,
      0.04
    );
    this.delayFeedback.gain.setTargetAtTime(Math.max(0, Math.min(0.85, project.delayFeedback)), now, 0.04);

    if (Math.abs(project.reverbDecay - this.reverbDecayCached) > 0.3) {
      this.reverbDecayCached = project.reverbDecay;
      this.reverbNode.buffer = createImpulseResponse(this.ctx, project.reverbDecay);
    }

    const anySolo = project.tracks.some((t) => t.solo);
    for (const track of project.tracks) {
      const n = this.getOrCreateTrackNodes(track);
      const audible = track.enabled && !track.muted && (!anySolo || track.solo);
      n.volume.gain.setTargetAtTime(audible ? track.volume : 0, now, 0.02);
      n.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.pan)), now, 0.02);
      n.filter.frequency.setTargetAtTime(Math.max(80, Math.min(18000, track.effects.filterCutoff)), now, 0.02);
      n.filter.Q.setTargetAtTime(Math.max(0.4, Math.min(18, track.effects.filterResonance)), now, 0.02);
      n.eqLow.gain.setTargetAtTime(track.effects.eqLow, now, 0.02);
      n.eqMid.gain.setTargetAtTime(track.effects.eqMid, now, 0.02);
      n.eqHigh.gain.setTargetAtTime(track.effects.eqHigh, now, 0.02);
      n.reverbSend.gain.setTargetAtTime(track.effects.reverbSend, now, 0.02);
      n.delaySend.gain.setTargetAtTime(track.effects.delaySend, now, 0.02);
      n.drive.curve = makeDistortionCurve(track.effects.distortion);
    }
  }

  public start(project: StudioProject, customInstruments: InstrumentDef[], loop = true, startBeat = 0): void {
    this.ensureContext();
    this.loopEnabled = loop;
    this.currentBeat = startBeat;
    this.scheduledUntilBeat = startBeat;
    this.syncProject(project, customInstruments);
    this.isPlaying = true;
    this.lastTickTime = performance.now();

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
    }
    this.scheduleWindow();
    this.schedulerTimer = window.setInterval(() => this.tick(), 25);
    this.onPlayheadUpdate?.(this.currentBeat, true);
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.onPlayheadUpdate?.(this.currentBeat, false);
  }

  public stop(): void {
    this.pause();
    this.currentBeat = 0;
    this.scheduledUntilBeat = 0;
    this.onPlayheadUpdate?.(0, false);
  }

  public seek(beat: number): void {
    if (!this.currentProject) return;
    const clamped = Math.max(0, Math.min(this.currentProject.durationBeats, beat));
    this.currentBeat = clamped;
    this.scheduledUntilBeat = clamped;
    this.lastTickTime = performance.now();
    this.onPlayheadUpdate?.(this.currentBeat, this.isPlaying);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getCurrentBeat(): number {
    return this.currentBeat;
  }

  private tick(): void {
    if (!this.isPlaying || !this.currentProject || !this.ctx) return;
    const nowMs = performance.now();
    const dtSec = Math.min(0.25, (nowMs - this.lastTickTime) / 1000);
    this.lastTickTime = nowMs;

    const beatsPerSec = Math.max(30, this.currentProject.bpm) / 60;
    this.currentBeat += dtSec * beatsPerSec;

    if (this.currentBeat >= this.currentProject.durationBeats) {
      if (this.loopEnabled) {
        this.currentBeat = this.currentBeat % this.currentProject.durationBeats;
        this.scheduledUntilBeat = 0;
      } else {
        this.stop();
        return;
      }
    }

    this.scheduleWindow();
    this.onPlayheadUpdate?.(this.currentBeat, true);
  }

  private scheduleWindow(): void {
    if (!this.currentProject || !this.ctx || !this.noiseBuffer) return;
    const project = this.currentProject;
    const bpm = Math.max(30, project.bpm);
    const beatSec = 60 / bpm;
    const lookaheadBeats = 0.28 / beatSec;
    const windowEnd = Math.min(project.durationBeats, this.currentBeat + lookaheadBeats);
    if (windowEnd <= this.scheduledUntilBeat) return;

    const anySolo = project.tracks.some((t) => t.solo);
    const nowCtx = this.ctx.currentTime;

    for (const track of project.tracks) {
      if (!track.enabled || track.muted || (anySolo && !track.solo)) continue;
      const nodes = this.getOrCreateTrackNodes(track);
      const notes = getActiveTrackNotes(track);

      // Apply automation at current beat
      if (track.automation.enabled && track.automation.points.length > 0) {
        const tNorm = this.currentBeat / Math.max(1, project.durationBeats);
        const av = interpolateAutomation(track.automation.points, tNorm);
        if (track.automation.target === 'volume') {
          nodes.volume.gain.setTargetAtTime(track.volume * av * 1.3, nowCtx, 0.03);
        } else if (track.automation.target === 'filterCutoff') {
          nodes.filter.frequency.setTargetAtTime(120 + av * 14000, nowCtx, 0.03);
        } else if (track.automation.target === 'pan') {
          nodes.pan.pan.setTargetAtTime(av * 2 - 1, nowCtx, 0.03);
        } else if (track.automation.target === 'reverbSend') {
          nodes.reverbSend.gain.setTargetAtTime(av, nowCtx, 0.03);
        }
      }

      for (const note of notes) {
        if (note.time >= this.scheduledUntilBeat && note.time < windowEnd) {
          const offsetSec = Math.max(0, (note.time - this.currentBeat) * beatSec);
          const startTime = nowCtx + offsetSec;
          const durSec = Math.max(0.05, note.duration * beatSec);
          this.triggerNoteOnTrack(track, nodes.input, note, startTime, durSec, project.tuningHz);
        }
      }
    }

    this.scheduledUntilBeat = windowEnd;
  }

  private triggerNoteOnTrack(
    track: Track,
    dest: AudioNode,
    note: NoteEvent,
    startTime: number,
    durSec: number,
    tuningHz: number
  ): void {
    const inst = findInstrument(track.instrumentId, this.customInstruments);
    if ((inst.sourceType === 'sample' || inst.sourceType === 'sf2') && inst.sampleId) {
      const buf = this.sampleBuffers.get(inst.sampleId);
      if (buf) {
        const edit: SampleEditParams = {
          ...DEFAULT_SAMPLE_EDIT,
          ...inst.sampleEdit,
          ...track.sampleOverride,
        };
        triggerSampleVoice(
          this.ctx!,
          dest,
          buf,
          edit,
          inst.sfBaseMidi ?? 60,
          note.midi,
          note.velocity,
          startTime,
          durSec
        );
        return;
      }
    }

    const synth: SynthParams = {
      ...(findInstrument('synth-analog').synth!),
      ...inst.synth,
      ...track.synthOverride,
    };
    triggerSynthVoice(
      this.ctx!,
      dest,
      this.noiseBuffer!,
      synth,
      note.midi,
      note.velocity,
      startTime,
      durSec,
      tuningHz
    );
  }

  public previewNote(instrument: InstrumentDef, midi = 60, durationSec = 0.45, synthOverride?: Partial<SynthParams>, sampleOverride?: Partial<SampleEditParams>): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime + 0.01;
    if ((instrument.sourceType === 'sample' || instrument.sourceType === 'sf2') && instrument.sampleId) {
      const buf = this.sampleBuffers.get(instrument.sampleId);
      if (buf) {
        triggerSampleVoice(
          ctx,
          this.masterGain!,
          buf,
          { ...DEFAULT_SAMPLE_EDIT, ...instrument.sampleEdit, ...sampleOverride },
          instrument.sfBaseMidi ?? 60,
          midi,
          0.85,
          now,
          durationSec
        );
        return;
      }
    }
    const baseSynth = instrument.synth || findInstrument('synth-analog').synth!;
    triggerSynthVoice(
      ctx,
      this.masterGain!,
      this.noiseBuffer!,
      { ...baseSynth, ...synthOverride },
      midi,
      0.85,
      now,
      durationSec,
      440
    );
  }

  public getMasterWaveform(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.masterAnalyser) return false;
    this.masterAnalyser.getByteTimeDomainData(target);
    return true;
  }

  public getMasterSpectrum(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.masterAnalyser) return false;
    this.masterAnalyser.getByteFrequencyData(target);
    return true;
  }

  public getTrackLevel(trackId: string): number {
    const nodes = this.trackNodes.get(trackId);
    if (!nodes) return 0;
    const buf = new Uint8Array(nodes.analyser.fftSize);
    nodes.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 2.8);
  }

  /**
   * Renders the project (or subset of tracks) offline into a stereo AudioBuffer
   * for real WAV / MP3 export without real-time playback.
   */
  public async renderOffline(
    project: StudioProject,
    customInstruments: InstrumentDef[],
    durationSec: number,
    includedTrackIds: string[],
    sampleRate = 44100
  ): Promise<AudioBuffer> {
    const clampedSec = Math.max(1, Math.min(180, durationSec));
    const totalFrames = Math.ceil(clampedSec * sampleRate);
    const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
    const noise = createNoiseBuffer(offline, 1.5);

    const masterGain = offline.createGain();
    masterGain.gain.value = project.masterVolume;

    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 4;

    const reverb = offline.createConvolver();
    reverb.buffer = createImpulseResponse(offline, project.reverbDecay);
    const revReturn = offline.createGain();
    revReturn.gain.value = 0.55;
    reverb.connect(revReturn).connect(masterGain);

    const beatSec = 60 / Math.max(30, project.bpm);
    const delay = offline.createDelay(2.0);
    delay.delayTime.value = Math.max(0.05, Math.min(1.9, project.delayTimeBeats * beatSec));
    const delayFb = offline.createGain();
    delayFb.gain.value = Math.max(0, Math.min(0.85, project.delayFeedback));
    const delayRet = offline.createGain();
    delayRet.gain.value = 0.45;
    delay.connect(delayFb).connect(delay);
    delay.connect(delayRet).connect(masterGain);

    masterGain.connect(compressor).connect(offline.destination);

    const loopBeats = Math.max(1, project.durationBeats);
    const loopSec = loopBeats * beatSec;
    const anySolo = project.tracks.some((t) => t.solo && includedTrackIds.includes(t.id));

    for (const track of project.tracks) {
      if (!includedTrackIds.includes(track.id) || !track.enabled || track.muted || (anySolo && !track.solo)) {
        continue;
      }

      const input = offline.createGain();
      const filter = offline.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.max(80, Math.min(18000, track.effects.filterCutoff));
      filter.Q.value = Math.max(0.4, Math.min(18, track.effects.filterResonance));
      const drive = offline.createWaveShaper();
      drive.curve = makeDistortionCurve(track.effects.distortion);
      const eqL = offline.createBiquadFilter();
      eqL.type = 'lowshelf';
      eqL.frequency.value = 220;
      eqL.gain.value = track.effects.eqLow;
      const eqM = offline.createBiquadFilter();
      eqM.type = 'peaking';
      eqM.frequency.value = 1100;
      eqM.gain.value = track.effects.eqMid;
      const eqH = offline.createBiquadFilter();
      eqH.type = 'highshelf';
      eqH.frequency.value = 4200;
      eqH.gain.value = track.effects.eqHigh;
      const pan = offline.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, track.pan));
      const vol = offline.createGain();
      vol.gain.value = track.volume;
      const rSend = offline.createGain();
      rSend.gain.value = track.effects.reverbSend;
      const dSend = offline.createGain();
      dSend.gain.value = track.effects.delaySend;

      input.connect(filter).connect(drive).connect(eqL).connect(eqM).connect(eqH).connect(pan).connect(vol);
      vol.connect(masterGain);
      vol.connect(rSend).connect(reverb);
      vol.connect(dSend).connect(delay);

      const inst = findInstrument(track.instrumentId, customInstruments);
      const notes = getActiveTrackNotes(track);
      const loops = Math.ceil(clampedSec / loopSec);

      for (let lp = 0; lp < loops; lp++) {
        const offsetSec = lp * loopSec;
        for (const note of notes) {
          const start = offsetSec + note.time * beatSec;
          if (start >= clampedSec) break;
          const dur = Math.max(0.05, note.duration * beatSec);

          if ((inst.sourceType === 'sample' || inst.sourceType === 'sf2') && inst.sampleId) {
            const buf = this.sampleBuffers.get(inst.sampleId);
            if (buf) {
              triggerSampleVoice(
                offline,
                input,
                buf,
                { ...DEFAULT_SAMPLE_EDIT, ...inst.sampleEdit, ...track.sampleOverride },
                inst.sfBaseMidi ?? 60,
                note.midi,
                note.velocity,
                start,
                dur
              );
              continue;
            }
          }
          const synth: SynthParams = {
            ...(findInstrument('synth-analog').synth!),
            ...inst.synth,
            ...track.synthOverride,
          };
          triggerSynthVoice(offline, input, noise, synth, note.midi, note.velocity, start, dur, project.tuningHz);
        }
      }
    }

    return offline.startRendering();
  }
}

export const audioEngine = new StudioAudioEngine();
