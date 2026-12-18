import type { ScaleId, StudioProject, Track, TrackEffects } from '../types/studio';
import { generateNotesFromTrack } from './musicTheory';

export const TRACK_COLORS = [
  '#38BDF8', // Y1 Sky cyan
  '#A78BFA', // Y2 Violet
  '#F59E0B', // Y3 Amber
  '#FB7185', // Y4 Rose
  '#34D399', // Y5 Emerald
  '#2DD4BF', // Y6 Teal
  '#F472B6', // Y7 Pink
  '#FACC15', // Y8 Yellow
  '#60A5FA', // Y9 Blue
  '#FB923C', // Y10 Orange
];

export function defaultEffects(overrides?: Partial<TrackEffects>): TrackEffects {
  return {
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    distortion: 0,
    reverbSend: 0.18,
    delaySend: 0.12,
    filterCutoff: 12000,
    filterResonance: 1.0,
    ...overrides,
  };
}

export function createTrack(partial: Partial<Track> & { index: number }): Track {
  const idx = partial.index;
  const label = partial.label || `Y${idx + 1}`;
  const color = partial.color || TRACK_COLORS[idx % TRACK_COLORS.length];
  return {
    id: partial.id || `track-${idx + 1}-${Date.now().toString(36).slice(-4)}`,
    label,
    name: partial.name || `Pista ${label}`,
    color,
    formula: partial.formula ?? 'sin(pi * x / 2)',
    method: partial.method || 'melodico',
    instrumentId: partial.instrumentId || 'synth-analog',
    enabled: partial.enabled ?? true,
    muted: partial.muted ?? false,
    solo: partial.solo ?? false,
    volume: partial.volume ?? 0.72,
    pan: partial.pan ?? 0,
    octave: partial.octave ?? 3,
    octaveSpan: partial.octaveSpan ?? 2,
    quantize: partial.quantize ?? 0.25,
    sensitivity: partial.sensitivity ?? 1.0,
    pitchOffset: partial.pitchOffset ?? 0,
    freqScale: partial.freqScale ?? 1.0,
    rhythmThreshold: partial.rhythmThreshold ?? 0.52,
    gate: partial.gate ?? 0.8,
    effects: defaultEffects(partial.effects),
    automation: partial.automation || {
      target: 'filterCutoff',
      enabled: false,
      points: [
        { time: 0, value: 0.35 },
        { time: 0.5, value: 0.9 },
        { time: 1, value: 0.45 },
      ],
    },
    manualNotes: partial.manualNotes || [],
    useManualNotes: partial.useManualNotes ?? false,
    generatedNotes: [],
  };
}

export interface StylePreset {
  id: string;
  name: string;
  description: string;
  bpm: number;
  keyRoot: number;
  scale: ScaleId;
  durationBeats: number;
  delayTimeBeats: number;
  delayFeedback: number;
  reverbDecay: number;
  tracks: Array<Partial<Track>>;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'electronica',
    name: 'Electrónica',
    description: 'Armonía modular equilibrada con bajo rítmico y ambiente abierto.',
    bpm: 124,
    keyRoot: 9, // A
    scale: 'menor',
    durationBeats: 32,
    delayTimeBeats: 0.75,
    delayFeedback: 0.36,
    reverbDecay: 2.2,
    tracks: [
      {
        name: 'Melodía principal',
        formula: 'sin(π(4floor(x/4)+mod(x,2))/4) · cos(π(4floor(x/4)+mod(x,2))/2)',
        method: 'combinado',
        instrumentId: 'lead-crystal',
        octave: 4,
        octaveSpan: 1.5,
        quantize: 0.25,
        volume: 0.62,
        pan: -0.15,
        effects: defaultEffects({ reverbSend: 0.32, delaySend: 0.28, filterCutoff: 6200 }),
      },
      {
        name: 'Segunda melodía',
        formula: 'cos(π * x / 3) + 0.4 * sin(2 * π * x / 4)',
        method: 'melodico',
        instrumentId: 'synth-pluck',
        octave: 3,
        octaveSpan: 1.2,
        quantize: 0.5,
        volume: 0.54,
        pan: 0.22,
        effects: defaultEffects({ reverbSend: 0.25, delaySend: 0.38, filterCutoff: 4200 }),
      },
      {
        name: 'Ritmo',
        formula: 'step(mod(x, 1), 0.5) * cos(π * x) + 0.3 * sin(2 * π * x)',
        method: 'ritmico',
        instrumentId: 'bass-acid',
        octave: 2,
        octaveSpan: 1,
        quantize: 0.25,
        rhythmThreshold: 0.45,
        volume: 0.68,
        effects: defaultEffects({ distortion: 0.18, filterCutoff: 1400, eqLow: 3 }),
      },
      {
        name: 'Percusión',
        formula: 'pulse(x, 1, 0.25) + 0.5 * step(mod(x + 0.5, 2), 0.5)',
        method: 'ritmico',
        instrumentId: 'drum-kick',
        octave: 2,
        quantize: 0.5,
        rhythmThreshold: 0.4,
        volume: 0.85,
        effects: defaultEffects({ eqLow: 4, reverbSend: 0.05, delaySend: 0 }),
      },
      {
        name: 'Efectos',
        formula: 'exp(-mod(x, 4) * 1.4) * sin(φ * x * 2)',
        method: 'ritmico',
        instrumentId: 'drum-hihat',
        octave: 5,
        quantize: 0.25,
        rhythmThreshold: 0.38,
        volume: 0.36,
        pan: 0.3,
        effects: defaultEffects({ reverbSend: 0.22, delaySend: 0.24, eqHigh: 3 }),
      },
      {
        name: 'Ambiente',
        formula: 'sin(x / 2) * cos(x / 5) + 0.25 * sin(φ * x / 3)',
        method: 'melodico',
        instrumentId: 'pad-warm',
        octave: 3,
        octaveSpan: 1,
        quantize: 2,
        gate: 1.4,
        volume: 0.44,
        effects: defaultEffects({ reverbSend: 0.58, delaySend: 0.22, filterCutoff: 2200 }),
      },
    ],
  },
  {
    id: 'hardtekk',
    name: 'Hardtekk',
    description: 'Bombo contundente a 168 BPM, síncopas rápidas y bajo ácido saturado.',
    bpm: 168,
    keyRoot: 5, // F
    scale: 'frigia',
    durationBeats: 32,
    delayTimeBeats: 0.5,
    delayFeedback: 0.32,
    reverbDecay: 1.3,
    tracks: [
      {
        name: 'Melodía principal',
        formula: 'saw(x * 1.5) * step(mod(x, 2), 1.5) + 0.5 * tri(x * 3)',
        method: 'combinado',
        instrumentId: 'lead-supersaw',
        octave: 4,
        quantize: 0.25,
        volume: 0.55,
        effects: defaultEffects({ distortion: 0.32, filterCutoff: 5400, delaySend: 0.22 }),
      },
      {
        name: 'Segunda melodía',
        formula: 'mod(floor(x * 2), 5) * sin(π * x / 2)',
        method: 'melodico',
        instrumentId: 'bass-acid',
        octave: 2,
        quantize: 0.25,
        volume: 0.65,
        effects: defaultEffects({ distortion: 0.45, filterCutoff: 1900, filterResonance: 6.5 }),
      },
      {
        name: 'Ritmo',
        formula: 'pulse(x, 1, 0.2) + pulse(x - 0.5, 4, 0.25)',
        method: 'ritmico',
        instrumentId: 'drum-kick-hard',
        octave: 1,
        quantize: 0.25,
        rhythmThreshold: 0.35,
        volume: 0.96,
        effects: defaultEffects({ distortion: 0.42, eqLow: 5, reverbSend: 0.04, delaySend: 0 }),
      },
      {
        name: 'Percusión',
        formula: 'step(mod(x + 0.5, 1), 0.25) * abs(sin(π * x * 4))',
        method: 'ritmico',
        instrumentId: 'drum-hihat',
        octave: 5,
        quantize: 0.25,
        rhythmThreshold: 0.3,
        volume: 0.48,
        effects: defaultEffects({ eqHigh: 4, reverbSend: 0.08 }),
      },
      {
        name: 'Efectos',
        formula: 'square(x * 3) * exp(-mod(x, 2) * 3)',
        method: 'ritmico',
        instrumentId: 'fx-glitch',
        octave: 4,
        quantize: 0.25,
        rhythmThreshold: 0.5,
        volume: 0.4,
        effects: defaultEffects({ delaySend: 0.42, reverbSend: 0.2 }),
      },
      {
        name: 'Ambiente',
        formula: 'sin(x * 0.5) * 0.7',
        method: 'melodico',
        instrumentId: 'amb-drone',
        octave: 2,
        quantize: 2,
        gate: 1.4,
        volume: 0.32,
        effects: defaultEffects({ reverbSend: 0.45, filterCutoff: 1100 }),
      },
    ],
  },
  {
    id: 'techno',
    name: 'Techno',
    description: 'Pulso hipnótico minimalista a 134 BPM con filtros resonantes.',
    bpm: 134,
    keyRoot: 0, // C
    scale: 'menor',
    durationBeats: 32,
    delayTimeBeats: 0.75,
    delayFeedback: 0.45,
    reverbDecay: 2.0,
    tracks: [
      { name: 'Melodía principal', formula: 'sin(π * floor(x * 2) / 3) * cos(x)', method: 'combinado', instrumentId: 'synth-pluck', octave: 3, quantize: 0.25, volume: 0.58, effects: defaultEffects({ delaySend: 0.42, reverbSend: 0.28, filterCutoff: 2800 }) },
      { name: 'Segunda melodía', formula: 'mod(floor(x), 4) - 1.5', method: 'melodico', instrumentId: 'bass-acid', octave: 2, quantize: 0.25, volume: 0.66, effects: defaultEffects({ distortion: 0.25, filterCutoff: 1200, filterResonance: 5 }) },
      { name: 'Ritmo', formula: 'pulse(x, 1, 0.2)', method: 'ritmico', instrumentId: 'drum-kick', octave: 1, quantize: 0.5, rhythmThreshold: 0.3, volume: 0.92, effects: defaultEffects({ eqLow: 4, reverbSend: 0.04, delaySend: 0 }) },
      { name: 'Percusión', formula: 'step(mod(x + 0.5, 1), 0.25)', method: 'ritmico', instrumentId: 'perc-clap', octave: 4, quantize: 0.5, rhythmThreshold: 0.35, volume: 0.46, effects: defaultEffects({ reverbSend: 0.24 }) },
      { name: 'Efectos', formula: 'cos(x * φ) * exp(-mod(x, 3))', method: 'ritmico', instrumentId: 'fx-sweep', octave: 4, quantize: 0.5, rhythmThreshold: 0.45, volume: 0.35, effects: defaultEffects({ delaySend: 0.48, reverbSend: 0.35 }) },
      { name: 'Ambiente', formula: 'sin(x / 3) + 0.3 * sin(x / 7)', method: 'melodico', instrumentId: 'amb-drone', octave: 2, quantize: 2, gate: 1.4, volume: 0.36, effects: defaultEffects({ reverbSend: 0.55, filterCutoff: 1300 }) },
    ],
  },
  {
    id: 'edm',
    name: 'EDM',
    description: 'Leads supersaw brillantes, bajos potentes y energía de festival.',
    bpm: 128,
    keyRoot: 2, // D
    scale: 'mayor',
    durationBeats: 32,
    delayTimeBeats: 0.5,
    delayFeedback: 0.34,
    reverbDecay: 2.6,
    tracks: [
      { name: 'Melodía principal', formula: 'abs(sin(π * x / 2)) + 0.5 * cos(π * x / 4)', method: 'melodico', instrumentId: 'lead-supersaw', octave: 4, quantize: 0.25, volume: 0.65, effects: defaultEffects({ reverbSend: 0.38, delaySend: 0.28 }) },
      { name: 'Segunda melodía', formula: 'sin(π * x / 4) * step(mod(x, 2), 0.5)', method: 'combinado', instrumentId: 'piano-grand', octave: 4, quantize: 0.5, volume: 0.5, effects: defaultEffects({ reverbSend: 0.3 }) },
      { name: 'Ritmo', formula: 'sin(π * x * 2)', method: 'ritmico', instrumentId: 'bass-fm', octave: 2, quantize: 0.25, rhythmThreshold: 0.42, volume: 0.72, effects: defaultEffects({ eqLow: 3 }) },
      { name: 'Percusión', formula: 'pulse(x, 1, 0.25)', method: 'ritmico', instrumentId: 'drum-kick', octave: 1, quantize: 0.5, rhythmThreshold: 0.3, volume: 0.9, effects: defaultEffects({ eqLow: 4, reverbSend: 0.06, delaySend: 0 }) },
      { name: 'Efectos', formula: 'pulse(x + 0.5, 1, 0.25)', method: 'ritmico', instrumentId: 'drum-hihat', octave: 5, quantize: 0.5, rhythmThreshold: 0.35, volume: 0.42, effects: defaultEffects({ eqHigh: 3 }) },
      { name: 'Ambiente', formula: 'cos(x / 4)', method: 'melodico', instrumentId: 'pad-warm', octave: 3, quantize: 2, gate: 1.4, volume: 0.46, effects: defaultEffects({ reverbSend: 0.6 }) },
    ],
  },
  {
    id: 'ambient',
    name: 'Ambient',
    description: 'Paisajes sonoros lentos con proporciones irracionales y larga reverberación.',
    bpm: 78,
    keyRoot: 7, // G
    scale: 'lidia',
    durationBeats: 32,
    delayTimeBeats: 1.0,
    delayFeedback: 0.58,
    reverbDecay: 4.2,
    tracks: [
      { name: 'Melodía principal', formula: 'sin(φ * x / 3) * cos(x / 5)', method: 'melodico', instrumentId: 'amb-glass', octave: 4, quantize: 1, gate: 1.4, volume: 0.54, effects: defaultEffects({ reverbSend: 0.72, delaySend: 0.48 }) },
      { name: 'Segunda melodía', formula: 'ln(abs(sin(x / 2)) + 1) * cos(x / 4)', method: 'melodico', instrumentId: 'pad-warm', octave: 3, quantize: 2, gate: 1.5, volume: 0.52, effects: defaultEffects({ reverbSend: 0.76, filterCutoff: 1900 }) },
      { name: 'Ritmo', formula: 'exp(-mod(x, 6) * 0.8) * sin(x)', method: 'melodico', instrumentId: 'piano-electric', octave: 3, quantize: 1, gate: 1.2, volume: 0.44, effects: defaultEffects({ reverbSend: 0.55, delaySend: 0.4 }) },
      { name: 'Percusión', formula: 'step(mod(x, 8), 0.5)', method: 'ritmico', instrumentId: 'perc-tom', octave: 2, quantize: 1, rhythmThreshold: 0.4, volume: 0.3, effects: defaultEffects({ reverbSend: 0.65 }) },
      { name: 'Efectos', formula: 'sin(x / e) * cos(x / π)', method: 'melodico', instrumentId: 'fx-sweep', octave: 4, quantize: 2, volume: 0.25, effects: defaultEffects({ reverbSend: 0.7, delaySend: 0.5 }) },
      { name: 'Ambiente', formula: 'sin(x / 8) + 0.3 * cos(x / 3)', method: 'melodico', instrumentId: 'amb-drone', octave: 2, quantize: 2, gate: 1.5, volume: 0.56, effects: defaultEffects({ reverbSend: 0.82, filterCutoff: 1200 }) },
    ],
  },
  {
    id: 'orquestal',
    name: 'Orquestal',
    description: 'Cuerdas amplias, piano acústico y timbales expresivos en 96 BPM.',
    bpm: 96,
    keyRoot: 2, // D
    scale: 'menor_armonica',
    durationBeats: 32,
    delayTimeBeats: 0.75,
    delayFeedback: 0.25,
    reverbDecay: 3.4,
    tracks: [
      { name: 'Melodía principal', formula: 'sin(π * x / 4) + 0.5 * sin(π * x / 2)', method: 'melodico', instrumentId: 'piano-grand', octave: 4, quantize: 0.5, gate: 1.1, volume: 0.66, effects: defaultEffects({ reverbSend: 0.48 }) },
      { name: 'Segunda melodía', formula: 'cos(π * x / 6) * 1.1', method: 'melodico', instrumentId: 'pad-strings', octave: 3, quantize: 1, gate: 1.4, volume: 0.58, effects: defaultEffects({ reverbSend: 0.62, filterCutoff: 3200 }) },
      { name: 'Ritmo', formula: 'tri(x / 2) * cos(π * x / 4)', method: 'melodico', instrumentId: 'guitar-pluck', octave: 3, quantize: 0.5, volume: 0.48, effects: defaultEffects({ reverbSend: 0.36 }) },
      { name: 'Percusión', formula: 'pulse(x, 4, 0.5) + 0.5 * pulse(x - 2, 4, 0.25)', method: 'ritmico', instrumentId: 'perc-tom', octave: 2, quantize: 0.5, rhythmThreshold: 0.4, volume: 0.6, effects: defaultEffects({ reverbSend: 0.45 }) },
      { name: 'Efectos', formula: 'sin(x * 1.5) * exp(-mod(x, 4))', method: 'melodico', instrumentId: 'amb-glass', octave: 5, quantize: 1, volume: 0.35, effects: defaultEffects({ reverbSend: 0.64 }) },
      { name: 'Ambiente', formula: 'cos(x / 5)', method: 'melodico', instrumentId: 'pad-strings', octave: 2, quantize: 2, gate: 1.5, volume: 0.5, effects: defaultEffects({ reverbSend: 0.68, filterCutoff: 1800 }) },
    ],
  },
  {
    id: 'cinematico',
    name: 'Cinemático',
    description: 'Tensión dramática con graves profundos y crescendos exponenciales.',
    bpm: 88,
    keyRoot: 9, // A
    scale: 'menor',
    durationBeats: 32,
    delayTimeBeats: 0.75,
    delayFeedback: 0.46,
    reverbDecay: 3.8,
    tracks: [
      { name: 'Melodía principal', formula: 'sin(x / 2) * (0.4 + 0.6 * mod(x, 8) / 8)', method: 'melodico', instrumentId: 'pad-strings', octave: 4, quantize: 0.5, gate: 1.3, volume: 0.62, effects: defaultEffects({ reverbSend: 0.65 }) },
      { name: 'Segunda melodía', formula: 'cos(φ * x / 2) * sin(x / 4)', method: 'melodico', instrumentId: 'piano-grand', octave: 3, quantize: 0.5, gate: 1.1, volume: 0.54, effects: defaultEffects({ reverbSend: 0.55, delaySend: 0.3 }) },
      { name: 'Ritmo', formula: 'pulse(x, 2, 0.5) * (1 + sin(x / 4))', method: 'ritmico', instrumentId: 'bass-sub', octave: 1, quantize: 0.5, rhythmThreshold: 0.35, volume: 0.78, effects: defaultEffects({ eqLow: 4, reverbSend: 0.25 }) },
      { name: 'Percusión', formula: 'pulse(x, 4, 0.4) + 0.6 * pulse(x - 1.5, 4, 0.2)', method: 'ritmico', instrumentId: 'perc-tom', octave: 2, quantize: 0.5, rhythmThreshold: 0.35, volume: 0.7, effects: defaultEffects({ reverbSend: 0.5 }) },
      { name: 'Efectos', formula: 'exp(-mod(x, 8) * 0.4) * sin(x * 2)', method: 'melodico', instrumentId: 'fx-sweep', octave: 3, quantize: 1, volume: 0.38, effects: defaultEffects({ reverbSend: 0.68, delaySend: 0.4 }) },
      { name: 'Ambiente', formula: 'sin(x / 6) * 0.9', method: 'melodico', instrumentId: 'amb-drone', octave: 2, quantize: 2, gate: 1.5, volume: 0.52, effects: defaultEffects({ reverbSend: 0.78, filterCutoff: 1400 }) },
    ],
  },
  {
    id: 'chiptune',
    name: 'Chiptune',
    description: 'Ondas cuadradas retro de 8-bit y arpegios modulares veloces.',
    bpm: 148,
    keyRoot: 0, // C
    scale: 'pentatonica_mayor',
    durationBeats: 32,
    delayTimeBeats: 0.25,
    delayFeedback: 0.2,
    reverbDecay: 0.9,
    tracks: [
      { name: 'Melodía principal', formula: 'mod(floor(x * 2), 7) - 3 + sin(π * x)', method: 'melodico', instrumentId: 'synth-chip', octave: 4, quantize: 0.25, gate: 0.75, volume: 0.52, effects: defaultEffects({ reverbSend: 0.1, delaySend: 0.15 }) },
      { name: 'Segunda melodía', formula: 'tri(x * 1.5) * 1.2', method: 'combinado', instrumentId: 'synth-chip', octave: 3, quantize: 0.25, gate: 0.6, volume: 0.38, effects: defaultEffects({ reverbSend: 0.08 }) },
      { name: 'Ritmo', formula: 'square(π * x / 2)', method: 'melodico', instrumentId: 'bass-fm', octave: 2, quantize: 0.5, gate: 0.7, volume: 0.62, effects: defaultEffects({ reverbSend: 0.04, delaySend: 0 }) },
      { name: 'Percusión', formula: 'pulse(x, 1, 0.25)', method: 'ritmico', instrumentId: 'drum-snare', octave: 4, quantize: 0.5, rhythmThreshold: 0.4, volume: 0.42, effects: defaultEffects({ reverbSend: 0.06 }) },
      { name: 'Efectos', formula: 'pulse(x * 2, 1, 0.2)', method: 'ritmico', instrumentId: 'drum-hihat', octave: 5, quantize: 0.25, rhythmThreshold: 0.35, volume: 0.32, effects: defaultEffects({ reverbSend: 0.04 }) },
      { name: 'Ambiente', formula: 'sin(x / 2)', method: 'melodico', instrumentId: 'synth-pluck', octave: 3, quantize: 1, volume: 0.28, enabled: false, effects: defaultEffects({ reverbSend: 0.15 }) },
    ],
  },
  {
    id: 'experimental',
    name: 'Música experimental',
    description: 'Funciones por tramos, logaritmos y poli-ritmos aperiódicos.',
    bpm: 112,
    keyRoot: 4, // E
    scale: 'locria',
    durationBeats: 32,
    delayTimeBeats: 0.625,
    delayFeedback: 0.55,
    reverbDecay: 3.1,
    tracks: [
      { name: 'Melodía principal', formula: '{ sin(3*x) if mod(x, 3) < 1; cos(5*x) if mod(x, 3) < 2; tan(x/4)/3 else }', method: 'combinado', instrumentId: 'fx-glitch', octave: 4, quantize: 0.25, volume: 0.52, effects: defaultEffects({ delaySend: 0.45, reverbSend: 0.4 }) },
      { name: 'Segunda melodía', formula: 'ln(abs(x) + 1) * sin(φ * x)', method: 'melodico', instrumentId: 'amb-glass', octave: 3, quantize: 0.375, volume: 0.46, effects: defaultEffects({ reverbSend: 0.52, delaySend: 0.38 }) },
      { name: 'Ritmo', formula: 'abs(sin(x * π / 3)) * rand(floor(x * 4))', method: 'ritmico', instrumentId: 'perc-wood', octave: 3, quantize: 0.25, rhythmThreshold: 0.42, volume: 0.64, effects: defaultEffects({ delaySend: 0.4, reverbSend: 0.3 }) },
      { name: 'Percusión', formula: 'step(sin(x * 2.3), 0.3)', method: 'ritmico', instrumentId: 'drum-kick-hard', octave: 1, quantize: 0.25, rhythmThreshold: 0.45, volume: 0.72, effects: defaultEffects({ distortion: 0.22 }) },
      { name: 'Efectos', formula: 'exp(-mod(x, 2.7) * 2) * cos(x * 4)', method: 'ritmico', instrumentId: 'fx-sweep', octave: 4, quantize: 0.25, rhythmThreshold: 0.38, volume: 0.42, effects: defaultEffects({ reverbSend: 0.6, delaySend: 0.5 }) },
      { name: 'Ambiente', formula: 'sin(x / e) * cos(x / φ)', method: 'melodico', instrumentId: 'amb-drone', octave: 2, quantize: 2, gate: 1.5, volume: 0.48, effects: defaultEffects({ reverbSend: 0.7 }) },
    ],
  },
];

export function createProjectFromPreset(presetId = 'electronica', customName?: string): StudioProject {
  const preset = STYLE_PRESETS.find((p) => p.id === presetId) || STYLE_PRESETS[0];
  const now = Date.now();
  const project: StudioProject = {
    id: `proj-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: customName || `Composición ${preset.name}`,
    description: preset.description,
    stylePreset: preset.id,
    bpm: preset.bpm,
    durationBeats: preset.durationBeats,
    keyRoot: preset.keyRoot,
    scale: preset.scale,
    tuningHz: 440,
    masterVolume: 0.85,
    delayTimeBeats: preset.delayTimeBeats,
    delayFeedback: preset.delayFeedback,
    reverbDecay: preset.reverbDecay,
    xMin: 0,
    xMax: 16,
    tracks: preset.tracks.map((t, index) => createTrack({ ...t, index })),
    customVariables: [
      { id: 'v-1', name: 'a', value: 1.5 },
      { id: 'v-2', name: 'b', value: 0.8 },
    ],
    customFunctions: [
      { id: 'f-1', name: 'onda', arg: 'x', body: 'sin(pi * x) * cos(x / 2)' },
    ],
    visualSpeed: 1.0,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };

  return recomputeAllTrackNotes(project);
}

export function recomputeAllTrackNotes(project: StudioProject): StudioProject {
  const tracks = project.tracks.map((track) => {
    const res = generateNotesFromTrack(
      track,
      project.durationBeats,
      project.keyRoot,
      project.scale,
      project.xMin,
      project.xMax,
      project.customVariables,
      project.customFunctions
    );
    return {
      ...track,
      generatedNotes: res.notes,
      formulaError: res.error,
    };
  });
  return { ...project, tracks };
}
