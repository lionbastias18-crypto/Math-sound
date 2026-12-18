import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Play, Square } from 'lucide-react';
import { audioEngine } from '../engine/audioEngine';
import { sampleFormula } from '../engine/mathParser';
import type { StudioProject } from '../types/studio';

interface VisualizerScreenProps {
  project: StudioProject;
  isPlaying: boolean;
  lowRamMode: boolean;
  onPlayToggle: () => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
}

type VizMode = 'completo' | 'ondas' | 'espectro' | 'lissajous';

export const VisualizerScreen: React.FC<VisualizerScreenProps> = ({
  project,
  isPlaying,
  lowRamMode,
  onPlayToggle,
  onUpdateProject,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<VizMode>('completo');
  const [showFormulas, setShowFormulas] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const samplesCount = lowRamMode ? 140 : 280;
    const preSampled = project.tracks
      .filter((t) => t.enabled && !t.muted)
      .map((t) => ({
        track: t,
        res: sampleFormula(t.formula, project.xMin, project.xMax, samplesCount, project.customVariables, project.customFunctions),
      }));

    const waveBuf = new Uint8Array(new ArrayBuffer(512));
    const specBuf = new Uint8Array(new ArrayBuffer(256));
    let raf = 0;
    let phase = 0;

    const render = () => {
      const wrap = stageRef.current;
      const w = wrap?.clientWidth || 960;
      const h = 440;
      const dpr = Math.min(lowRamMode ? 1 : 2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      phase += (isPlaying ? 0.032 : 0.008) * project.visualSpeed;
      audioEngine.getMasterWaveform(waveBuf);
      audioEngine.getMasterSpectrum(specBuf);

      ctx.fillStyle = '#090B10';
      ctx.fillRect(0, 0, w, h);

      // Background subtle grid
      ctx.strokeStyle = '#151A26';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 64) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 64) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }

      const beat = audioEngine.getCurrentBeat();
      const beatNorm = (beat % Math.max(1, project.durationBeats)) / Math.max(1, project.durationBeats);

      if (mode === 'lissajous') {
        const cx = w / 2;
        const cy = h / 2;
        const r = Math.min(w, h) * 0.36;
        const a = preSampled[0]?.res.points || [];
        const b = preSampled[1]?.res.points || a;

        ctx.strokeStyle = preSampled[0]?.track.color || '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i++) {
          const idxB = (i + Math.floor(phase * 10)) % Math.max(1, len);
          const x = cx + Math.tanh(a[i]?.y || 0) * r;
          const y = cy + Math.tanh(b[idxB]?.y || 0) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Audio reactive circle
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 120; i++) {
          const ang = (i / 120) * Math.PI * 2;
          const amp = (waveBuf[i % waveBuf.length] - 128) / 128;
          const rr = r * 0.65 + amp * 55;
          const x = cx + Math.cos(ang + phase * 0.5) * rr;
          const y = cy + Math.sin(ang + phase * 0.5) * rr;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      } else {
        // Math curves
        if (mode === 'completo' || mode === 'ondas') {
          const plotTop = 26;
          const plotH = mode === 'completo' ? h * 0.5 : h * 0.72;
          preSampled.forEach(({ track, res }) => {
            if (!res.points.length || res.error) return;
            const span = Math.max(1e-4, res.max - res.min);
            ctx.strokeStyle = track.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            let started = false;
            for (let i = 0; i < res.points.length; i++) {
              const p = res.points[i];
              if (!p.valid) { started = false; continue; }
              const px = (i / (res.points.length - 1)) * w;
              const py = plotTop + plotH - ((p.y - res.min) / span) * plotH * 0.85 - plotH * 0.075;
              if (!started) { ctx.moveTo(px, py); started = true; } else { ctx.lineTo(px, py); }
            }
            ctx.stroke();
          });

          // Playhead
          const phX = beatNorm * w;
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(phX, plotTop);
          ctx.lineTo(phX, plotTop + plotH);
          ctx.stroke();
        }

        // Frequency spectrum
        if (mode === 'completo' || mode === 'espectro') {
          const bars = lowRamMode ? 48 : 80;
          const sH = mode === 'espectro' ? h * 0.74 : h * 0.28;
          const sBottom = h - 22;
          const bw = w / bars;
          for (let i = 0; i < bars; i++) {
            const val = specBuf[i] / 255;
            const bh = Math.max(3, val * sH);
            ctx.fillStyle = i % 3 === 0 ? '#F59E0B' : i % 2 === 0 ? '#38BDF8' : '#A78BFA';
            ctx.globalAlpha = 0.25 + val * 0.75;
            ctx.fillRect(i * bw + 1, sBottom - bh, Math.max(2, bw - 3), bh);
          }
          ctx.globalAlpha = 1;
        }

        // Oscilloscope waveform
        if (mode === 'completo' || mode === 'ondas') {
          const cy = mode === 'completo' ? h * 0.72 : h * 0.86;
          ctx.strokeStyle = '#F1F5F9';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < waveBuf.length; i += 2) {
            const x = (i / waveBuf.length) * w;
            const y = cy + ((waveBuf[i] - 128) / 128) * 44;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      // Formulas overlay
      if (showFormulas) {
        ctx.font = '11px "JetBrains Mono", monospace';
        preSampled.slice(0, 4).forEach(({ track }, i) => {
          ctx.fillStyle = track.color;
          const label = `${track.label}: ${track.formula.slice(0, 52)}${track.formula.length > 52 ? '…' : ''}`;
          ctx.fillText(label, 14, 20 + i * 16);
        });
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [project, isPlaying, mode, showFormulas, lowRamMode]);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Visualizador</h1>
          <p className="mt-1 text-xs text-slate-400">
            Gráficas matemáticas, forma de onda, espectro FFT y curva armónica Lissajous sincronizados en Canvas 2D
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
            onClick={toggleFullscreen}
            className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3 py-2 text-xs text-slate-200 hover:bg-[#1E2433]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Pantalla completa</span>
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded border border-[#232938] bg-[#11141C] p-3 text-xs">
        <div className="flex items-center gap-1 rounded bg-[#0B0E14] p-1 border border-[#232938]">
          {([
            ['completo', 'Completo'],
            ['ondas', 'Ondas'],
            ['espectro', 'Espectro FFT'],
            ['lissajous', 'Lissajous'],
          ] as Array<[VizMode, string]>).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setMode(id)}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                mode === id ? 'bg-amber-500 text-[#090B10]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-slate-300">
            <span>Velocidad visual</span>
            <input
              type="range"
              min={0.25}
              max={3}
              step={0.05}
              value={project.visualSpeed}
              onChange={(e) => onUpdateProject({ visualSpeed: Number(e.target.value) })}
              className="studio-slider w-24"
            />
            <span className="font-mono tabular-nums text-slate-100 w-9">{project.visualSpeed.toFixed(2)}×</span>
          </label>
          <label className="flex items-center gap-2 text-slate-300">
            <input
              type="checkbox"
              checked={showFormulas}
              onChange={(e) => setShowFormulas(e.target.checked)}
              className="accent-amber-500"
            />
            <span>Mostrar fórmulas</span>
          </label>
        </div>
      </div>

      <div ref={stageRef} className="rounded border border-[#232938] bg-[#090B10] overflow-hidden">
        <canvas ref={canvasRef} className="block w-full" />
      </div>
    </div>
  );
};
