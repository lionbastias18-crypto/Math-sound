import React from 'react';
import {
  Copy,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  Square,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FormulaGraph } from '../components/FormulaGraph';
import { NOTE_NAMES, SCALE_DEFINITIONS } from '../engine/musicTheory';
import { STYLE_PRESETS } from '../engine/presets';
import type {
  InstrumentDef,
  MusicalMethod,
  ScaleId,
  ScreenId,
  StudioProject,
  Track,
} from '../types/studio';

interface StudioScreenProps {
  project: StudioProject;
  instruments: InstrumentDef[];
  editorMode: 'simple' | 'pro';
  isPlaying: boolean;
  playheadBeat: number;
  loopEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleEditorMode: (mode: 'simple' | 'pro') => void;
  onPlayToggle: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onAddTrack: () => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onApplyPreset: (presetId: string) => void;
  onOpenTrackIn: (trackId: string, screen: ScreenId) => void;
}

export const StudioScreen: React.FC<StudioScreenProps> = ({
  project,
  instruments,
  editorMode,
  isPlaying,
  playheadBeat,
  loopEnabled,
  canUndo,
  canRedo,
  onToggleEditorMode,
  onPlayToggle,
  onStop,
  onToggleLoop,
  onUndo,
  onRedo,
  onSave,
  onUpdateProject,
  onUpdateTrack,
  onAddTrack,
  onDuplicateTrack,
  onDeleteTrack,
  onApplyPreset,
  onOpenTrackIn,
}) => {
  const playheadNorm = (playheadBeat % Math.max(1, project.durationBeats)) / Math.max(1, project.durationBeats);

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      {/* Studio toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded border border-[#232938] bg-[#11141C] p-1">
            <button
              onClick={() => onToggleEditorMode('simple')}
              className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                editorMode === 'simple' ? 'bg-amber-500 text-[#090B10]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Modo sencillo
            </button>
            <button
              onClick={() => onToggleEditorMode('pro')}
              className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                editorMode === 'pro' ? 'bg-amber-500 text-[#090B10]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Modo profesional
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={onPlayToggle}
              className="flex items-center gap-1.5 rounded bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{isPlaying ? 'Pausa' : 'Reproducir'}</span>
            </button>
            <button
              onClick={onStop}
              className="rounded border border-[#2B3447] bg-[#171B26] p-2 text-slate-300 hover:text-slate-100"
              title="Detener"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onToggleLoop}
              className={`rounded border px-2.5 py-2 text-xs font-medium ${
                loopEnabled
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                  : 'border-[#2B3447] bg-[#171B26] text-slate-400'
              }`}
            >
              Bucle
            </button>
          </div>

          <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
            {playheadBeat.toFixed(1)} / {project.durationBeats} beats
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={!canUndo}
            onClick={onUndo}
            className="rounded border border-[#2B3447] bg-[#171B26] p-2 text-slate-300 hover:text-slate-100 disabled:opacity-35"
            title="Deshacer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            disabled={!canRedo}
            onClick={onRedo}
            className="rounded border border-[#2B3447] bg-[#171B26] p-2 text-slate-300 hover:text-slate-100 disabled:opacity-35"
            title="Rehacer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onSave}
            className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Guardar</span>
          </button>
          <button
            onClick={onAddTrack}
            className="flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir pista</span>
          </button>
        </div>
      </header>

      {/* Global musical parameters */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded border border-[#232938] bg-[#11141C] p-4">
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Estilo base</span>
          <select
            value={project.stylePreset}
            onChange={(e) => onApplyPreset(e.target.value)}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 text-slate-100"
          >
            {STYLE_PRESETS.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">BPM</span>
          <input
            type="number"
            min={40}
            max={240}
            value={project.bpm}
            onChange={(e) => onUpdateProject({ bpm: Math.max(40, Math.min(240, Number(e.target.value) || 120)) })}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Tonalidad</span>
          <select
            value={project.keyRoot}
            onChange={(e) => onUpdateProject({ keyRoot: Number(e.target.value) })}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 text-slate-100"
          >
            {NOTE_NAMES.map((n, i) => (
              <option key={n} value={i}>{n}</option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Escala</span>
          <select
            value={project.scale}
            onChange={(e) => onUpdateProject({ scale: e.target.value as ScaleId })}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 text-slate-100"
          >
            {(Object.keys(SCALE_DEFINITIONS) as ScaleId[]).map((id) => (
              <option key={id} value={id}>{SCALE_DEFINITIONS[id].label}</option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Duración (beats)</span>
          <select
            value={project.durationBeats}
            onChange={(e) => onUpdateProject({ durationBeats: Number(e.target.value) })}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1.5 font-mono tabular-nums text-slate-100"
          >
            {[8, 16, 32, 48, 64].map((b) => (
              <option key={b} value={b}>{b} beats</option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Volumen máster</span>
          <div className="flex items-center gap-2 pt-1.5">
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.02}
              value={project.masterVolume}
              onChange={(e) => onUpdateProject({ masterVolume: Number(e.target.value) })}
              className="studio-slider flex-1"
            />
            <span className="font-mono text-[11px] tabular-nums text-slate-300 w-9 text-right">
              {Math.round(project.masterVolume * 100)}%
            </span>
          </div>
        </label>
      </section>

      {/* Tracks list */}
      <section className="space-y-3">
        {project.tracks.map((track) => (
          <div
            key={track.id}
            className={`rounded border bg-[#11141C] transition-colors ${
              track.enabled ? 'border-[#232938]' : 'border-[#1C212E] opacity-65'
            }`}
          >
            <div className="grid gap-4 p-4 lg:grid-cols-12 items-center">
              {/* Identity + toggle/mute/solo */}
              <div className="lg:col-span-3 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={track.enabled}
                    onChange={(e) => onUpdateTrack(track.id, { enabled: e.target.checked })}
                    className="h-4 w-4 accent-amber-500"
                    title="Activar o desactivar pista"
                  />
                  <span
                    className="h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: track.color }}
                  />
                  <span className="font-mono text-xs font-semibold text-slate-200">{track.label}</span>
                  <input
                    type="text"
                    value={track.name}
                    onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-100 focus:outline-none border-b border-transparent focus:border-[#3B4661]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                      track.muted
                        ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                        : 'border-[#2B3447] bg-[#171B26] text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    {track.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                    <span>M</span>
                  </button>
                  <button
                    onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                    className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                      track.solo
                        ? 'border-amber-500 bg-amber-500 text-[#090B10]'
                        : 'border-[#2B3447] bg-[#171B26] text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    S
                  </button>
                  <select
                    value={track.method}
                    onChange={(e) => onUpdateTrack(track.id, { method: e.target.value as MusicalMethod })}
                    className="rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="melodico">Melódico</option>
                    <option value="ritmico">Rítmico</option>
                    <option value="combinado">Combinado</option>
                  </select>
                </div>
              </div>

              {/* Formula & instrument */}
              <div className="lg:col-span-5 space-y-2">
                <input
                  type="text"
                  value={track.formula}
                  onChange={(e) => onUpdateTrack(track.id, { formula: e.target.value })}
                  spellCheck={false}
                  className={`w-full rounded border bg-[#0B0E14] px-3 py-1.5 font-mono text-xs text-slate-100 focus:outline-none ${
                    track.formulaError
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-[#2B3447] focus:border-amber-500'
                  }`}
                />
                {track.formulaError && (
                  <p className="text-[11px] text-rose-400">{track.formulaError}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={track.instrumentId}
                    onChange={(e) => onUpdateTrack(track.id, { instrumentId: e.target.value })}
                    className="min-w-0 flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-2.5 py-1 text-xs text-slate-200"
                  >
                    {instruments.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.category} · {inst.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5 w-28">
                    <input
                      type="range"
                      min={0}
                      max={1.4}
                      step={0.02}
                      value={track.volume}
                      onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) })}
                      className="studio-slider flex-1"
                    />
                    <span className="font-mono text-[10px] tabular-nums text-slate-400 w-7 text-right">
                      {Math.round(track.volume * 100)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact inline formula graph */}
              <div className="lg:col-span-2">
                <FormulaGraph
                  tracks={[track]}
                  xMin={project.xMin}
                  xMax={project.xMax}
                  customVariables={project.customVariables}
                  customFunctions={project.customFunctions}
                  playheadNorm={playheadNorm}
                  height={64}
                  compact
                  showAxes={false}
                  showProbe={false}
                />
              </div>

              {/* Actions */}
              <div className="lg:col-span-2 flex flex-wrap items-center justify-end gap-1.5">
                <button
                  onClick={() => onOpenTrackIn(track.id, 'pianoroll')}
                  className="rounded border border-[#2B3447] bg-[#171B26] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-[#1E2433]"
                >
                  Notas
                </button>
                <button
                  onClick={() => onOpenTrackIn(track.id, 'math')}
                  className="rounded border border-[#2B3447] bg-[#171B26] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-[#1E2433]"
                >
                  Fórmula
                </button>
                <button
                  onClick={() => onDuplicateTrack(track.id)}
                  className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-300 hover:text-slate-100"
                  title="Duplicar pista"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {project.tracks.length > 1 && (
                  <button
                    onClick={() => onDeleteTrack(track.id)}
                    className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-400 hover:text-rose-400"
                    title="Eliminar pista"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Extra controls shown in Pro mode */}
            {editorMode === 'pro' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 border-t border-[#1E2433] bg-[#0D1017] px-4 py-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Cuantización</span>
                  <select
                    value={track.quantize}
                    onChange={(e) => onUpdateTrack(track.id, { quantize: Number(e.target.value) })}
                    className="w-full rounded border border-[#232938] bg-[#11141C] px-2 py-1 font-mono text-slate-200"
                  >
                    <option value={0.125}>1/32</option>
                    <option value={0.25}>1/16</option>
                    <option value={0.5}>1/8</option>
                    <option value={1}>1/4</option>
                    <option value={2}>1/2</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Octava / Rango</span>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={track.octave}
                      onChange={(e) => onUpdateTrack(track.id, { octave: Number(e.target.value) })}
                      className="w-1/2 rounded border border-[#232938] bg-[#11141C] px-2 py-1 font-mono text-slate-200"
                    />
                    <input
                      type="number"
                      min={0.5}
                      max={3}
                      step={0.5}
                      value={track.octaveSpan}
                      onChange={(e) => onUpdateTrack(track.id, { octaveSpan: Number(e.target.value) })}
                      className="w-1/2 rounded border border-[#232938] bg-[#11141C] px-2 py-1 font-mono text-slate-200"
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Filtro ({Math.round(track.effects.filterCutoff)} Hz)</span>
                  <input
                    type="range"
                    min={150}
                    max={14000}
                    step={50}
                    value={track.effects.filterCutoff}
                    onChange={(e) =>
                      onUpdateTrack(track.id, {
                        effects: { ...track.effects, filterCutoff: Number(e.target.value) },
                      })
                    }
                    className="studio-slider w-full mt-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Reverb ({Math.round(track.effects.reverbSend * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={track.effects.reverbSend}
                    onChange={(e) =>
                      onUpdateTrack(track.id, {
                        effects: { ...track.effects, reverbSend: Number(e.target.value) },
                      })
                    }
                    className="studio-slider w-full mt-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Delay ({Math.round(track.effects.delaySend * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={track.effects.delaySend}
                    onChange={(e) =>
                      onUpdateTrack(track.id, {
                        effects: { ...track.effects, delaySend: Number(e.target.value) },
                      })
                    }
                    className="studio-slider w-full mt-2"
                  />
                </label>
                <div className="flex items-end justify-between gap-2">
                  <button
                    onClick={() =>
                      onUpdateTrack(track.id, {
                        automation: { ...track.automation, enabled: !track.automation.enabled },
                      })
                    }
                    className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                      track.automation.enabled
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-[#2B3447] bg-[#171B26] text-slate-400'
                    }`}
                  >
                    Auto: {track.automation.enabled ? 'Activa' : 'Off'}
                  </button>
                  <button
                    onClick={() => onOpenTrackIn(track.id, 'mixer')}
                    className="text-[11px] text-sky-400 hover:text-sky-300"
                  >
                    Mezclar
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
};
