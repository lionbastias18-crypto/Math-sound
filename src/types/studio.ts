export type ScreenId =
  | 'home'
  | 'projects'
  | 'math'
  | 'studio'
  | 'pianoroll'
  | 'mixer'
  | 'instruments'
  | 'soundeditor'
  | 'visualizer'
  | 'export'
  | 'settings';

export type MusicalMethod = 'melodico' | 'ritmico' | 'combinado';

export type ScaleId =
  | 'cromatica'
  | 'mayor'
  | 'menor'
  | 'menor_armonica'
  | 'pentatonica_mayor'
  | 'pentatonica_menor'
  | 'dorica'
  | 'frigia'
  | 'lidia'
  | 'mixolidia'
  | 'locria';

export type InstrumentCategory =
  | 'Piano'
  | 'Guitarras'
  | 'Bajos'
  | 'Sintetizadores'
  | 'Leads'
  | 'Pads'
  | 'Baterías'
  | 'Percusión'
  | 'Ambientales'
  | 'Efectos'
  | 'Muestras'
  | 'SoundFont';

export type OscWaveform = 'sine' | 'triangle' | 'sawtooth' | 'square';

export interface SynthParams {
  waveform: OscWaveform;
  secondaryWaveform: OscWaveform;
  secondaryMix: number; // 0..1
  detuneCents: number; // -50..50
  unisonVoices: number; // 1..4
  attack: number; // seconds
  decay: number;
  sustain: number; // 0..1
  release: number;
  filterType: 'lowpass' | 'highpass' | 'bandpass';
  filterCutoff: number; // Hz 80..18000
  filterResonance: number; // Q 0.5..18
  filterEnvAmount: number; // Hz
  lfoRate: number; // Hz
  lfoDepth: number; // 0..1
  lfoTarget: 'pitch' | 'filter' | 'volume';
  isDrum?: boolean;
  drumType?: 'kick' | 'snare' | 'hihat' | 'clap' | 'tom' | 'perc';
  noiseMix: number; // 0..1
}

export interface SampleEditParams {
  trimStart: number; // 0..1
  trimEnd: number; // 0..1
  loopEnabled: boolean;
  loopStart: number; // 0..1
  loopEnd: number; // 0..1
  playbackRate: number; // 0.25..4
  pitchSemitones: number; // -24..24
  gain: number; // 0..2
  reverse: boolean;
  normalized: boolean;
}

export interface InstrumentDef {
  id: string;
  name: string;
  category: InstrumentCategory;
  sourceType: 'synth' | 'sample' | 'sf2';
  synth?: SynthParams;
  sampleId?: string;
  sampleName?: string;
  sampleEdit?: SampleEditParams;
  sfPresetIndex?: number;
  sfBank?: number;
  sfProgram?: number;
  sfBaseMidi?: number;
  description?: string;
}

export interface TrackEffects {
  eqLow: number; // -12..12 dB
  eqMid: number; // -12..12 dB
  eqHigh: number; // -12..12 dB
  distortion: number; // 0..1
  reverbSend: number; // 0..1
  delaySend: number; // 0..1
  filterCutoff: number; // Hz 80..18000
  filterResonance: number; // Q 0.5..18
}

export interface AutomationPoint {
  time: number; // 0..1 normalized across duration
  value: number; // 0..1 normalized
}

export interface TrackAutomation {
  target: 'volume' | 'filterCutoff' | 'pan' | 'reverbSend';
  enabled: boolean;
  points: AutomationPoint[];
}

export interface NoteEvent {
  id: string;
  time: number; // in beats (0..durationBeats)
  duration: number; // in beats
  midi: number; // 24..108
  velocity: number; // 0..1
  mathValue: number;
  manual?: boolean;
}

export interface Track {
  id: string;
  label: string; // Y1, Y2, ...
  name: string;
  color: string;
  formula: string;
  method: MusicalMethod;
  instrumentId: string;
  enabled: boolean;
  muted: boolean;
  solo: boolean;
  volume: number; // 0..1.5
  pan: number; // -1..1
  octave: number; // 1..6
  octaveSpan: number; // 1..3
  quantize: number; // in beats (e.g. 0.25 = 1/16, 0.5 = 1/8, 1 = 1/4)
  sensitivity: number; // 0.1..4
  pitchOffset: number; // semitones -12..12
  freqScale: number; // x domain multiplier 0.1..8
  rhythmThreshold: number; // 0.05..0.95
  gate: number; // 0.15..1.5
  effects: TrackEffects;
  automation: TrackAutomation;
  synthOverride?: Partial<SynthParams>;
  sampleOverride?: Partial<SampleEditParams>;
  manualNotes: NoteEvent[];
  useManualNotes: boolean;
  generatedNotes: NoteEvent[];
  formulaError?: string;
}

export interface CustomVariable {
  id: string;
  name: string;
  value: number;
}

export interface CustomFunction {
  id: string;
  name: string;
  arg: string;
  body: string;
}

export interface StudioProject {
  id: string;
  name: string;
  description: string;
  stylePreset: string;
  bpm: number;
  durationBeats: number; // e.g. 16, 32, 64
  keyRoot: number; // 0=C .. 11=B
  scale: ScaleId;
  tuningHz: number; // default 440
  masterVolume: number; // 0..1.2
  delayTimeBeats: number; // 0.25..1.5
  delayFeedback: number; // 0..0.85
  reverbDecay: number; // 0.5..5.0
  xMin: number;
  xMax: number;
  tracks: Track[];
  customVariables: CustomVariable[];
  customFunctions: CustomFunction[];
  visualSpeed: number; // 0.25..3
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  name: string;
  createdAt: number;
  data: StudioProject;
}

export interface StoredSample {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
  sourceType: 'audio' | 'sf2' | 'sf3';
  data: ArrayBuffer;
  sfPresets?: Array<{
    name: string;
    bank: number;
    program: number;
    baseMidi: number;
    sampleRate: number;
    loopStart: number;
    loopEnd: number;
  }>;
}

export interface StudioSettings {
  autoSaveEnabled: boolean;
  autoSaveIntervalSec: number;
  useWebWorker: boolean;
  lowRamMode: boolean; // Android 4GB optimization
  audioLatencyHint: 'interactive' | 'balanced' | 'playback';
  defaultScale: ScaleId;
  defaultTuningHz: number;
  defaultVisualSpeed: number;
  editorMode: 'simple' | 'pro';
  showFormulasInVisualizer: boolean;
  syncEndpointUrl: string;
  syncApiToken: string;
  syncEnabled: boolean;
}

export interface MathSamplePoint {
  x: number;
  y: number;
  valid: boolean;
}

export interface MathEvalResult {
  points: MathSamplePoint[];
  min: number;
  max: number;
  error?: string;
}

export interface ExportOptions {
  format: 'wav' | 'mp3' | 'ogg' | 'mp4' | 'webm';
  quality: 'standard' | 'high' | 'studio';
  durationSec: number;
  resolution: '720p' | '1080p' | 'square';
  fps: 24 | 30 | 60;
  includedTrackIds: string[];
  showFormulas: boolean;
  showSpectrum: boolean;
  showWaveform: boolean;
}
