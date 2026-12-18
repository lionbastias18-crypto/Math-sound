import React, { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import type { StudioProject, Track } from '../types/studio';

interface MixerScreenProps {
  project: StudioProject;
  isPlaying: boolean;
  onPlayToggle: () => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
}

export const MixerScreen: React.FC<MixerScreenProps> = ({
  project,
  isPlaying,
  onPlayToggle,
  onUpdateProject,
  onUpdateTrack,
}) => {
  const [levels, setLevels] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isPlaying) {
      setLevels({});
      return;
    }
    let raf = 0;
    const update = () => {
      const next: Record<string, number> = {};
      for (const t of project.tracks) {
        next[t.id] = audioEngine.getTrackLevel(t.id);
      }
      setLevels(next);
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, project.tracks]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Mezclador multipista</h1>
          <p className="mt-1 text-xs text-slate-400">
            Medidores RMS en tiempo real · EQ 3 bandas · Filtro · Distorsión · Envíos Reverb y Delay · Bus máster
          </p>
        </div>
        <button
          onClick={onPlayToggle}
          className="flex items-center gap-1.5 rounded bg-amber-500 px-4 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400"
        >
          {isPlaying ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
          <span>{isPlaying ? 'Detener' : 'Reproducir'}</span>
        </button>
      </header>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {project.tracks.map((track) => {
          const lvl = levels[track.id] || 0;
          return (
            <div
              key={track.id}
              className="w-44 shrink-0 rounded border border-[#232938] bg-[#11141C] p-3.5 flex flex-col gap-3"
            >
              <div className="border-b border-[#232938] pb-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: track.color }} />
                  <span className="font-mono text-xs font-semibold text-slate-100">{track.label}</span>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">{track.name}</p>
              </div>

              {/* Level meter */}
              <div className="h-24 w-full rounded bg-[#090B10] border border-[#1E2433] p-1.5 flex items-end justify-center gap-1.5">
                <div className="w-4 h-full bg-[#151923] rounded-sm overflow-hidden flex items-end">
                  <div
                    className="w-full transition-all duration-75 rounded-sm"
                    style={{
                      height: `${Math.round(lvl * 100)}%`,
                      backgroundColor: lvl > 0.85 ? '#FB7185' : track.color,
                    }}
                  />
                </div>
                <div className="w-4 h-full bg-[#151923] rounded-sm overflow-hidden flex items-end">
                  <div
                    className="w-full transition-all duration-75 rounded-sm"
                    style={{
                      height: `${Math.round(Math.min(1, lvl * (1 + track.pan * 0.15)) * 100)}%`,
                      backgroundColor: lvl > 0.85 ? '#FB7185' : track.color,
                    }}
                  />
                </div>
              </div>

              {/* Volume & Pan */}
              <MixerSlider
                label="Volumen"
                value={track.volume}
                min={0}
                max={1.4}
                step={0.02}
                display={`${Math.round(track.volume * 100)}%`}
                onChange={(v) => onUpdateTrack(track.id, { volume: v })}
              />
              <MixerSlider
                label="Paneo"
                value={track.pan}
                min={-1}
                max={1}
                step={0.05}
                display={track.pan === 0 ? 'C' : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`}
                onChange={(v) => onUpdateTrack(track.id, { pan: v })}
              />

              {/* Mute / Solo */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                  className={`rounded border py-1 text-[11px] font-semibold ${
                    track.muted ? 'border-rose-500/60 bg-rose-500/20 text-rose-300' : 'border-[#2B3447] bg-[#171B26] text-slate-400'
                  }`}
                >
                  Mute
                </button>
                <button
                  onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                  className={`rounded border py-1 text-[11px] font-semibold ${
                    track.solo ? 'border-amber-500 bg-amber-500 text-[#090B10]' : 'border-[#2B3447] bg-[#171B26] text-slate-400'
                  }`}
                >
                  Solo
                </button>
              </div>

              {/* EQ & FX */}
              <div className="border-t border-[#232938] pt-2.5 space-y-2.5">
                <MixerSlider
                  label="Graves"
                  value={track.effects.eqLow}
                  min={-12}
                  max={12}
                  step={1}
                  display={`${track.effects.eqLow > 0 ? '+' : ''}${track.effects.eqLow} dB`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, eqLow: v } })}
                />
                <MixerSlider
                  label="Medios"
                  value={track.effects.eqMid}
                  min={-12}
                  max={12}
                  step={1}
                  display={`${track.effects.eqMid > 0 ? '+' : ''}${track.effects.eqMid} dB`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, eqMid: v } })}
                />
                <MixerSlider
                  label="Agudos"
                  value={track.effects.eqHigh}
                  min={-12}
                  max={12}
                  step={1}
                  display={`${track.effects.eqHigh > 0 ? '+' : ''}${track.effects.eqHigh} dB`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, eqHigh: v } })}
                />
                <MixerSlider
                  label="Distorsión"
                  value={track.effects.distortion}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round(track.effects.distortion * 100)}%`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, distortion: v } })}
                />
                <MixerSlider
                  label="Reverb"
                  value={track.effects.reverbSend}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round(track.effects.reverbSend * 100)}%`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, reverbSend: v } })}
                />
                <MixerSlider
                  label="Delay"
                  value={track.effects.delaySend}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round(track.effects.delaySend * 100)}%`}
                  onChange={(v) => onUpdateTrack(track.id, { effects: { ...track.effects, delaySend: v } })}
                />
              </div>
            </div>
          );
        })}

        {/* Master Channel */}
        <div className="w-52 shrink-0 rounded border border-amber-500/40 bg-[#141722] p-4 flex flex-col gap-3.5">
          <div className="border-b border-[#2B3447] pb-2">
            <p className="text-xs font-semibold text-amber-400">Bus Máster</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Compresor + envíos globales</p>
          </div>
          <MixerSlider
            label="Volumen máster"
            value={project.masterVolume}
            min={0}
            max={1.2}
            step={0.02}
            display={`${Math.round(project.masterVolume * 100)}%`}
            onChange={(v) => onUpdateProject({ masterVolume: v })}
          />
          <MixerSlider
            label="Decaimiento Reverb"
            value={project.reverbDecay}
            min={0.5}
            max={5}
            step={0.1}
            display={`${project.reverbDecay.toFixed(1)} s`}
            onChange={(v) => onUpdateProject({ reverbDecay: v })}
          />
          <MixerSlider
            label="Tiempo Delay"
            value={project.delayTimeBeats}
            min={0.25}
            max={1.5}
            step={0.125}
            display={`${project.delayTimeBeats.toFixed(2)} b`}
            onChange={(v) => onUpdateProject({ delayTimeBeats: v })}
          />
          <MixerSlider
            label="Feedback Delay"
            value={project.delayFeedback}
            min={0}
            max={0.85}
            step={0.02}
            display={`${Math.round(project.delayFeedback * 100)}%`}
            onChange={(v) => onUpdateProject({ delayFeedback: v })}
          />
        </div>
      </div>
    </div>
  );
};

const MixerSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, display, onChange }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono tabular-nums text-slate-200">{display}</span>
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
