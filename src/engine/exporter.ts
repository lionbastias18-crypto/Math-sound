import { Mp3Encoder } from '@breezystack/lamejs';
import type { ExportOptions, InstrumentDef, StudioProject } from '../types/studio';
import { audioEngine } from './audioEngine';
import { sampleFormula } from './mathParser';

export interface ExportCapabilities {
  wav: boolean;
  mp3: boolean;
  ogg: boolean;
  mp4: boolean;
  webm: boolean;
  flacDecode: boolean;
  preferredVideoMime: string | null;
  preferredVideoExt: 'mp4' | 'webm' | null;
}

export function detectExportCapabilities(): ExportCapabilities {
  const hasMR = typeof MediaRecorder !== 'undefined';
  const ogg = hasMR && MediaRecorder.isTypeSupported('audio/ogg;codecs=opus');
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mp4Mime = hasMR ? mp4Candidates.find((m) => MediaRecorder.isTypeSupported(m)) || null : null;
  const webmMime = hasMR ? webmCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || null : null;

  const audio = document.createElement('audio');
  const flacDecode = Boolean(audio.canPlayType('audio/flac'));

  return {
    wav: true,
    mp3: true,
    ogg,
    mp4: Boolean(mp4Mime),
    webm: Boolean(webmMime),
    flacDecode,
    preferredVideoMime: mp4Mime || webmMime,
    preferredVideoExt: mp4Mime ? 'mp4' : webmMime ? 'webm' : null,
  };
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodeWavFromBuffer(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      if (bitDepth === 24) {
        const val = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      } else {
        const val = Math.round(s < 0 ? s * 0x8000 : s * 0x7fff);
        view.setInt16(offset, val, true);
        offset += 2;
      }
    }
  }
  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export function encodeMp3FromBuffer(buffer: AudioBuffer, kbps = 192): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numCh, sampleRate, kbps);

  const leftF = buffer.getChannelData(0);
  const rightF = numCh > 1 ? buffer.getChannelData(1) : leftF;
  const len = buffer.length;

  const left = new Int16Array(len);
  const right = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const ls = Math.max(-1, Math.min(1, leftF[i]));
    const rs = Math.max(-1, Math.min(1, rightF[i]));
    left[i] = Math.round(ls < 0 ? ls * 0x8000 : ls * 0x7fff);
    right[i] = Math.round(rs < 0 ? rs * 0x8000 : rs * 0x7fff);
  }

  const blockSize = 1152;
  const mp3Data: ArrayBuffer[] = [];
  for (let i = 0; i < len; i += blockSize) {
    const lChunk = left.subarray(i, i + blockSize);
    const rChunk = right.subarray(i, i + blockSize);
    const buf = numCh === 2 ? encoder.encodeBuffer(lChunk, rChunk) : encoder.encodeBuffer(lChunk);
    if (buf.length > 0) {
      const copy = new Uint8Array(buf.length);
      copy.set(buf);
      mp3Data.push(copy.buffer);
    }
  }
  const flush = encoder.flush();
  if (flush.length > 0) {
    const copy = new Uint8Array(flush.length);
    copy.set(flush);
    mp3Data.push(copy.buffer);
  }
  return new Blob(mp3Data, { type: 'audio/mpeg' });
}

export async function exportWavOrMp3(
  project: StudioProject,
  customInstruments: InstrumentDef[],
  options: ExportOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<{ blob: Blob; filename: string }> {
  const sampleRate = options.quality === 'studio' ? 48000 : 44100;
  onProgress?.(15, 'Renderizando mezcla multipista...');
  const rendered = await audioEngine.renderOffline(
    project,
    customInstruments,
    options.durationSec,
    options.includedTrackIds,
    sampleRate
  );

  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'composicion';

  if (options.format === 'wav') {
    onProgress?.(75, 'Codificando WAV PCM...');
    const blob = encodeWavFromBuffer(rendered, options.quality === 'studio' ? 24 : 16);
    onProgress?.(100, 'Exportación completada');
    return { blob, filename: `${safeName}.wav` };
  }

  onProgress?.(65, 'Codificando MP3 estéreo...');
  const kbps = options.quality === 'studio' ? 320 : options.quality === 'high' ? 256 : 160;
  const blob = encodeMp3FromBuffer(rendered, kbps);
  onProgress?.(100, 'Exportación completada');
  return { blob, filename: `${safeName}.mp3` };
}

export async function exportOggLive(
  project: StudioProject,
  customInstruments: InstrumentDef[],
  options: ExportOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<{ blob: Blob; filename: string }> {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
    throw new Error('Tu navegador no dispone de codificador nativo OGG/Opus. Usa WAV o MP3.');
  }

  const dest = audioEngine.getMediaStreamDestination();
  const bitrate = options.quality === 'studio' ? 256000 : options.quality === 'high' ? 192000 : 128000;
  const recorder = new MediaRecorder(dest.stream, {
    mimeType: 'audio/ogg;codecs=opus',
    audioBitsPerSecond: bitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'audio/ogg' }));
    recorder.onerror = () => reject(new Error('Error durante la grabación OGG.'));
  });

  const filteredProject: StudioProject = {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      enabled: t.enabled && options.includedTrackIds.includes(t.id),
    })),
  };

  recorder.start(250);
  audioEngine.start(filteredProject, customInstruments, true, 0);

  const startMs = performance.now();
  const durMs = options.durationSec * 1000;
  await new Promise<void>((resolve) => {
    const id = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      onProgress?.(Math.min(98, Math.round((elapsed / durMs) * 100)), 'Grabando audio OGG en tiempo real...');
      if (elapsed >= durMs) {
        window.clearInterval(id);
        resolve();
      }
    }, 150);
  });

  audioEngine.stop();
  recorder.stop();
  const blob = await stopped;
  onProgress?.(100, 'Exportación completada');
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'composicion';
  return { blob, filename: `${safeName}.ogg` };
}

export async function exportVideoWithVisuals(
  project: StudioProject,
  customInstruments: InstrumentDef[],
  options: ExportOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const caps = detectExportCapabilities();
  const wantMp4 = options.format === 'mp4';
  const chosenMime = wantMp4 && caps.mp4
    ? 'video/mp4'
    : caps.preferredVideoMime;

  if (!chosenMime) {
    throw new Error('Este navegador no admite exportación de vídeo con MediaRecorder.');
  }

  const sizeMap = {
    '720p': { w: 1280, h: 720 },
    '1080p': { w: 1920, h: 1080 },
    'square': { w: 1080, h: 1080 },
  };
  const { w, h } = sizeMap[options.resolution];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx2d = canvas.getContext('2d')!;

  const canvasStream = canvas.captureStream(options.fps);
  const audioDest = audioEngine.getMediaStreamDestination();
  const combined = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);

  const videoBitrate = options.quality === 'studio' ? 6_000_000 : options.quality === 'high' ? 4_000_000 : 2_200_000;
  const mimeOption = MediaRecorder.isTypeSupported(chosenMime) ? chosenMime : caps.preferredVideoMime!;
  const recorder = new MediaRecorder(combined, {
    mimeType: mimeOption,
    videoBitsPerSecond: videoBitrate,
    audioBitsPerSecond: 192000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const ext = mimeOption.includes('mp4') ? 'mp4' : 'webm';
  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeOption }));
    recorder.onerror = () => reject(new Error('Falló la codificación de vídeo.'));
  });

  // Pre-sample included tracks once for smooth 60fps rendering
  const activeTracks = project.tracks.filter((t) => options.includedTrackIds.includes(t.id) && t.enabled);
  const sampled = activeTracks.map((t) => ({
    track: t,
    eval: sampleFormula(t.formula, project.xMin, project.xMax, 280, project.customVariables, project.customFunctions),
  }));

  const waveBuf = new Uint8Array(new ArrayBuffer(512));
  const specBuf = new Uint8Array(new ArrayBuffer(256));

  const filteredProject: StudioProject = {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      enabled: t.enabled && options.includedTrackIds.includes(t.id),
    })),
  };

  recorder.start(250);
  audioEngine.start(filteredProject, customInstruments, true, 0);

  const startMs = performance.now();
  const totalMs = options.durationSec * 1000;

  let rafId = 0;
  await new Promise<void>((resolve) => {
    const drawFrame = () => {
      const elapsed = performance.now() - startMs;
      const progress = Math.min(1, elapsed / totalMs);
      onProgress?.(Math.min(99, Math.round(progress * 100)), `Renderizando vídeo (${ext.toUpperCase()})...`);

      // Background
      ctx2d.fillStyle = '#090B10';
      ctx2d.fillRect(0, 0, w, h);

      // Grid
      ctx2d.strokeStyle = '#181E2C';
      ctx2d.lineWidth = 1;
      const gridStep = Math.round(w / 16);
      for (let gx = 0; gx < w; gx += gridStep) {
        ctx2d.beginPath(); ctx2d.moveTo(gx, 0); ctx2d.lineTo(gx, h); ctx2d.stroke();
      }
      for (let gy = 0; gy < h; gy += gridStep) {
        ctx2d.beginPath(); ctx2d.moveTo(0, gy); ctx2d.lineTo(w, gy); ctx2d.stroke();
      }

      // Header text
      ctx2d.fillStyle = '#F1F5F9';
      ctx2d.font = `600 ${Math.round(h * 0.036)}px "Plus Jakarta Sans", sans-serif`;
      ctx2d.fillText(project.name, Math.round(w * 0.04), Math.round(h * 0.07));
      ctx2d.fillStyle = '#94A3B8';
      ctx2d.font = `400 ${Math.round(h * 0.02)}px "JetBrains Mono", monospace`;
      ctx2d.fillText(`${project.bpm} BPM  ·  ${audioEngine.getCurrentBeat().toFixed(2)} beats`, Math.round(w * 0.04), Math.round(h * 0.105));

      // Curves area
      const plotTop = h * 0.14;
      const plotBottom = h * (options.showSpectrum || options.showWaveform ? 0.64 : 0.8);
      const plotH = plotBottom - plotTop;
      const padX = w * 0.04;
      const plotW = w - padX * 2;
      const beatNorm = (audioEngine.getCurrentBeat() % project.durationBeats) / Math.max(1, project.durationBeats);

      // Zero axis
      ctx2d.strokeStyle = '#2A3348';
      ctx2d.beginPath();
      ctx2d.moveTo(padX, plotTop + plotH / 2);
      ctx2d.lineTo(padX + plotW, plotTop + plotH / 2);
      ctx2d.stroke();

      sampled.forEach(({ track, eval: res }, idx) => {
        if (!res.points.length) return;
        ctx2d.strokeStyle = track.color;
        ctx2d.lineWidth = Math.max(2, w * 0.0022);
        ctx2d.beginPath();
        const span = Math.max(1e-4, res.max - res.min);
        let started = false;
        for (let i = 0; i < res.points.length; i++) {
          const p = res.points[i];
          if (!p.valid) { started = false; continue; }
          const px = padX + (i / (res.points.length - 1)) * plotW;
          const norm = (p.y - res.min) / span;
          const py = plotBottom - norm * plotH * 0.88 - plotH * 0.06;
          if (!started) { ctx2d.moveTo(px, py); started = true; } else { ctx2d.lineTo(px, py); }
        }
        ctx2d.stroke();

        // Visible formulas
        if (options.showFormulas && idx < 6) {
          const fx = padX + (idx % 2) * (plotW * 0.5);
          const fy = h * 0.86 + Math.floor(idx / 2) * (h * 0.036);
          ctx2d.fillStyle = track.color;
          ctx2d.font = `500 ${Math.round(h * 0.019)}px "JetBrains Mono", monospace`;
          const text = `${track.label}: ${track.formula.slice(0, 46)}${track.formula.length > 46 ? '…' : ''}`;
          ctx2d.fillText(text, fx, fy);
        }
      });

      // Playhead
      const phX = padX + beatNorm * plotW;
      ctx2d.strokeStyle = '#F59E0B';
      ctx2d.lineWidth = Math.max(2, w * 0.0025);
      ctx2d.beginPath();
      ctx2d.moveTo(phX, plotTop);
      ctx2d.lineTo(phX, plotBottom);
      ctx2d.stroke();

      // Spectrum bars
      if (options.showSpectrum) {
        audioEngine.getMasterSpectrum(specBuf);
        const sTop = h * 0.68;
        const sH = h * 0.13;
        const bars = 64;
        const bw = plotW / bars;
        for (let i = 0; i < bars; i++) {
          const val = specBuf[i] / 255;
          const bh = Math.max(2, val * sH);
          ctx2d.fillStyle = i % 2 === 0 ? '#38BDF8' : '#F59E0B';
          ctx2d.globalAlpha = 0.35 + val * 0.65;
          ctx2d.fillRect(padX + i * bw + 1, sTop + sH - bh, Math.max(2, bw - 3), bh);
        }
        ctx2d.globalAlpha = 1;
      }

      // Live waveform overlay
      if (options.showWaveform) {
        audioEngine.getMasterWaveform(waveBuf);
        const wCenter = h * 0.74;
        ctx2d.strokeStyle = '#F1F5F9';
        ctx2d.lineWidth = Math.max(1.5, w * 0.0014);
        ctx2d.beginPath();
        for (let i = 0; i < waveBuf.length; i += 2) {
          const px = padX + (i / waveBuf.length) * plotW;
          const py = wCenter + ((waveBuf[i] - 128) / 128) * (h * 0.065);
          if (i === 0) ctx2d.moveTo(px, py); else ctx2d.lineTo(px, py);
        }
        ctx2d.stroke();
      }

      if (elapsed >= totalMs) {
        resolve();
      } else {
        rafId = requestAnimationFrame(drawFrame);
      }
    };
    rafId = requestAnimationFrame(drawFrame);
  });

  cancelAnimationFrame(rafId);
  audioEngine.stop();
  recorder.stop();
  const blob = await donePromise;
  onProgress?.(100, 'Exportación completada');
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'composicion';
  return { blob, filename: `${safeName}.${ext}`, mimeType: mimeOption };
}
