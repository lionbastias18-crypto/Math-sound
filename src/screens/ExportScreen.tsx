import React, { useMemo, useState } from 'react';
import { Download, Film, Music } from 'lucide-react';
import {
  detectExportCapabilities,
  exportOggLive,
  exportVideoWithVisuals,
  exportWavOrMp3,
} from '../engine/exporter';
import { saveExportedBlob } from '../engine/nativeBridge';
import type { ExportOptions, InstrumentDef, StudioProject } from '../types/studio';

interface ExportScreenProps {
  project: StudioProject;
  instruments: InstrumentDef[];
  onToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ExportScreen: React.FC<ExportScreenProps> = ({
  project,
  instruments,
  onToast,
}) => {
  const caps = useMemo(() => detectExportCapabilities(), []);
  const defaultCycleSec = Math.max(4, Math.min(60, Math.round((project.durationBeats * 60) / Math.max(30, project.bpm))));

  const [format, setFormat] = useState<ExportOptions['format']>('wav');
  const [quality, setQuality] = useState<ExportOptions['quality']>('high');
  const [durationSec, setDurationSec] = useState(defaultCycleSec);
  const [resolution, setResolution] = useState<ExportOptions['resolution']>('720p');
  const [fps, setFps] = useState<ExportOptions['fps']>(30);
  const [showFormulas, setShowFormulas] = useState(true);
  const [showSpectrum, setShowSpectrum] = useState(true);
  const [showWaveform, setShowWaveform] = useState(true);
  const [includedIds, setIncludedIds] = useState<string[]>(project.tracks.map((t) => t.id));
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const isVideo = format === 'mp4' || format === 'webm';

  const toggleTrack = (id: string) => {
    setIncludedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExport = async () => {
    if (includedIds.length === 0) {
      onToast('Selecciona al menos una pista para exportar.', 'error');
      return;
    }
    setBusy(true);
    setProgress({ pct: 5, label: 'Preparando exportación…' });
    const opts: ExportOptions = {
      format,
      quality,
      durationSec,
      resolution,
      fps,
      includedTrackIds: includedIds,
      showFormulas,
      showSpectrum,
      showWaveform,
    };

    try {
      let res: { blob: Blob; filename: string };
      if (format === 'wav' || format === 'mp3') {
        res = await exportWavOrMp3(project, instruments, opts, (pct, label) => setProgress({ pct, label }));
      } else if (format === 'ogg') {
        res = await exportOggLive(project, instruments, opts, (pct, label) => setProgress({ pct, label }));
      } else {
        const videoRes = await exportVideoWithVisuals(project, instruments, opts, (pct, label) => setProgress({ pct, label }));
        res = videoRes;
      }

      const msg = await saveExportedBlob(res.blob, res.filename);
      onToast(`${msg} (${(res.blob.size / (1024 * 1024)).toFixed(2)} MB)`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error durante la exportación.', 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const audioFormatButtons: Array<{ id: ExportOptions['format']; label: string; note: string; supported: boolean }> = [
    { id: 'wav', label: 'WAV', note: 'PCM sin pérdida', supported: caps.wav },
    { id: 'mp3', label: 'MP3', note: 'Estéreo 160–320 kbps', supported: caps.mp3 },
    { id: 'ogg', label: 'OGG', note: caps.ogg ? 'Opus nativo' : 'No compatible en este navegador', supported: caps.ogg },
  ];

  const videoFormatButtons: Array<{ id: ExportOptions['format']; label: string; note: string; supported: boolean }> = [
    { id: 'mp4', label: 'MP4', note: caps.mp4 ? 'Nativo del navegador' : 'Usa WebM si no hay codec MP4', supported: caps.mp4 },
    { id: 'webm', label: 'WebM', note: caps.webm ? 'VP9/Opus nativo' : 'No compatible', supported: caps.webm },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <header className="border-b border-[#232938] pb-4">
        <h1 className="text-2xl font-bold text-slate-50">Exportación</h1>
        <p className="mt-1 text-xs text-slate-400">
          Renderizado real de audio (WAV, MP3, OGG) y vídeo animado sincronizado con fórmulas y espectro
        </p>
      </header>

      {/* Format selection */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Music className="h-4 w-4 text-sky-400" />
            <span>Audio</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {audioFormatButtons.map((b) => (
              <button
                key={b.id}
                disabled={!b.supported}
                onClick={() => setFormat(b.id)}
                className={`rounded border p-3 text-left transition-colors ${
                  format === b.id
                    ? 'border-amber-500 bg-[#171B26] text-slate-100'
                    : b.supported
                    ? 'border-[#232938] bg-[#0B0E14] text-slate-300 hover:border-[#333D54]'
                    : 'border-[#1E2433] bg-[#0B0E14] text-slate-600 cursor-not-allowed'
                }`}
              >
                <p className="text-sm font-semibold">{b.label}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{b.note}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Film className="h-4 w-4 text-amber-400" />
            <span>Vídeo con gráficas</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {videoFormatButtons.map((b) => (
              <button
                key={b.id}
                disabled={!b.supported}
                onClick={() => setFormat(b.id)}
                className={`rounded border p-3 text-left transition-colors ${
                  format === b.id
                    ? 'border-amber-500 bg-[#171B26] text-slate-100'
                    : b.supported
                    ? 'border-[#232938] bg-[#0B0E14] text-slate-300 hover:border-[#333D54]'
                    : 'border-[#1E2433] bg-[#0B0E14] text-slate-600 cursor-not-allowed'
                }`}
              >
                <p className="text-sm font-semibold">{b.label}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{b.note}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Parameters */}
      <section className="rounded border border-[#232938] bg-[#11141C] p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <label className="space-y-1">
          <span className="text-slate-400">Calidad</span>
          <select
            value={quality}
            onChange={(e) => setQuality(e.target.value as ExportOptions['quality'])}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-slate-100"
          >
            <option value="standard">Estándar</option>
            <option value="high">Alta</option>
            <option value="studio">Estudio</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-slate-400">Duración (segundos)</span>
          <input
            type="number"
            min={2}
            max={180}
            value={durationSec}
            onChange={(e) => setDurationSec(Math.max(2, Math.min(180, Number(e.target.value) || 12)))}
            className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 font-mono tabular-nums text-slate-100"
          />
        </label>

        {isVideo && (
          <>
            <label className="space-y-1">
              <span className="text-slate-400">Resolución</span>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ExportOptions['resolution'])}
                className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-slate-100"
              >
                <option value="720p">1280 × 720 (HD)</option>
                <option value="1080p">1920 × 1080 (Full HD)</option>
                <option value="square">1080 × 1080 (Cuadrado)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">FPS</span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as ExportOptions['fps'])}
                className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 font-mono text-slate-100"
              >
                <option value={24}>24 FPS</option>
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
              </select>
            </label>
          </>
        )}
      </section>

      {isVideo && (
        <section className="flex flex-wrap items-center gap-6 rounded border border-[#232938] bg-[#11141C] px-5 py-3.5 text-xs text-slate-200">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showFormulas} onChange={(e) => setShowFormulas(e.target.checked)} className="accent-amber-500" />
            <span>Fórmulas visibles</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showSpectrum} onChange={(e) => setShowSpectrum(e.target.checked)} className="accent-amber-500" />
            <span>Espectro de frecuencias</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showWaveform} onChange={(e) => setShowWaveform(e.target.checked)} className="accent-amber-500" />
            <span>Onda en vivo</span>
          </label>
        </section>
      )}

      {/* Included tracks */}
      <section className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-3">
        <h2 className="text-xs font-semibold text-slate-200">Pistas incluidas</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {project.tracks.map((t) => {
            const checked = includedIds.includes(t.id);
            return (
              <label
                key={t.id}
                className="flex items-center gap-2.5 rounded border border-[#232938] bg-[#0B0E14] px-3 py-2 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTrack(t.id)}
                  className="accent-amber-500"
                />
                <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: t.color }} />
                <span className="font-mono text-slate-200">{t.label}</span>
                <span className="text-slate-400 truncate">{t.name}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Progress & trigger */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded border border-[#232938] bg-[#11141C] p-5">
        <div className="flex-1 space-y-2">
          {progress ? (
            <>
              <div className="flex justify-between text-xs text-slate-200">
                <span>{progress.label}</span>
                <span className="font-mono tabular-nums">{progress.pct}%</span>
              </div>
              <div className="h-2 w-full rounded bg-[#0B0E14] overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">
              {format === 'wav' || format === 'mp3'
                ? 'Renderizado rápido fuera de tiempo real mediante OfflineAudioContext.'
                : 'Grabación sincronizada en tiempo real: espera a que finalice la duración elegida.'}
            </p>
          )}
        </div>

        <button
          disabled={busy}
          onClick={handleExport}
          className="flex items-center justify-center gap-2 rounded bg-amber-500 px-6 py-2.5 text-sm font-semibold text-[#090B10] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>{busy ? 'Exportando…' : `Exportar ${format.toUpperCase()}`}</span>
        </button>
      </section>
    </div>
  );
};
