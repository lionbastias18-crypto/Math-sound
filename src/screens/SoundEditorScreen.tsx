import React, { useEffect, useRef } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import { DEFAULT_SAMPLE_EDIT, findInstrument } from '../engine/instruments';
import type { InstrumentDef, OscWaveform, SampleEditParams, StudioProject, SynthParams, Track } from '../types/studio';

interface SoundEditorScreenProps {
  project: StudioProject;
  instruments: InstrumentDef[];
  selectedTrackId: string;
  onSelectTrack: (id: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
}

export const SoundEditorScreen: React.FC<SoundEditorScreenProps> = ({
  project,
  instruments,
  selectedTrackId,
  onSelectTrack,
  onUpdateTrack,
}) => {
  const track = project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0];
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inst = track ? findInstrument(track.instrumentId, instruments) : instruments[0];

  const isSample = inst.sourceType === 'sample' || inst.sourceType === 'sf2';
  const synth: SynthParams = {
    ...(findInstrument('synth-analog').synth!),
    ...inst.synth,
    ...track?.synthOverride,
  };
  const sampleEdit: SampleEditParams = {
    ...DEFAULT_SAMPLE_EDIT,
    ...inst.sampleEdit,
    ...track?.sampleOverride,
  };

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.parentElement?.clientWidth || 640;
    const h = 170;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, w, h);

    if (isSample && inst.sampleId) {
      const buf = audioEngine.getSampleBuffer(inst.sampleId);
      if (buf) {
        const data = buf.getChannelData(0);
        // Trim shaded regions
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(0, 0, sampleEdit.trimStart * w, h);
        ctx.fillRect(sampleEdit.trimEnd * w, 0, (1 - sampleEdit.trimEnd) * w, h);

        // Loop region
        if (sampleEdit.loopEnabled) {
          ctx.fillStyle = 'rgba(56,189,248,0.12)';
          ctx.fillRect(sampleEdit.loopStart * w, 0, Math.max(2, (sampleEdit.loopEnd - sampleEdit.loopStart) * w), h);
        }

        // Waveform
        ctx.strokeStyle = track?.color || '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const step = Math.max(1, Math.floor(data.length / w));
        for (let x = 0; x < w; x++) {
          const idx = sampleEdit.reverse ? data.length - 1 - Math.floor((x / w) * data.length) : Math.floor((x / w) * data.length);
          let min = 1, max = -1;
          for (let k = 0; k < step; k++) {
            const v = data[Math.max(0, Math.min(data.length - 1, idx + k))] * sampleEdit.gain;
            if (v < min) min = v;
            if (v > max) max = v;
          }
          const y1 = h / 2 - max * (h * 0.42);
          const y2 = h / 2 - min * (h * 0.42);
          ctx.moveTo(x, y1);
          ctx.lineTo(x, y2);
        }
        ctx.stroke();

        // Trim lines
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sampleEdit.trimStart * w, 0);
        ctx.lineTo(sampleEdit.trimStart * w, h);
        ctx.moveTo(sampleEdit.trimEnd * w, 0);
        ctx.lineTo(sampleEdit.trimEnd * w, h);
        ctx.stroke();
        return;
      }
    }

    // Draw ADSR envelope + oscillator cycle preview for synth
    const total = synth.attack + synth.decay + 0.5 + synth.release;
    const ax = (synth.attack / total) * w;
    const dx = ((synth.attack + synth.decay) / total) * w;
    const sx = ((synth.attack + synth.decay + 0.5) / total) * w;
    const sy = h - 22 - synth.sustain * (h - 48);

    ctx.strokeStyle = '#1D2536';
    ctx.beginPath();
    ctx.moveTo(0, h - 22);
    ctx.lineTo(w, h - 22);
    ctx.stroke();

    ctx.strokeStyle = track?.color || '#38BDF8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h - 22);
    ctx.lineTo(ax, 24);
    ctx.lineTo(dx, sy);
    ctx.lineTo(sx, sy);
    ctx.lineTo(w, h - 22);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(`A ${(synth.attack * 1000).toFixed(0)}ms`, 8, 16);
    ctx.fillText(`D ${(synth.decay * 1000).toFixed(0)}ms`, Math.min(w - 140, ax + 12), 16);
    ctx.fillText(`S ${Math.round(synth.sustain * 100)}%`, Math.min(w - 90, dx + 12), 16);
    ctx.fillText(`R ${(synth.release * 1000).toFixed(0)}ms`, Math.max(8, w - 58), 16);
  }, [isSample, inst.sampleId, sampleEdit, synth, track?.color]);

  if (!track) return null;

  const updateSynth = (patch: Partial<SynthParams>) => {
    onUpdateTrack(track.id, { synthOverride: { ...track.synthOverride, ...patch } });
  };

  const updateSample = (patch: Partial<SampleEditParams>) => {
    onUpdateTrack(track.id, { sampleOverride: { ...track.sampleOverride, ...patch } });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Editor de sonidos</h1>
          <p className="mt-1 text-xs text-slate-400">
            {isSample
              ? `Editando muestra «${inst.name}» · recorte, bucle, tono, velocidad y normalización`
              : `Editando sintetizador «${inst.name}» · osciladores, envolvente ADSR, filtro y LFO`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => audioEngine.previewNote(inst, 60, 0.7, track.synthOverride, track.sampleOverride)}
            className="flex items-center gap-1.5 rounded bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Previsualizar</span>
          </button>
          <button
            onClick={() => onUpdateTrack(track.id, { synthOverride: undefined, sampleOverride: undefined })}
            className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3 py-2 text-xs text-slate-200 hover:bg-[#1E2433]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restablecer</span>
          </button>
        </div>
      </header>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {project.tracks.map((t) => (
          <button
            key={t.id}
            onClick={() => onSelectTrack(t.id)}
            className={`flex items-center gap-2 rounded border px-3 py-1.5 text-xs whitespace-nowrap ${
              t.id === track.id
                ? 'border-[#3B4661] bg-[#171B26] text-slate-100'
                : 'border-[#232938] bg-[#11141C] text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: t.color }} />
            <span>{t.label} · {t.name}</span>
          </button>
        ))}
      </div>

      {/* Waveform / ADSR preview canvas */}
      <div className="rounded border border-[#232938] bg-[#0B0E14] overflow-hidden">
        <canvas ref={waveCanvasRef} className="block w-full" />
      </div>

      {isSample ? (
        <section className="grid gap-5 sm:grid-cols-2 rounded border border-[#232938] bg-[#11141C] p-5">
          <Knob label="Inicio recorte" value={sampleEdit.trimStart} min={0} max={Math.max(0.02, sampleEdit.trimEnd - 0.05)} step={0.01} display={`${Math.round(sampleEdit.trimStart * 100)}%`} onChange={(v) => updateSample({ trimStart: v })} />
          <Knob label="Fin recorte" value={sampleEdit.trimEnd} min={Math.min(0.98, sampleEdit.trimStart + 0.05)} max={1} step={0.01} display={`${Math.round(sampleEdit.trimEnd * 100)}%`} onChange={(v) => updateSample({ trimEnd: v })} />
          <Knob label="Velocidad (rate)" value={sampleEdit.playbackRate} min={0.25} max={3} step={0.05} display={`${sampleEdit.playbackRate.toFixed(2)}×`} onChange={(v) => updateSample({ playbackRate: v })} />
          <Knob label="Tono (semitonos)" value={sampleEdit.pitchSemitones} min={-24} max={24} step={1} display={`${sampleEdit.pitchSemitones > 0 ? '+' : ''}${sampleEdit.pitchSemitones}`} onChange={(v) => updateSample({ pitchSemitones: v })} />
          <Knob label="Ganancia" value={sampleEdit.gain} min={0.1} max={2} step={0.05} display={`${Math.round(sampleEdit.gain * 100)}%`} onChange={(v) => updateSample({ gain: v })} />
          <div className="flex flex-wrap items-center gap-4 pt-3 text-xs text-slate-200">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={sampleEdit.loopEnabled} onChange={(e) => updateSample({ loopEnabled: e.target.checked })} className="accent-amber-500" />
              <span>Bucle activo</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={sampleEdit.reverse} onChange={(e) => updateSample({ reverse: e.target.checked })} className="accent-amber-500" />
              <span>Invertir</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={sampleEdit.normalized} onChange={(e) => updateSample({ normalized: e.target.checked })} className="accent-amber-500" />
              <span>Normalizar</span>
            </label>
          </div>
          {sampleEdit.loopEnabled && (
            <>
              <Knob label="Inicio bucle" value={sampleEdit.loopStart} min={sampleEdit.trimStart} max={Math.max(sampleEdit.trimStart + 0.02, sampleEdit.loopEnd - 0.02)} step={0.01} display={`${Math.round(sampleEdit.loopStart * 100)}%`} onChange={(v) => updateSample({ loopStart: v })} />
              <Knob label="Fin bucle" value={sampleEdit.loopEnd} min={Math.min(sampleEdit.trimEnd - 0.02, sampleEdit.loopStart + 0.02)} max={sampleEdit.trimEnd} step={0.01} display={`${Math.round(sampleEdit.loopEnd * 100)}%`} onChange={(v) => updateSample({ loopEnd: v })} />
            </>
          )}
        </section>
      ) : (
        <section className="grid gap-6 md:grid-cols-3">
          <div className="rounded border border-[#232938] bg-[#11141C] p-4 space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-200">Osciladores</h3>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Onda principal</span>
              <select value={synth.waveform} onChange={(e) => updateSynth({ waveform: e.target.value as OscWaveform })} className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 text-slate-100">
                <option value="sine">Senoidal</option>
                <option value="triangle">Triangular</option>
                <option value="sawtooth">Sierra</option>
                <option value="square">Cuadrada</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Onda secundaria</span>
              <select value={synth.secondaryWaveform} onChange={(e) => updateSynth({ secondaryWaveform: e.target.value as OscWaveform })} className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 text-slate-100">
                <option value="sine">Senoidal</option>
                <option value="triangle">Triangular</option>
                <option value="sawtooth">Sierra</option>
                <option value="square">Cuadrada</option>
              </select>
            </label>
            <Knob label="Mezcla secundaria" value={synth.secondaryMix} min={0} max={1} step={0.02} display={`${Math.round(synth.secondaryMix * 100)}%`} onChange={(v) => updateSynth({ secondaryMix: v })} />
            <Knob label="Voces unísono" value={synth.unisonVoices} min={1} max={4} step={1} display={`${synth.unisonVoices}`} onChange={(v) => updateSynth({ unisonVoices: v })} />
            <Knob label="Desafinación (cents)" value={synth.detuneCents} min={0} max={50} step={1} display={`${synth.detuneCents} ¢`} onChange={(v) => updateSynth({ detuneCents: v })} />
          </div>

          <div className="rounded border border-[#232938] bg-[#11141C] p-4 space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-200">Envolvente ADSR</h3>
            <Knob label="Ataque (A)" value={synth.attack} min={0.002} max={1.5} step={0.005} display={`${(synth.attack * 1000).toFixed(0)} ms`} onChange={(v) => updateSynth({ attack: v })} />
            <Knob label="Caída (D)" value={synth.decay} min={0.02} max={1.5} step={0.01} display={`${(synth.decay * 1000).toFixed(0)} ms`} onChange={(v) => updateSynth({ decay: v })} />
            <Knob label="Sostenimiento (S)" value={synth.sustain} min={0.01} max={1} step={0.02} display={`${Math.round(synth.sustain * 100)}%`} onChange={(v) => updateSynth({ sustain: v })} />
            <Knob label="Liberación (R)" value={synth.release} min={0.02} max={2.5} step={0.02} display={`${(synth.release * 1000).toFixed(0)} ms`} onChange={(v) => updateSynth({ release: v })} />
            <Knob label="Ruido" value={synth.noiseMix} min={0} max={1} step={0.02} display={`${Math.round(synth.noiseMix * 100)}%`} onChange={(v) => updateSynth({ noiseMix: v })} />
          </div>

          <div className="rounded border border-[#232938] bg-[#11141C] p-4 space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-200">Filtro y modulación LFO</h3>
            <Knob label="Corte de filtro" value={synth.filterCutoff} min={80} max={14000} step={40} display={`${Math.round(synth.filterCutoff)} Hz`} onChange={(v) => updateSynth({ filterCutoff: v })} />
            <Knob label="Resonancia (Q)" value={synth.filterResonance} min={0.5} max={16} step={0.2} display={synth.filterResonance.toFixed(1)} onChange={(v) => updateSynth({ filterResonance: v })} />
            <Knob label="Envolvente filtro" value={synth.filterEnvAmount} min={0} max={6000} step={100} display={`${Math.round(synth.filterEnvAmount)} Hz`} onChange={(v) => updateSynth({ filterEnvAmount: v })} />
            <Knob label="Velocidad LFO" value={synth.lfoRate} min={0.1} max={16} step={0.1} display={`${synth.lfoRate.toFixed(1)} Hz`} onChange={(v) => updateSynth({ lfoRate: v })} />
            <Knob label="Profundidad LFO" value={synth.lfoDepth} min={0} max={1} step={0.02} display={`${Math.round(synth.lfoDepth * 100)}%`} onChange={(v) => updateSynth({ lfoDepth: v })} />
          </div>
        </section>
      )}
    </div>
  );
};

const Knob: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, display, onChange }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono tabular-nums text-slate-100">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider w-full"
    />
  </label>
);
