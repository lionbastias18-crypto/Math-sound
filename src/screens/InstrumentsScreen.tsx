import React, { useRef, useState } from 'react';
import { FileAudio, Trash2, Upload, Volume2 } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import { INSTRUMENT_CATEGORIES } from '../engine/instruments';
import type { InstrumentCategory, InstrumentDef, StudioProject, Track } from '../types/studio';

interface InstrumentsScreenProps {
  project: StudioProject;
  instruments: InstrumentDef[];
  customInstruments: InstrumentDef[];
  selectedTrackId: string;
  onSelectTrack: (id: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onImportAudioFile: (file: File) => Promise<void>;
  onImportSoundFontFile: (file: File) => Promise<void>;
  onDeleteCustomInstrument: (id: string) => Promise<void>;
}

const PREVIEW_KEYS = [
  { label: 'C4', midi: 60 },
  { label: 'D4', midi: 62 },
  { label: 'E4', midi: 64 },
  { label: 'F4', midi: 65 },
  { label: 'G4', midi: 67 },
  { label: 'A4', midi: 69 },
  { label: 'B4', midi: 71 },
  { label: 'C5', midi: 72 },
];

export const InstrumentsScreen: React.FC<InstrumentsScreenProps> = ({
  project,
  instruments,
  customInstruments,
  selectedTrackId,
  onSelectTrack,
  onUpdateTrack,
  onImportAudioFile,
  onImportSoundFontFile,
  onDeleteCustomInstrument,
}) => {
  const [category, setCategory] = useState<'Todos' | InstrumentCategory>('Todos');
  const [search, setSearch] = useState('');
  const [auditionInst, setAuditionInst] = useState<InstrumentDef>(instruments[0]);
  const [importing, setImporting] = useState(false);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const sfInputRef = useRef<HTMLInputElement | null>(null);

  const targetTrack = project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0];

  const filtered = instruments.filter((i) => {
    const matchCat = category === 'Todos' || i.category === category;
    const matchQ =
      !search.trim() ||
      i.name.toLowerCase().includes(search.toLowerCase()) ||
      i.category.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchQ;
  });

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>, isSF: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      if (isSF) {
        await onImportSoundFontFile(file);
      } else {
        await onImportAudioFile(file);
      }
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232938] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Biblioteca de instrumentos</h1>
          <p className="mt-1 text-xs text-slate-400">
            Sintetizadores integrados · Importación WAV, MP3, OGG y FLAC · Motor SoundFont SF2 y SF3 nativo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={audioInputRef}
            type="file"
            accept=".wav,.mp3,.ogg,.flac,audio/*"
            className="hidden"
            onChange={(e) => handleFileImport(e, false)}
          />
          <input
            ref={sfInputRef}
            type="file"
            accept=".sf2,.sf3"
            className="hidden"
            onChange={(e) => handleFileImport(e, true)}
          />
          <button
            disabled={importing}
            onClick={() => audioInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Importar sonido (WAV/MP3/OGG/FLAC)</span>
          </button>
          <button
            disabled={importing}
            onClick={() => sfInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400 whitespace-nowrap"
          >
            <FileAudio className="h-3.5 w-3.5" />
            <span>{importing ? 'Cargando…' : 'Cargar SoundFont SF2/SF3'}</span>
          </button>
        </div>
      </header>

      {/* Filter + target track bar */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar instrumento…"
            className="w-56 rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'Todos' | InstrumentCategory)}
            className="rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="Todos">Todas las categorías</option>
            {INSTRUMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span>Asignar a pista:</span>
          <select
            value={targetTrack?.id || ''}
            onChange={(e) => onSelectTrack(e.target.value)}
            className="rounded border border-[#2B3447] bg-[#11141C] px-2.5 py-1.5 text-xs text-slate-100"
          >
            {project.tracks.map((t) => (
              <option key={t.id} value={t.id}>{t.label} · {t.name}</option>
            ))}
          </select>
        </label>
      </section>

      {/* Preview keyboard */}
      <section className="rounded border border-[#232938] bg-[#11141C] p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">Previsualizando</p>
          <p className="text-sm font-semibold text-slate-100 mt-0.5">
            {auditionInst.name} <span className="font-normal text-slate-400">· {auditionInst.category}</span>
          </p>
        </div>
        <div className="flex items-center gap-1">
          {PREVIEW_KEYS.map((k) => (
            <button
              key={k.midi}
              onClick={() => audioEngine.previewNote(auditionInst, k.midi, 0.5)}
              className="w-10 h-12 rounded border border-[#2B3447] bg-[#171B26] text-[11px] font-mono text-slate-200 hover:bg-amber-500 hover:text-[#090B10] hover:border-amber-400 transition-colors"
            >
              {k.label}
            </button>
          ))}
        </div>
      </section>

      {/* Instrument grid */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((inst) => {
          const isAssigned = targetTrack?.instrumentId === inst.id;
          const isCustom = customInstruments.some((c) => c.id === inst.id);
          return (
            <div
              key={inst.id}
              className={`rounded border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isAssigned
                  ? 'border-amber-500/60 bg-[#171B26]'
                  : 'border-[#232938] bg-[#11141C] hover:border-[#333D54]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-400">
                      {inst.category}
                      {inst.sourceType === 'sf2' && ' · SoundFont'}
                      {inst.sourceType === 'sample' && ' · Audio importado'}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-100 mt-0.5">{inst.name}</h3>
                  </div>
                  {isCustom && (
                    <button
                      onClick={() => onDeleteCustomInstrument(inst.id)}
                      className="text-slate-500 hover:text-rose-400"
                      title="Eliminar instrumento importado"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {inst.description && (
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">{inst.description}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E2433]">
                <button
                  onClick={() => {
                    setAuditionInst(inst);
                    audioEngine.previewNote(inst, 60, 0.55);
                  }}
                  className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-slate-100"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Escuchar</span>
                </button>
                <button
                  onClick={() => targetTrack && onUpdateTrack(targetTrack.id, { instrumentId: inst.id })}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    isAssigned
                      ? 'bg-amber-500 text-[#090B10]'
                      : 'border border-[#2B3447] bg-[#171B26] text-slate-200 hover:bg-[#1E2433]'
                  }`}
                >
                  {isAssigned ? `Asignado a ${targetTrack.label}` : `Asignar a ${targetTrack?.label || 'pista'}`}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
