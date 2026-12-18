import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { FormulaGraph } from '../components/FormulaGraph';
import { FORMULA_EXAMPLES, sampleFormula } from '../engine/mathParser';
import type { CustomFunction, CustomVariable, MusicalMethod, StudioProject, Track } from '../types/studio';

interface MathEditorScreenProps {
  project: StudioProject;
  selectedTrackId: string;
  playheadBeat: number;
  onSelectTrack: (id: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
}

const MATH_BUTTONS = [
  'sin(', 'cos(', 'tan(', 'asin(', 'acos(', 'atan(',
  'sqrt(', 'root(', 'log(', 'ln(', 'exp(', 'abs(',
  'floor(', 'ceil(', 'round(', 'mod(', 'π', 'e', 'φ',
  '^', '!', 'step(', 'pulse(', '{ ', ' if ', ' else }',
];

export const MathEditorScreen: React.FC<MathEditorScreenProps> = ({
  project,
  selectedTrackId,
  playheadBeat,
  onSelectTrack,
  onUpdateTrack,
  onUpdateProject,
}) => {
  const track = project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0];
  const [newVarName, setNewVarName] = useState('');
  const [newVarVal, setNewVarVal] = useState('1.0');
  const [newFnName, setNewFnName] = useState('');
  const [newFnArg, setNewFnArg] = useState('x');
  const [newFnBody, setNewFnBody] = useState('sin(x) * cos(x/2)');
  const [overlayAll, setOverlayAll] = useState(false);

  const evaluation = useMemo(() => {
    if (!track) return { points: [], min: -1, max: 1, error: 'Sin pista seleccionada' };
    return sampleFormula(
      track.formula,
      project.xMin,
      project.xMax,
      360,
      project.customVariables,
      project.customFunctions
    );
  }, [track, project.xMin, project.xMax, project.customVariables, project.customFunctions]);

  const sampleTable = useMemo(() => {
    if (evaluation.points.length === 0) return [];
    const out = [];
    const step = Math.max(1, Math.floor(evaluation.points.length / 12));
    for (let i = 0; i < evaluation.points.length; i += step) {
      out.push(evaluation.points[i]);
    }
    return out.slice(0, 12);
  }, [evaluation]);

  const insertToken = (tok: string) => {
    if (!track) return;
    onUpdateTrack(track.id, { formula: track.formula + tok });
  };

  const addVariable = () => {
    const clean = newVarName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!clean || clean === 'x' || clean === 't' || clean === 'pi' || clean === 'e' || clean === 'phi') return;
    const val = Number(newVarVal);
    if (!Number.isFinite(val)) return;
    const next: CustomVariable[] = [
      ...project.customVariables.filter((v) => v.name !== clean),
      { id: `var-${Date.now()}`, name: clean, value: val },
    ];
    onUpdateProject({ customVariables: next });
    setNewVarName('');
  };

  const addCustomFn = () => {
    const clean = newFnName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!clean || !newFnBody.trim()) return;
    const next: CustomFunction[] = [
      ...project.customFunctions.filter((f) => f.name !== clean),
      { id: `fn-${Date.now()}`, name: clean, arg: newFnArg.trim() || 'x', body: newFnBody.trim() },
    ];
    onUpdateProject({ customFunctions: next });
    setNewFnName('');
  };

  const playheadNorm = (playheadBeat % Math.max(1, project.durationBeats)) / Math.max(1, project.durationBeats);

  if (!track) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232938] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Editor matemático</h1>
          <p className="mt-1 text-xs text-slate-400">
            Analizador AST seguro (sin ejecución de código arbitrario) · Funciones anidadas y por tramos · Variables y constantes π, e, φ
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-300">
            <span>x mín</span>
            <input
              type="number"
              value={project.xMin}
              onChange={(e) => onUpdateProject({ xMin: Number(e.target.value) })}
              className="w-16 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono tabular-nums text-slate-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            <span>x máx</span>
            <input
              type="number"
              value={project.xMax}
              onChange={(e) => onUpdateProject({ xMax: Math.max(project.xMin + 1, Number(e.target.value)) })}
              className="w-16 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono tabular-nums text-slate-100"
            />
          </label>
        </div>
      </header>

      {/* Track selector tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {project.tracks.map((t) => {
          const active = t.id === track.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectTrack(t.id)}
              className={`flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'border-[#3B4661] bg-[#171B26] text-slate-100'
                  : 'border-[#232938] bg-[#11141C] text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: t.color }} />
              <span>{t.label}</span>
              <span className="text-slate-500">·</span>
              <span>{t.name}</span>
            </button>
          );
        })}
      </div>

      {/* Formula input + status */}
      <section className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-200">
            Fórmula de {track.label} ({track.name})
          </label>
          <div className="flex items-center gap-2">
            {evaluation.error ? (
              <span className="flex items-center gap-1.5 text-xs text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Error matemático</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  Válida · mín {evaluation.min.toFixed(2)} · máx {evaluation.max.toFixed(2)} · {track.generatedNotes.length} notas
                </span>
              </span>
            )}
          </div>
        </div>

        <textarea
          rows={2}
          value={track.formula}
          onChange={(e) => onUpdateTrack(track.id, { formula: e.target.value })}
          spellCheck={false}
          placeholder="Ej: y₁ = sin(π(4floor(x/4)+mod(x,2))/4) · cos(π(4floor(x/4)+mod(x,2))/2)"
          className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
        />

        {evaluation.error && (
          <p className="rounded border border-rose-500/30 bg-[#1A1116] px-3 py-2 text-xs text-rose-300">
            {evaluation.error}
          </p>
        )}

        {/* Keypad */}
        <div className="flex flex-wrap gap-1.5">
          {MATH_BUTTONS.map((btn) => (
            <button
              key={btn}
              onClick={() => insertToken(btn)}
              className="rounded border border-[#232938] bg-[#171B26] px-2.5 py-1 font-mono text-xs text-slate-200 hover:border-[#38445E] hover:bg-[#1E2433]"
            >
              {btn}
            </button>
          ))}
        </div>

        {/* Example formulas */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-slate-500">Ejemplos:</span>
          {FORMULA_EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              onClick={() => onUpdateTrack(track.id, { formula: ex.formula })}
              className="text-amber-400/90 hover:text-amber-300 underline decoration-amber-500/30 underline-offset-2"
            >
              {ex.label}
            </button>
          ))}
        </div>
      </section>

      {/* Graph & mapping controls */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Gráfica en tiempo real</span>
            <button
              onClick={() => setOverlayAll((v) => !v)}
              className="text-slate-400 hover:text-slate-100"
            >
              {overlayAll ? 'Mostrar solo pista actual' : 'Superponer todas las pistas'}
            </button>
          </div>
          <FormulaGraph
            tracks={overlayAll ? project.tracks : [track]}
            xMin={project.xMin}
            xMax={project.xMax}
            customVariables={project.customVariables}
            customFunctions={project.customFunctions}
            playheadNorm={playheadNorm}
            height={290}
          />
        </div>

        <div className="lg:col-span-4 rounded border border-[#232938] bg-[#11141C] p-4 space-y-4">
          <h3 className="text-xs font-semibold text-slate-200">Conversión matemático-musical</h3>

          <div>
            <span className="block text-xs text-slate-400 mb-1.5">Método</span>
            <div className="grid grid-cols-3 gap-1 rounded bg-[#0B0E14] p-1 border border-[#232938]">
              {(['melodico', 'ritmico', 'combinado'] as MusicalMethod[]).map((m) => (
                <button
                  key={m}
                  onClick={() => onUpdateTrack(track.id, { method: m })}
                  className={`rounded py-1.5 text-xs font-medium capitalize transition-colors ${
                    track.method === m ? 'bg-amber-500 text-[#090B10]' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {m === 'melodico' ? 'Melódico' : m === 'ritmico' ? 'Rítmico' : 'Combinado'}
                </button>
              ))}
            </div>
          </div>

          <SliderRow
            label="Sensibilidad matemática"
            value={track.sensitivity}
            min={0.2}
            max={3.5}
            step={0.1}
            display={track.sensitivity.toFixed(1)}
            onChange={(v) => onUpdateTrack(track.id, { sensitivity: v })}
          />
          <SliderRow
            label="Frecuencia de dominio (escala x)"
            value={track.freqScale}
            min={0.25}
            max={4}
            step={0.05}
            display={`${track.freqScale.toFixed(2)}×`}
            onChange={(v) => onUpdateTrack(track.id, { freqScale: v })}
          />
          <SliderRow
            label="Octava base"
            value={track.octave}
            min={1}
            max={6}
            step={1}
            display={`O${track.octave}`}
            onChange={(v) => onUpdateTrack(track.id, { octave: v })}
          />
          <SliderRow
            label="Tono (semitonos)"
            value={track.pitchOffset}
            min={-12}
            max={12}
            step={1}
            display={`${track.pitchOffset > 0 ? '+' : ''}${track.pitchOffset}`}
            onChange={(v) => onUpdateTrack(track.id, { pitchOffset: v })}
          />
          <SliderRow
            label="Umbral rítmico"
            value={track.rhythmThreshold}
            min={0.1}
            max={0.9}
            step={0.05}
            display={track.rhythmThreshold.toFixed(2)}
            onChange={(v) => onUpdateTrack(track.id, { rhythmThreshold: v })}
          />
        </div>
      </section>

      {/* Values table + custom variables & functions */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded border border-[#232938] bg-[#11141C] overflow-hidden">
          <div className="border-b border-[#232938] px-4 py-2.5 text-xs font-semibold text-slate-200">
            Valores calculados (x, f(x))
          </div>
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-xs font-mono tabular-nums">
              <thead className="bg-[#0D1017] text-slate-400">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">x</th>
                  <th className="px-4 py-2 text-right font-medium">{track.label}(x)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232938]">
                {sampleTable.map((pt, i) => (
                  <tr key={i}>
                    <td className="px-4 py-1.5 text-slate-400">{pt.x.toFixed(3)}</td>
                    <td className="px-4 py-1.5 text-right text-slate-100">
                      {pt.valid ? pt.y.toFixed(4) : 'Indef.'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
          {/* Custom Variables */}
          <div className="rounded border border-[#232938] bg-[#11141C] p-4 space-y-3">
            <h3 className="text-xs font-semibold text-slate-200">Variables personalizadas</h3>
            <div className="space-y-1.5">
              {project.customVariables.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-sky-400">{v.name}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step={0.1}
                      value={v.value}
                      onChange={(e) =>
                        onUpdateProject({
                          customVariables: project.customVariables.map((cv) =>
                            cv.id === v.id ? { ...cv, value: Number(e.target.value) } : cv
                          ),
                        })
                      }
                      className="w-20 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 text-right text-slate-100"
                    />
                    <button
                      onClick={() =>
                        onUpdateProject({
                          customVariables: project.customVariables.filter((cv) => cv.id !== v.id),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                type="text"
                placeholder="k"
                value={newVarName}
                onChange={(e) => setNewVarName(e.target.value)}
                className="w-16 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100"
              />
              <input
                type="number"
                step={0.1}
                value={newVarVal}
                onChange={(e) => setNewVarVal(e.target.value)}
                className="flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100"
              />
              <button
                onClick={addVariable}
                className="rounded bg-[#171B26] border border-[#2B3447] px-2.5 py-1 text-xs text-slate-100 hover:bg-[#1E2433]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Custom Functions */}
          <div className="rounded border border-[#232938] bg-[#11141C] p-4 space-y-3">
            <h3 className="text-xs font-semibold text-slate-200">Funciones personalizadas</h3>
            <div className="space-y-2">
              {project.customFunctions.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="truncate text-slate-200">
                    <span className="text-amber-400">{f.name}</span>({f.arg}) = {f.body}
                  </span>
                  <button
                    onClick={() =>
                      onUpdateProject({
                        customFunctions: project.customFunctions.filter((cf) => cf.id !== f.id),
                      })
                    }
                    className="text-slate-500 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="nombre"
                  value={newFnName}
                  onChange={(e) => setNewFnName(e.target.value)}
                  className="flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100"
                />
                <input
                  type="text"
                  placeholder="x"
                  value={newFnArg}
                  onChange={(e) => setNewFnArg(e.target.value)}
                  className="w-12 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newFnBody}
                  onChange={(e) => setNewFnBody(e.target.value)}
                  className="flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100"
                />
                <button
                  onClick={addCustomFn}
                  className="rounded bg-[#171B26] border border-[#2B3447] px-2.5 py-1 text-xs text-slate-100 hover:bg-[#1E2433]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

const SliderRow: React.FC<{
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
