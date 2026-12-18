import type { CustomFunction, CustomVariable, NoteEvent, ScaleId, Track } from '../types/studio';
import { compileFormula, evaluateFormula } from './mathParser';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALE_DEFINITIONS: Record<ScaleId, { label: string; intervals: number[] }> = {
  cromatica: { label: 'Cromática', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  mayor: { label: 'Mayor', intervals: [0, 2, 4, 5, 7, 9, 11] },
  menor: { label: 'Menor natural', intervals: [0, 2, 3, 5, 7, 8, 10] },
  menor_armonica: { label: 'Menor armónica', intervals: [0, 2, 3, 5, 7, 8, 11] },
  pentatonica_mayor: { label: 'Pentatónica mayor', intervals: [0, 2, 4, 7, 9] },
  pentatonica_menor: { label: 'Pentatónica menor', intervals: [0, 3, 5, 7, 10] },
  dorica: { label: 'Dórica', intervals: [0, 2, 3, 5, 7, 9, 10] },
  frigia: { label: 'Frigia', intervals: [0, 1, 3, 5, 7, 8, 10] },
  lidia: { label: 'Lidia', intervals: [0, 2, 4, 6, 7, 9, 11] },
  mixolidia: { label: 'Mixolidia', intervals: [0, 2, 4, 5, 7, 9, 10] },
  locria: { label: 'Locria', intervals: [0, 1, 3, 5, 6, 8, 10] },
};

export function midiToFrequency(midi: number, tuningHz = 440): number {
  return tuningHz * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi: number): string {
  const m = Math.round(midi);
  const note = NOTE_NAMES[((m % 12) + 12) % 12];
  const oct = Math.floor(m / 12) - 1;
  return `${note}${oct}`;
}

export function quantizeMidiToScale(
  rawMidi: number,
  keyRoot: number,
  scale: ScaleId
): number {
  const intervals = SCALE_DEFINITIONS[scale]?.intervals ?? SCALE_DEFINITIONS.menor.intervals;
  const clamped = Math.max(24, Math.min(108, rawMidi));
  const rel = clamped - keyRoot;
  const oct = Math.floor(rel / 12);
  const deg = ((rel % 12) + 12) % 12;

  let best = intervals[0];
  let minDiff = 99;
  for (const iv of intervals) {
    const diff = Math.abs(iv - deg);
    if (diff < minDiff) {
      minDiff = diff;
      best = iv;
    }
    const wrapDiff = Math.abs(iv + 12 - deg);
    if (wrapDiff < minDiff) {
      minDiff = wrapDiff;
      best = iv + 12;
    }
  }
  return Math.max(24, Math.min(108, keyRoot + oct * 12 + best));
}

export interface GenerateNotesResult {
  notes: NoteEvent[];
  error?: string;
}

/**
 * Converts a mathematical formula into playable NoteEvents using one of three methods:
 * - melodico: Maps mathematical amplitude to pitched scale notes.
 * - ritmico: Detects changes, crossings, and peaks to trigger rhythmic hits.
 * - combinado: Produces synchronized melodies and rhythmic accents simultaneously.
 */
export function generateNotesFromTrack(
  track: Track,
  durationBeats: number,
  keyRoot: number,
  scale: ScaleId,
  xMin: number,
  xMax: number,
  customVars: CustomVariable[] = [],
  customFunctions: CustomFunction[] = []
): GenerateNotesResult {
  const compiled = compileFormula(track.formula, customFunctions);
  if (compiled.error) {
    return { notes: [], error: compiled.error };
  }

  const varMap: Record<string, number> = {};
  for (const v of customVars) {
    const key = v.name.toLowerCase().trim();
    if (key) varMap[key] = v.value;
  }

  const step = Math.max(0.125, Math.min(2, track.quantize || 0.25));
  const totalSteps = Math.max(1, Math.min(512, Math.floor(durationBeats / step)));
  const span = Math.max(0.01, xMax - xMin);

  // Sample values at each quantized beat step
  const values: number[] = [];
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < totalSteps; i++) {
    const tNorm = i / totalSteps;
    const x = xMin + tNorm * span * track.freqScale;
    const raw = evaluateFormula(compiled, x, varMap, customFunctions);
    const val = Number.isFinite(raw) ? raw : 0;
    values.push(val);
    if (val < minVal) minVal = val;
    if (val > maxVal) maxVal = val;
  }

  const range = Math.max(1e-4, maxVal - minVal);
  const notes: NoteEvent[] = [];
  const baseMidi = Math.max(24, Math.min(96, (track.octave + 1) * 12 + keyRoot + track.pitchOffset));
  const semitoneSpan = Math.max(7, Math.round(track.octaveSpan * 12));

  let prevNorm = 0.5;
  let prevDelta = 0;

  for (let i = 0; i < totalSteps; i++) {
    const val = values[i];
    const norm = Math.max(0, Math.min(1, (val - minVal) / range));
    const adjustedNorm = Math.max(0, Math.min(1, 0.5 + (norm - 0.5) * track.sensitivity));
    const time = i * step;
    const delta = Math.abs(norm - prevNorm);
    const signedDelta = norm - prevNorm;

    if (track.method === 'melodico') {
      // Trigger note on value change or every few steps so melodies breathe naturally
      const shouldTrigger = i === 0 || delta > 0.035 || i % Math.max(1, Math.round(0.5 / step)) === 0;
      if (shouldTrigger && Math.abs(val) > 1e-6) {
        const rawMidi = baseMidi + adjustedNorm * semitoneSpan;
        const midi = quantizeMidiToScale(rawMidi, keyRoot, scale);
        const velocity = Math.max(0.22, Math.min(1, 0.35 + adjustedNorm * 0.6));
        notes.push({
          id: `${track.id}-n-${i}`,
          time,
          duration: Math.max(0.1, step * track.gate),
          midi,
          velocity,
          mathValue: val,
        });
      }
    } else if (track.method === 'ritmico') {
      // Rhythmic onset detection via derivative peaks, zero crossings, or threshold exceedance
      const isPeak = prevDelta > 0 && signedDelta <= 0 && norm >= track.rhythmThreshold * 0.6;
      const crossesThreshold = norm >= track.rhythmThreshold && prevNorm < track.rhythmThreshold;
      const beatPulse = Math.abs(val) > 0.001 && delta > track.rhythmThreshold * 0.48;
      if (i === 0 && norm > 0.2 || isPeak || crossesThreshold || beatPulse) {
        const midi = quantizeMidiToScale(baseMidi + (i % 4 === 0 ? 0 : 7 * (adjustedNorm > 0.65 ? 1 : 0)), keyRoot, scale);
        const velocity = Math.max(0.3, Math.min(1, 0.4 + Math.min(0.6, delta * 1.4 + norm * 0.3)));
        notes.push({
          id: `${track.id}-r-${i}`,
          time,
          duration: Math.max(0.08, step * Math.min(0.85, track.gate)),
          midi,
          velocity,
          mathValue: val,
        });
      }
    } else {
      // Combinado: melodic pitch + rhythmic gate/velocity accents
      const strongHit = delta > track.rhythmThreshold * 0.32 || norm > track.rhythmThreshold * 0.85 || i % 2 === 0;
      if (strongHit) {
        const rawMidi = baseMidi + adjustedNorm * semitoneSpan;
        const midi = quantizeMidiToScale(rawMidi, keyRoot, scale);
        const accent = Math.abs(val) > 0.5 ? 0.18 : 0;
        const velocity = Math.max(0.25, Math.min(1, 0.35 + adjustedNorm * 0.45 + accent));
        notes.push({
          id: `${track.id}-c-${i}`,
          time,
          duration: Math.max(0.1, step * (delta > 0.25 ? 0.55 : 0.95) * track.gate),
          midi,
          velocity,
          mathValue: val,
        });
      }
    }

    prevDelta = signedDelta;
    prevNorm = norm;
  }

  return { notes };
}

export function getActiveTrackNotes(track: Track): NoteEvent[] {
  return track.useManualNotes ? track.manualNotes : track.generatedNotes;
}
