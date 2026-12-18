import React, { useEffect, useRef, useState } from 'react';
import { sampleFormula } from '../engine/mathParser';
import type { CustomFunction, CustomVariable, MathEvalResult, Track } from '../types/studio';

interface FormulaGraphProps {
  tracks: Track[];
  xMin: number;
  xMax: number;
  customVariables?: CustomVariable[];
  customFunctions?: CustomFunction[];
  playheadNorm?: number | null; // 0..1
  height?: number;
  compact?: boolean;
  showAxes?: boolean;
  showGrid?: boolean;
  showProbe?: boolean;
  samples?: number;
}

export const FormulaGraph: React.FC<FormulaGraphProps> = ({
  tracks,
  xMin,
  xMax,
  customVariables = [],
  customFunctions = [],
  playheadNorm = null,
  height = 240,
  compact = false,
  showAxes = true,
  showGrid = true,
  showProbe = true,
  samples = 240,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [probe, setProbe] = useState<{ x: number; y: number; px: number; py: number; color: string; label: string } | null>(null);
  const evalsRef = useRef<Array<{ track: Track; res: MathEvalResult }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(120, wrap.clientWidth);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear
    ctx.fillStyle = compact ? '#0D1017' : '#0B0E14';
    ctx.fillRect(0, 0, width, height);

    const padX = compact ? 6 : 42;
    const padTop = compact ? 6 : 16;
    const padBottom = compact ? 6 : 24;
    const plotW = Math.max(10, width - padX - (compact ? 6 : 14));
    const plotH = Math.max(10, height - padTop - padBottom);

    // Grid
    if (showGrid) {
      ctx.strokeStyle = '#181E2B';
      ctx.lineWidth = 1;
      const vSteps = compact ? 4 : 8;
      const hSteps = compact ? 2 : 4;
      for (let i = 0; i <= vSteps; i++) {
        const gx = padX + (i / vSteps) * plotW;
        ctx.beginPath();
        ctx.moveTo(gx, padTop);
        ctx.lineTo(gx, padTop + plotH);
        ctx.stroke();
      }
      for (let i = 0; i <= hSteps; i++) {
        const gy = padTop + (i / hSteps) * plotH;
        ctx.beginPath();
        ctx.moveTo(padX, gy);
        ctx.lineTo(padX + plotW, gy);
        ctx.stroke();
      }
    }

    // Evaluate visible tracks
    const evals = tracks.map((track) => ({
      track,
      res: sampleFormula(track.formula, xMin, xMax, compact ? 120 : samples, customVariables, customFunctions),
    }));
    evalsRef.current = evals;

    let globalMin = Infinity;
    let globalMax = -Infinity;
    for (const e of evals) {
      if (e.res.points.length > 0 && !e.res.error) {
        if (e.res.min < globalMin) globalMin = e.res.min;
        if (e.res.max > globalMax) globalMax = e.res.max;
      }
    }
    if (!Number.isFinite(globalMin) || !Number.isFinite(globalMax) || Math.abs(globalMax - globalMin) < 1e-6) {
      globalMin = -1;
      globalMax = 1;
    }

    const spanY = globalMax - globalMin;
    const toY = (y: number) => padTop + plotH - ((y - globalMin) / spanY) * (plotH * 0.88) - plotH * 0.06;

    // Axes & labels
    if (showAxes) {
      if (globalMin <= 0 && globalMax >= 0) {
        const zy = toY(0);
        ctx.strokeStyle = '#2E384E';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, zy);
        ctx.lineTo(padX + plotW, zy);
        ctx.stroke();
      }
      if (!compact) {
        ctx.fillStyle = '#64748B';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(globalMax.toFixed(2), padX - 6, padTop + 10);
        ctx.fillText(((globalMax + globalMin) / 2).toFixed(2), padX - 6, padTop + plotH / 2 + 3);
        ctx.fillText(globalMin.toFixed(2), padX - 6, padTop + plotH - 2);

        ctx.textAlign = 'center';
        const xTicks = 4;
        for (let i = 0; i <= xTicks; i++) {
          const tx = padX + (i / xTicks) * plotW;
          const xv = xMin + (i / xTicks) * (xMax - xMin);
          ctx.fillText(xv.toFixed(1), tx, height - 6);
        }
      }
    }

    // Curves
    for (const { track, res } of evals) {
      if (res.error || res.points.length === 0) continue;
      ctx.strokeStyle = track.color;
      ctx.globalAlpha = track.enabled && !track.muted ? 0.95 : 0.3;
      ctx.lineWidth = compact ? 1.5 : 2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < res.points.length; i++) {
        const p = res.points[i];
        if (!p.valid) {
          started = false;
          continue;
        }
        const px = padX + (i / (res.points.length - 1)) * plotW;
        const py = toY(p.y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Playhead
    if (playheadNorm !== null && playheadNorm >= 0 && playheadNorm <= 1) {
      const phX = padX + playheadNorm * plotW;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(phX, padTop);
      ctx.lineTo(phX, padTop + plotH);
      ctx.stroke();
    }

    // Crosshair probe
    if (probe && showProbe && !compact) {
      ctx.strokeStyle = 'rgba(241,245,249,0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(probe.px, padTop);
      ctx.lineTo(probe.px, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = probe.color;
      ctx.beginPath();
      ctx.arc(probe.px, toY(probe.y), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [tracks, xMin, xMax, customVariables, customFunctions, playheadNorm, height, compact, showAxes, showGrid, probe, showProbe, samples]);

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!showProbe || compact || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const padX = 42;
    const plotW = Math.max(10, rect.width - padX - 14);
    const localX = e.clientX - rect.left;
    const norm = Math.max(0, Math.min(1, (localX - padX) / plotW));
    const first = evalsRef.current.find((ev) => !ev.res.error && ev.res.points.length > 0);
    if (!first) return;
    const idx = Math.round(norm * (first.res.points.length - 1));
    const pt = first.res.points[idx];
    if (!pt || !pt.valid) return;
    setProbe({
      x: pt.x,
      y: pt.y,
      px: padX + norm * plotW,
      py: e.clientY - rect.top,
      color: first.track.color,
      label: first.track.label,
    });
  };

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded border border-[#232938] bg-[#0B0E14]">
      <canvas
        ref={canvasRef}
        className={showProbe && !compact ? 'block w-full cursor-crosshair' : 'block w-full'}
        onMouseMove={handleMove}
        onMouseLeave={() => setProbe(null)}
      />
      {probe && showProbe && !compact && (
        <div className="pointer-events-none absolute top-2 right-2 rounded border border-[#2B3447] bg-[#090B10]/90 px-2.5 py-1 font-mono text-[11px] text-slate-200 tabular-nums">
          <span style={{ color: probe.color }}>{probe.label}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span>x={probe.x.toFixed(2)}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span>y={probe.y.toFixed(3)}</span>
        </div>
      )}
    </div>
  );
};
