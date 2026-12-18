import React, { useEffect, useState } from 'react';
import { HardDrive, Smartphone } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { detectExportCapabilities } from '../engine/exporter';
import { SCALE_DEFINITIONS } from '../engine/musicTheory';
import { estimateStorageUsage } from '../engine/storage';
import type { ScaleId, StudioSettings } from '../types/studio';

interface SettingsScreenProps {
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [storage, setStorage] = useState<{ usedBytes: number; quotaBytes: number }>({ usedBytes: 0, quotaBytes: 0 });
  const caps = detectExportCapabilities();

  useEffect(() => {
    estimateStorageUsage().then(setStorage).catch(() => {});
  }, []);

  const usedMb = (storage.usedBytes / (1024 * 1024)).toFixed(2);
  const quotaMb = storage.quotaBytes > 0 ? `${(storage.quotaBytes / (1024 * 1024)).toFixed(0)} MB` : 'N/D';

  const checks = [
    { label: 'Web Audio API', ok: typeof AudioContext !== 'undefined' },
    { label: 'IndexedDB local', ok: typeof indexedDB !== 'undefined' },
    { label: 'Web Workers', ok: typeof Worker !== 'undefined' },
    { label: 'Exportación WAV / MP3', ok: caps.wav && caps.mp3 },
    { label: 'Exportación OGG/Opus', ok: caps.ogg },
    { label: 'Exportación MP4 nativa', ok: caps.mp4 },
    { label: 'Exportación WebM nativa', ok: caps.webm },
    { label: 'Decodificación FLAC', ok: caps.flacDecode },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Configuración</h1>
          <p className="mt-1 text-xs text-slate-400">
            Rendimiento para Android 4 GB RAM, audio, autoguardado, sincronización opcional y diagnósticos
          </p>
        </div>
        <PWAInstallButton />
      </header>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Audio y rendimiento</h2>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">Perfil de latencia de audio</span>
            <select
              value={settings.audioLatencyHint}
              onChange={(e) => onUpdateSettings({ audioLatencyHint: e.target.value as StudioSettings['audioLatencyHint'] })}
              className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-slate-100"
            >
              <option value="interactive">Interactiva (baja latencia)</option>
              <option value="balanced">Equilibrada (recomendada móvil)</option>
              <option value="playback">Reproducción estable (ahorro CPU)</option>
            </select>
          </label>

          <label className="flex items-start gap-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lowRamMode}
              onChange={(e) => onUpdateSettings({ lowRamMode: e.target.checked })}
              className="mt-0.5 accent-amber-500"
            />
            <span>
              <strong>Modo bajo consumo (Android 4 GB RAM)</strong>
              <span className="block text-slate-400 mt-0.5">Reduce muestras de gráficas y barras del espectro para mantener fluidez.</span>
            </span>
          </label>

          <label className="flex items-start gap-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.useWebWorker}
              onChange={(e) => onUpdateSettings({ useWebWorker: e.target.checked })}
              className="mt-0.5 accent-amber-500"
            />
            <span>
              <strong>Procesamiento en Web Worker</strong>
              <span className="block text-slate-400 mt-0.5">Calcula fórmulas complejas en segundo plano sin bloquear la interfaz.</span>
            </span>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">Escala predeterminada</span>
            <select
              value={settings.defaultScale}
              onChange={(e) => onUpdateSettings({ defaultScale: e.target.value as ScaleId })}
              className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-slate-100"
            >
              {(Object.keys(SCALE_DEFINITIONS) as ScaleId[]).map((s) => (
                <option key={s} value={s}>{SCALE_DEFINITIONS[s].label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Guardado y sincronización opcional</h2>

          <label className="flex items-center gap-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoSaveEnabled}
              onChange={(e) => onUpdateSettings({ autoSaveEnabled: e.target.checked })}
              className="accent-amber-500"
            />
            <span>Activar autoguardado de recuperación en IndexedDB</span>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">Intervalo de autoguardado (segundos)</span>
            <input
              type="number"
              min={5}
              max={120}
              value={settings.autoSaveIntervalSec}
              onChange={(e) => onUpdateSettings({ autoSaveIntervalSec: Math.max(5, Math.min(120, Number(e.target.value) || 15)) })}
              className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 font-mono tabular-nums text-slate-100"
            />
          </label>

          <div className="border-t border-[#232938] pt-3 space-y-2.5">
            <p className="text-xs font-medium text-slate-200">Servidor de sincronización remoto (opcional)</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              La aplicación funciona 100 % sin cuenta ni Internet. Si dispones de una API REST HTTPS propia, introdúcela aquí para sincronizar proyectos bajo demanda.
            </p>
            <input
              type="url"
              placeholder="https://tu-servidor.com/api/proyectos"
              value={settings.syncEndpointUrl}
              onChange={(e) => onUpdateSettings({ syncEndpointUrl: e.target.value })}
              className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-1.5 font-mono text-xs text-slate-100"
            />
            <input
              type="password"
              placeholder="Token Bearer opcional"
              value={settings.syncApiToken}
              onChange={(e) => onUpdateSettings({ syncApiToken: e.target.value })}
              className="w-full rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-1.5 font-mono text-xs text-slate-100"
            />
          </div>
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <HardDrive className="h-4 w-4 text-sky-400" />
            <span>Compatibilidad y almacenamiento</span>
          </div>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            Espacio local usado: {usedMb} MB de {quotaMb}
          </p>
          <div className="divide-y divide-[#1E2433] text-xs">
            {checks.map((c) => (
              <div key={c.label} className="flex items-center justify-between py-1.5">
                <span className="text-slate-300">{c.label}</span>
                <span className={c.ok ? 'text-emerald-400' : 'text-amber-400'}>
                  {c.ok ? 'Compatible' : 'No disponible'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Smartphone className="h-4 w-4 text-amber-400" />
            <span>Compilación Android APK (Capacitor)</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Este proyecto incluye <code className="text-slate-200">capacitor.config.ts</code> y el puente nativo de exportación y compartición para Android. Para compilar el APK instalable desde un equipo con Android Studio y Java 17:
          </p>
          <pre className="rounded border border-[#232938] bg-[#0B0E14] p-3 font-mono text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
{`npm run build
npx cap add android
npx cap sync android
npx cap open android`}
          </pre>
          <p className="text-[11px] text-slate-400">
            Consulta <code className="text-slate-200">ANDROID_BUILD.md</code> para la guía de firma del APK de lanzamiento y permisos de almacenamiento.
          </p>
        </div>
      </section>
    </div>
  );
};
