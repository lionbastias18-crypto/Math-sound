import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Copy,
  Download,
  FolderOpen,
  History,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  listSnapshots,
  parseProjectBackup,
  serializeProjectBackup,
  syncProjectToRemote,
} from '../engine/storage';
import { saveExportedBlob } from '../engine/nativeBridge';
import type { ProjectSnapshot, StudioProject, StudioSettings } from '../types/studio';
import { ConfirmModal } from '../components/ToastHost';

interface ProjectsScreenProps {
  project: StudioProject;
  savedProjects: StudioProject[];
  settings: StudioSettings;
  recoveryDraft: { project: StudioProject; savedAt: number } | null;
  onSaveProject: (customName?: string) => Promise<void>;
  onCreateNew: (name: string) => void;
  onOpenProject: (p: StudioProject) => void;
  onDeleteProject: (id: string) => Promise<void>;
  onRestoreSnapshot: (snap: ProjectSnapshot) => void;
  onRecoverDraft: () => void;
  onDismissRecovery: () => void;
  onToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ProjectsScreen: React.FC<ProjectsScreenProps> = ({
  project,
  savedProjects,
  settings,
  recoveryDraft,
  onSaveProject,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
  onRestoreSnapshot,
  onRecoverDraft,
  onDismissRecovery,
  onToast,
}) => {
  const [newName, setNewName] = useState('');
  const [saveAsName, setSaveAsName] = useState(project.name);
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<StudioProject | null>(null);
  const [syncConflict, setSyncConflict] = useState<{ message: string; remote: StudioProject } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSaveAsName(project.name);
    listSnapshots(project.id).then(setSnapshots).catch(() => setSnapshots([]));
  }, [project.id, project.version, project.name]);

  const handleExportJson = async (p: StudioProject) => {
    const json = serializeProjectBackup(p);
    const blob = new Blob([json], { type: 'application/json' });
    const safe = p.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'proyecto';
    const msg = await saveExportedBlob(blob, `${safe}.nmm.json`);
    onToast(msg, 'success');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseProjectBackup(text);
      onOpenProject(imported);
      onToast(`Proyecto "${imported.name}" importado correctamente.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo importar el archivo.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoteSync = async (force = false) => {
    setSyncBusy(true);
    try {
      const res = await syncProjectToRemote(project, settings.syncEndpointUrl, settings.syncApiToken, force);
      if (res.status === 'conflict' && res.remoteProject) {
        setSyncConflict({ message: res.message, remote: res.remoteProject });
      } else if (res.status === 'pushed') {
        onToast(res.message, 'success');
      } else {
        onToast(res.message, 'error');
      }
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232938] pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Mis proyectos</h1>
          <p className="mt-1 text-xs text-slate-400">
            Almacenamiento local persistente en IndexedDB · Copias de seguridad JSON · Historial de versiones
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleImportJson} />
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-2 rounded border border-[#2B3447] bg-[#171B26] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Importar proyecto</span>
          </button>
          <button
            onClick={() => handleExportJson(project)}
            className="flex items-center gap-2 rounded border border-[#2B3447] bg-[#171B26] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar copia (.nmm.json)</span>
          </button>
        </div>
      </header>

      {/* Crash recovery prompt */}
      {recoveryDraft && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded border border-amber-500/40 bg-[#1B170F] px-4 py-3">
          <div>
            <p className="text-sm font-medium text-amber-200">
              Se detectó una copia de recuperación automática sin guardar
            </p>
            <p className="text-xs text-amber-300/80 mt-0.5 font-mono">
              {recoveryDraft.project.name} · {new Date(recoveryDraft.savedAt).toLocaleString('es-ES')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onRecoverDraft}
              className="rounded bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-[#090B10] hover:bg-amber-400"
            >
              Recuperar
            </button>
            <button
              onClick={onDismissRecovery}
              className="rounded border border-[#2B3447] px-3 py-1.5 text-xs text-slate-300 hover:text-slate-100"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {/* Save current / Save as / New project */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Guardar proyecto actual</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              placeholder="Nombre del proyecto"
              className="flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            />
            <button
              onClick={() => onSaveProject()}
              className="flex items-center gap-1.5 rounded bg-amber-500 px-4 py-2 text-xs font-semibold text-[#090B10] hover:bg-amber-400 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Guardar</span>
            </button>
            <button
              onClick={() => onSaveProject(saveAsName.trim() || `${project.name} (copia)`)}
              className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Guardar como</span>
            </button>
          </div>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            Versión actual v{project.version} · {project.tracks.length} pistas · Autoguardado {settings.autoSaveEnabled ? `cada ${settings.autoSaveIntervalSec}s` : 'desactivado'}
          </p>
        </div>

        <div className="rounded border border-[#232938] bg-[#11141C] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Crear nuevo proyecto</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej. Variación armónica en La menor"
              className="flex-1 rounded border border-[#2B3447] bg-[#0B0E14] px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            />
            <button
              onClick={() => {
                onCreateNew(newName.trim() || 'Nuevo estudio matemático');
                setNewName('');
              }}
              className="flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-[#1E2433] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Crear</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Sincronización remota opcional (requiere servidor HTTPS propio)</span>
            <button
              disabled={syncBusy || !settings.syncEndpointUrl}
              onClick={() => handleRemoteSync(false)}
              className="flex items-center gap-1.5 text-sky-400 hover:text-sky-300 disabled:text-slate-600 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>{syncBusy ? 'Sincronizando…' : 'Sincronizar ahora'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Project list */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">Biblioteca local ({savedProjects.length})</h2>
        {savedProjects.length === 0 ? (
          <div className="rounded border border-[#232938] bg-[#11141C] p-8 text-center text-sm text-slate-400">
            No hay proyectos guardados todavía. Pulsa «Guardar» para almacenar el proyecto actual en IndexedDB.
          </div>
        ) : (
          <div className="overflow-x-auto rounded border border-[#232938] bg-[#11141C]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232938] bg-[#0D1017] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Proyecto</th>
                  <th className="px-4 py-3 font-medium">Estilo</th>
                  <th className="px-4 py-3 font-medium text-right">BPM</th>
                  <th className="px-4 py-3 font-medium text-right">Pistas</th>
                  <th className="px-4 py-3 font-medium text-right">Versión</th>
                  <th className="px-4 py-3 font-medium">Actualizado</th>
                  <th className="px-4 py-3 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232938]">
                {savedProjects.map((p) => (
                  <tr key={p.id} className="hover:bg-[#151923]">
                    <td className="px-4 py-3 font-medium text-slate-100">
                      {p.name}
                      {p.id === project.id && (
                        <span className="ml-2 text-[11px] font-normal text-amber-400">Activo</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-400 capitalize">{p.stylePreset}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{p.bpm}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">{p.tracks.length}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">v{p.version}</td>
                    <td className="px-4 py-3 text-slate-400 font-mono tabular-nums">
                      {new Date(p.updatedAt).toLocaleString('es-ES')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => onOpenProject(p)}
                          className="flex items-center gap-1 rounded border border-[#2B3447] bg-[#171B26] px-2.5 py-1 text-slate-200 hover:bg-[#1E2433]"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Abrir</span>
                        </button>
                        <button
                          onClick={() => handleExportJson(p)}
                          className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-300 hover:text-slate-100"
                          title="Exportar copia"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(p)}
                          className="rounded border border-[#2B3447] bg-[#171B26] p-1.5 text-slate-400 hover:text-rose-400"
                          title="Eliminar proyecto"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Version history */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-100">Historial de versiones de «{project.name}»</h2>
        </div>
        {snapshots.length === 0 ? (
          <p className="text-xs text-slate-400">
            Cada guardado manual genera automáticamente una instantánea restaurable aquí.
          </p>
        ) : (
          <div className="divide-y divide-[#232938] rounded border border-[#232938] bg-[#11141C]">
            {snapshots.map((snap) => (
              <div key={snap.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                <div>
                  <span className="text-slate-200 font-medium">{snap.name}</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {new Date(snap.createdAt).toLocaleString('es-ES')}
                  </span>
                </div>
                <button
                  onClick={() => onRestoreSnapshot(snap)}
                  className="flex items-center gap-1 text-amber-400 hover:text-amber-300"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Eliminar proyecto local"
        message={`¿Deseas eliminar «${deleteTarget?.name || ''}» y todo su historial de versiones de IndexedDB?`}
        confirmLabel="Eliminar"
        danger
        onConfirm={async () => {
          if (deleteTarget) await onDeleteProject(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={Boolean(syncConflict)}
        title="Conflicto de versión remota"
        message={
          syncConflict
            ? `${syncConflict.message} Versión local: ${new Date(project.updatedAt).toLocaleString('es-ES')} · Remota: ${new Date(syncConflict.remote.updatedAt).toLocaleString('es-ES')}.`
            : ''
        }
        confirmLabel="Subir versión local"
        cancelLabel="Descargar remota"
        onConfirm={() => {
          setSyncConflict(null);
          handleRemoteSync(true);
        }}
        onCancel={() => {
          if (syncConflict) {
            onOpenProject(syncConflict.remote);
            onToast('Se cargó la versión remota.', 'info');
          }
          setSyncConflict(null);
        }}
      />
    </div>
  );
};
