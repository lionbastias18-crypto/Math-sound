import React, { useEffect, useRef, useState } from 'react';
import { Clipboard, Copy, Play, RefreshCw, Square, Trash2 } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import { findInstrument } from '../engine/instruments';
import { getActiveTrackNotes, midiToNoteName } from '../engine/musicTheory';
import type { InstrumentDef, NoteEvent, StudioProject, Track } from '../types/studio';

interface PianoRollScreenProps {
  project: StudioProject;
  instruments: InstrumentDef[];
  selectedTrackId: string;
  playheadBeat: number;
  isPlaying: boolean;
  onSelectTrack: (id: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onPlayToggle: () => void;
  onToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const MIN_MIDI = 36; // C2
const MAX_MIDI = 84; // C6
const KEY_WIDTH = 54;
const ROW_H = 16;

export const PianoRollScreen: React.FC<PianoRollScreenProps> = ({
  project,
  instruments,
  selectedTrackId,
  playheadBeat,
  isPlaying,
  onSelectTrack,
  onUpdateTrack,
  onPlayToggle,
  onToast,
}) => {
  const track = project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [snap, setSnap] = useState(0.25);
  const [noteLength, setNoteLength] = useState(0.5);
  const [velocity, setVelocity] = useState(0.8);
  const [clipboard, setClipboard] = useState<NoteEvent[]>([]);
  const [dragState, setDragState] = useState<{ noteId: string; offsetBeat: number } | null>(null);

  const notes = track ? getActiveTrackNotes(track) : [];
  const totalBeats = Math.max(8, project.durationBeats);
  const beatPx = 44;
  const canvasW = KEY_WIDTH + totalBeats * beatPx;
  const rows = MAX_MIDI - MIN_MIDI + 1;
  const canvasH = rows * ROW_H;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !track) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    canvas.style.width = `${canvasW}px`;
    canvas.style.height = `${canvasH}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rows & piano keys
    for (let r = 0; r < rows; r++) {
      const midi = MAX_MIDI - r;
      const y = r * ROW_H;
      const pc = midi % 12;
      const isBlack = [1, 3, 6, 8, 10].includes(pc);

      ctx.fillStyle = isBlack ? '#0C0F16' : '#121620';
      ctx.fillRect(KEY_WIDTH, y, canvasW - KEY_WIDTH, ROW_H);

      ctx.strokeStyle = pc === 0 ? '#2E384E' : '#19202E';
      ctx.beginPath();
      ctx.moveTo(KEY_WIDTH, y + ROW_H);
      ctx.lineTo(canvasW, y + ROW_H);
      ctx.stroke();

      // Piano key
      ctx.fillStyle = isBlack ? '#171C27' : '#CBD5E1';
      ctx.fillRect(0, y, KEY_WIDTH - 2, ROW_H - 1);
      if (pc === 0 || !isBlack) {
        ctx.fillStyle = isBlack ? '#94A3B8' : '#0F172A';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(midiToNoteName(midi), 6, y + ROW_H - 4);
      }
    }

    // Vertical grid lines
    const subSteps = Math.max(1, Math.round(1 / snap));
    for (let b = 0; b <= totalBeats * subSteps; b++) {
      const beat = b / subSteps;
      const x = KEY_WIDTH + beat * beatPx;
      const isBar = Math.abs(beat % 4) < 1e-4;
      const isBeat = Math.abs(beat % 1) < 1e-4;
      ctx.strokeStyle = isBar ? '#394661' : isBeat ? '#242D40' : '#161C29';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasH);
      ctx.stroke();
    }

    // Ghost notes from other tracks
    for (const other of project.tracks) {
      if (other.id === track.id || !other.enabled) continue;
      ctx.fillStyle = other.color;
      ctx.globalAlpha = 0.14;
      for (const n of getActiveTrackNotes(other)) {
        if (n.midi < MIN_MIDI || n.midi > MAX_MIDI) continue;
        const r = MAX_MIDI - n.midi;
        ctx.fillRect(KEY_WIDTH + n.time * beatPx, r * ROW_H + 2, Math.max(4, n.duration * beatPx - 1), ROW_H - 4);
      }
    }
    ctx.globalAlpha = 1;

    // Active track notes
    for (const n of notes) {
      if (n.midi < MIN_MIDI || n.midi > MAX_MIDI) continue;
      const r = MAX_MIDI - n.midi;
      const x = KEY_WIDTH + n.time * beatPx;
      const w = Math.max(6, n.duration * beatPx - 1);
      const y = r * ROW_H + 1;
      ctx.fillStyle = track.color;
      ctx.globalAlpha = 0.5 + n.velocity * 0.5;
      ctx.fillRect(x, y, w, ROW_H - 2);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#090B10';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, ROW_H - 2);
    }

    // Playhead
    const phX = KEY_WIDTH + (playheadBeat % totalBeats) * beatPx;
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(phX, 0);
    ctx.lineTo(phX, canvasH);
    ctx.stroke();
  }, [track, notes, project.tracks, playheadBeat, snap, totalBeats, canvasW, canvasH, rows]);

  if (!track) return null;

  const ensureManualList = (): NoteEvent[] => {
    return track.useManualNotes ? [...track.manualNotes] : track.generatedNotes.map((n) => ({ ...n, manual: true }));
  };

  const getCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const beatRaw = (x - KEY_WIDTH) / beatPx;
    const beat = Math.max(0, Math.min(totalBeats - snap, Math.floor(beatRaw / snap) * snap));
    const midi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, MAX_MIDI - Math.floor(y / ROW_H)));
    return { x, y, beat, midi, beatRaw };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, beat, midi, beatRaw } = getCoords(e);
    if (x < KEY_WIDTH) {
      const inst = findInstrument(track.instrumentId, instruments);
      audioEngine.previewNote(inst, midi, 0.35, track.synthOverride, track.sampleOverride);
      return;
    }

    const hit = notes.find(
      (n) => n.midi === midi && beatRaw >= n.time && beatRaw <= n.time + n.duration
    );

    if (hit && e.button === 0 && !e.shiftKey) {
      setDragState({ noteId: hit.id, offsetBeat: beatRaw - hit.time });
      return;
    }

    const list = ensureManualList();
    if (hit && (e.shiftKey || e.button === 2)) {
      const next = list.filter((n) => n.id !== hit.id);
      onUpdateTrack(track.id, { manualNotes: next, useManualNotes: true });
      return;
    }

    const inst = findInstrument(track.instrumentId, instruments);
    audioEngine.previewNote(inst, midi, 0.25, track.synthOverride, track.sampleOverride);
    const created: NoteEvent = {
      id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      time: beat,
      duration: noteLength,
      midi,
      velocity,
      mathValue: 0,
      manual: true,
    };
    onUpdateTrack(track.id, { manualNotes: [...list, created], useManualNotes: true });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    const { beatRaw, midi } = getCoords(e);
    const newBeat = Math.max(0, Math.min(totalBeats - snap, Math.round((beatRaw - dragState.offsetBeat) / snap) * snap));
    const list = ensureManualList();
    const next = list.map((n) => (n.id === dragState.noteId ? { ...n, time: newBeat, midi } : n));
    onUpdateTrack(track.id, { manualNotes: next, useManualNotes: true });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, midi, beatRaw } = getCoords(e);
    if (x < KEY_WIDTH) return;
    const hit = notes.find(
      (n) => n.midi === midi && beatRaw >= n.time && beatRaw <= n.time + n.duration
    );
    if (!hit) return;
    const list = ensureManualList().filter((n) => n.id !== hit.id);
    onUpdateTrack(track.id, { manualNotes: list, useManualNotes: true });
  };

  const handleCopy = () => {
    setClipboard(notes.map((n) => ({ ...n })));
    onToast(`${notes.length} notas copiadas.`, 'info');
  };

  const handlePaste = () => {
    if (clipboard.length === 0) return;
    const shifted = clipboard.map((n) => ({
      ...n,
      id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      time: (n.time + 4) % totalBeats,
      manual: true,
    }));
    const list = ensureManualList();
    onUpdateTrack(track.id, { manualNotes: [...list, ...shifted], useManualNotes: true });
    onToast(`${shifted.length} notas pegadas (+4 beats).`, 'success');
  };

  const handleDuplicateHalf = () => {
    const half = totalBeats / 2;
    const firstHalf = notes.filter((n) => n.time < half);
    const dup = firstHalf.map((n) => ({
      ...n,
      id: `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      time: n.time + half,
      manual: true,
    }));
    onUpdateTrack(track.id, { manualNotes: [...firstHalf, ...dup], useManualNotes: true });
    onToast('Primera mitad duplicada.', 'success');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Piano roll</h1>
          <p className="mt-1 text-xs text-slate-400">
            Haz clic para añadir · Arrastra para mover · Doble clic o Shift+clic para borrar · Las teclas reproducen el instrumento
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onPlayToggle}
            className="flex items-center gap-1.5 rounded bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400"
          >
            {isPlaying ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
            <span>{isPlaying ? 'Detener' : 'Reproducir'}</span>
          </button>
          <button
            onClick={() => onUpdateTrack(track.id, { useManualNotes: false })}
            className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3 py-2 text-xs text-slate-200 hover:bg-[#1E2433]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Regenerar desde fórmula</span>
          </button>
        </div>
      </header>

      {/* Track selector + editing toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#232938] bg-[#11141C] p-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {project.tracks.map((t) => (
            <button
              key={t.id}
              onClick={() => onSelectTrack(t.id)}
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs whitespace-nowrap ${
                t.id === track.id
                  ? 'border-[#3B4661] bg-[#171B26] text-slate-100'
                  : 'border-[#232938] text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: t.color }} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Rejilla</span>
            <select
              value={snap}
              onChange={(e) => setSnap(Number(e.target.value))}
              className="rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-slate-100"
            >
              <option value={0.125}>1/32</option>
              <option value={0.25}>1/16</option>
              <option value={0.5}>1/8</option>
              <option value={1}>1/4</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Duración</span>
            <select
              value={noteLength}
              onChange={(e) => setNoteLength(Number(e.target.value))}
              className="rounded border border-[#2B3447] bg-[#0B0E14] px-2 py-1 font-mono text-slate-100"
            >
              <option value={0.25}>0.25</option>
              <option value={0.5}>0.5</option>
              <option value={1}>1.0</option>
              <option value={2}>2.0</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Velocidad</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={velocity}
              onChange={(e) => setVelocity(Number(e.target.value))}
              className="studio-slider w-16"
            />
          </label>
          <button onClick={handleCopy} className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-300 hover:text-slate-100" title="Copiar notas">
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button onClick={handlePaste} disabled={clipboard.length === 0} className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-300 hover:text-slate-100 disabled:opacity-35" title="Pegar (+4 beats)">
            <Clipboard className="h-3.5 w-3.5" />
          </button>
          <button onClick={handleDuplicateHalf} className="rounded border border-[#2B3447] bg-[#171B26] px-2 py-1 text-slate-300 hover:text-slate-100">
            Duplicar
          </button>
          <button
            onClick={() => onUpdateTrack(track.id, { manualNotes: [], useManualNotes: true })}
            className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-400 hover:text-rose-400"
            title="Vaciar notas"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
        <span>
          Fuente actual: <strong className="text-slate-200">{track.useManualNotes ? 'Edición manual' : 'Generadas por fórmula'}</strong> · {notes.length} notas
        </span>
        <span className="truncate max-w-md">{track.formula}</span>
      </div>

      {/* Scrollable Piano Roll Canvas */}
      <div
        className="overflow-auto rounded border border-[#232938] bg-[#0B0E14] max-h-[540px]"
        onMouseUp={() => setDragState(null)}
        onMouseLeave={() => setDragState(null)}
      >
        <canvas
          ref={canvasRef}
          className="block cursor-crosshair select-none"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
    </div>
  );
};
