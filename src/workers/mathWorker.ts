import { sampleFormula } from '../engine/mathParser';
import { generateNotesFromTrack } from '../engine/musicTheory';
import type { CustomFunction, CustomVariable, ScaleId, Track } from '../types/studio';

interface WorkerRequest {
  id: string;
  type: 'sample' | 'notes';
  formula?: string;
  track?: Track;
  durationBeats?: number;
  keyRoot?: number;
  scale?: ScaleId;
  xMin: number;
  xMax: number;
  samples?: number;
  customVars: CustomVariable[];
  customFunctions: CustomFunction[];
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  if (req.type === 'sample' && req.formula !== undefined) {
    const result = sampleFormula(
      req.formula,
      req.xMin,
      req.xMax,
      req.samples ?? 240,
      req.customVars,
      req.customFunctions
    );
    self.postMessage({ id: req.id, type: 'sample', result });
  } else if (req.type === 'notes' && req.track) {
    const result = generateNotesFromTrack(
      req.track,
      req.durationBeats ?? 32,
      req.keyRoot ?? 0,
      req.scale ?? 'menor',
      req.xMin,
      req.xMax,
      req.customVars,
      req.customFunctions
    );
    self.postMessage({ id: req.id, type: 'notes', result });
  }
};
