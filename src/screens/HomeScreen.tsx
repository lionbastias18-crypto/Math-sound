import React from 'react';
import { ArrowRight, FolderOpen, Play, Plus, Sliders, Square } from 'lucide-react';
import { FormulaGraph } from '../components/FormulaGraph';
import { STYLE_PRESETS } from '../engine/presets';
import { NOTE_NAMES, SCALE_DEFINITIONS } from '../engine/musicTheory';
import type { ScreenId, StudioProject } from '../types/studio';

interface HomeScreenProps {
  project: StudioProject;
  savedProjects: StudioProject[];
  isPlaying: boolean;
  playheadBeat: number;
  onPlayToggle: () => void;
  onStop: () => void;
  onNavigate: (screen: ScreenId) => void;
  onApplyPreset: (presetId: string) => void;
  onOpenProject: (project: StudioProject) => void;
  onSetEditorMode: (mode: 'simple' | 'pro') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  project,
  savedProjects,
  isPlaying,
  playheadBeat,
  onPlayToggle,
  onStop,
  onNavigate,
  onApplyPreset,
  onOpenProject,
  onSetEditorMode,
}) => {
  const playheadNorm = (playheadBeat % Math.max(1, project.durationBeats)) / Math.max(1, project.durationBeats);

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      {/* Hero section: single focal anchor + live formula canvas */}
      <section className="grid gap-8 lg:grid-cols-12 items-stretch border-b border-[#232938] pb-10">
        <div className="lg:col-span-5 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-amber-400">
              Estudio musical matemático local y sin conexión
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 leading-tight [text-wrap:balance]">
              Convierte fórmulas en composiciones reales
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300 max-w-md">
              Escribe funciones trigonométricas, modulares o por tramos, escúchalas como melodías y ritmos multipista, edita notas en el piano roll, importa SoundFonts SF2/SF3 y exporta audio o vídeo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={onPlayToggle}
              className="flex items-center gap-2 rounded bg-amber-500 px-5 py-2.5 text-sm font-semibold text-[#090B10] hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              <span>{isPlaying ? 'Detener' : 'Reproducir proyecto'}</span>
            </button>
            <button
              onClick={() => {
                onSetEditorMode('simple');
                onNavigate('studio');
              }}
              className="flex items-center gap-2 rounded border border-[#2B3447] bg-[#171B26] px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-[#1E2433] transition-colors whitespace-nowrap"
            >
              <span>Modo sencillo</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                onSetEditorMode('pro');
                onNavigate('studio');
              }}
              className="flex items-center gap-2 rounded border border-[#232938] px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-slate-100 hover:border-[#2B3447] transition-colors whitespace-nowrap"
            >
              <Sliders className="h-4 w-4" />
              <span>Modo profesional</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200 truncate">{project.name}</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {project.bpm} BPM · {NOTE_NAMES[project.keyRoot]} {SCALE_DEFINITIONS[project.scale].label} · {project.tracks.length} pistas
            </span>
          </div>
          <FormulaGraph
            tracks={project.tracks}
            xMin={project.xMin}
            xMax={project.xMax}
            customVariables={project.customVariables}
            customFunctions={project.customFunctions}
            playheadNorm={playheadNorm}
            height={250}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
            <span className="truncate max-w-full">
              {project.tracks[0]?.label}: {project.tracks[0]?.formula}
            </span>
            {isPlaying && (
              <button onClick={onStop} className="text-amber-400 hover:text-amber-300 whitespace-nowrap">
                Reiniciar cursor
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Summary metrics strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-6 border-b border-[#232938] pb-8">
        <div>
          <p className="text-xs text-slate-400">Pistas activas</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {project.tracks.filter((t) => t.enabled).length}/{project.tracks.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Tempo actual</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {project.bpm} <span className="text-xs font-normal text-slate-400">BPM</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Duración del ciclo</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {Math.round((project.durationBeats * 60) / Math.max(30, project.bpm))} <span className="text-xs font-normal text-slate-400">s</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Proyectos guardados</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {savedProjects.length}
          </p>
        </div>
      </section>

      {/* Style presets */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Configuraciones por estilo</h2>
            <p className="text-xs text-slate-400 mt-1">
              Carga fórmulas, escalas, BPM e instrumentos iniciales para cualquier género y personalízalos.
            </p>
          </div>
          <button
            onClick={() => onNavigate('math')}
            className="text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
          >
            Abrir editor matemático
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STYLE_PRESETS.map((preset) => {
            const active = project.stylePreset === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => onApplyPreset(preset.id)}
                className={`text-left rounded border p-4 transition-colors ${
                  active
                    ? 'border-amber-500/60 bg-[#171B26]'
                    : 'border-[#232938] bg-[#11141C] hover:border-[#333D54] hover:bg-[#151923]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">{preset.name}</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {preset.bpm} BPM · {SCALE_DEFINITIONS[preset.scale].label}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-100">Proyectos recientes</h2>
          <button
            onClick={() => onNavigate('projects')}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-slate-100 whitespace-nowrap"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Gestionar todos</span>
          </button>
        </div>

        {savedProjects.length === 0 ? (
          <div className="rounded border border-[#232938] bg-[#11141C] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-slate-400">
              Aún no has guardado proyectos manualmente. El autoguardado conserva tu progreso en IndexedDB.
            </p>
            <button
              onClick={() => onNavigate('projects')}
              className="flex items-center gap-1.5 rounded bg-[#171B26] border border-[#2B3447] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-[#1E2433] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ir a Mis proyectos</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#232938] rounded border border-[#232938] bg-[#11141C]">
            {savedProjects.slice(0, 5).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#151923] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 truncate">{p.name}</p>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {p.bpm} BPM · {p.tracks.length} pistas · Actualizado {new Date(p.updatedAt).toLocaleString('es-ES')}
                  </p>
                </div>
                <button
                  onClick={() => {
                    onOpenProject(p);
                    onNavigate('studio');
                  }}
                  className="rounded border border-[#2B3447] bg-[#171B26] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap shrink-0"
                >
                  Abrir
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
