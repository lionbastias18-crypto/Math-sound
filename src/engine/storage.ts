import type {
  ProjectSnapshot,
  StoredSample,
  StudioProject,
  StudioSettings,
} from '../types/studio';

const DB_NAME = 'nmm_studio_db';
const DB_VERSION = 1;

export const DEFAULT_SETTINGS: StudioSettings = {
  autoSaveEnabled: true,
  autoSaveIntervalSec: 15,
  useWebWorker: true,
  lowRamMode: false,
  audioLatencyHint: 'interactive',
  defaultScale: 'menor',
  defaultTuningHz: 440,
  defaultVisualSpeed: 1,
  editorMode: 'simple',
  showFormulasInVisualizer: true,
  syncEndpointUrl: '',
  syncApiToken: '',
  syncEnabled: false,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        const s = db.createObjectStore('snapshots', { keyPath: 'id' });
        s.createIndex('byProject', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains('samples')) {
        db.createObjectStore('samples', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir la base de datos local.'));
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listProjects(): Promise<StudioProject[]> {
  const db = await openDB();
  const tx = db.transaction('projects', 'readonly');
  const rows = await reqToPromise(tx.objectStore('projects').getAll());
  return (rows as StudioProject[]).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: StudioProject): Promise<StudioProject> {
  const db = await openDB();
  const updated: StudioProject = {
    ...project,
    updatedAt: Date.now(),
    version: (project.version || 0) + 1,
  };
  const tx = db.transaction('projects', 'readwrite');
  tx.objectStore('projects').put(updated);
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return updated;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['projects', 'snapshots'], 'readwrite');
  tx.objectStore('projects').delete(id);
  const idx = tx.objectStore('snapshots').index('byProject');
  const snapKeys = await reqToPromise(idx.getAllKeys(id));
  for (const k of snapKeys) {
    tx.objectStore('snapshots').delete(k);
  }
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function createSnapshot(project: StudioProject, label?: string): Promise<ProjectSnapshot> {
  const db = await openDB();
  const snap: ProjectSnapshot = {
    id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    name: label || `Versión ${project.version} · ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`,
    createdAt: Date.now(),
    data: JSON.parse(JSON.stringify(project)),
  };
  const tx = db.transaction('snapshots', 'readwrite');
  tx.objectStore('snapshots').put(snap);
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return snap;
}

export async function listSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
  const db = await openDB();
  const tx = db.transaction('snapshots', 'readonly');
  const idx = tx.objectStore('snapshots').index('byProject');
  const rows = (await reqToPromise(idx.getAll(projectId))) as ProjectSnapshot[];
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, 25);
}

export async function saveRecoveryDraft(project: StudioProject): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key: 'recovery', project, savedAt: Date.now() });
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function loadRecoveryDraft(): Promise<{ project: StudioProject; savedAt: number } | null> {
  const db = await openDB();
  const tx = db.transaction('meta', 'readonly');
  const row = (await reqToPromise(tx.objectStore('meta').get('recovery'))) as
    | { key: string; project: StudioProject; savedAt: number }
    | undefined;
  return row ? { project: row.project, savedAt: row.savedAt } : null;
}

export async function clearRecoveryDraft(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').delete('recovery');
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function saveSettings(settings: StudioSettings): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key: 'settings', value: settings });
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function loadSettings(): Promise<StudioSettings> {
  try {
    const db = await openDB();
    const tx = db.transaction('meta', 'readonly');
    const row = (await reqToPromise(tx.objectStore('meta').get('settings'))) as
      | { key: string; value: StudioSettings }
      | undefined;
    return row ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveStoredSample(sample: StoredSample): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('samples', 'readwrite');
  tx.objectStore('samples').put(sample);
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function listStoredSamples(): Promise<StoredSample[]> {
  const db = await openDB();
  const tx = db.transaction('samples', 'readonly');
  const rows = (await reqToPromise(tx.objectStore('samples').getAll())) as StoredSample[];
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteStoredSample(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('samples', 'readwrite');
  tx.objectStore('samples').delete(id);
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function estimateStorageUsage(): Promise<{ usedBytes: number; quotaBytes: number }> {
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    return { usedBytes: est.usage || 0, quotaBytes: est.quota || 0 };
  }
  return { usedBytes: 0, quotaBytes: 0 };
}

export function serializeProjectBackup(project: StudioProject): string {
  return JSON.stringify(
    {
      format: 'nmm-project-v1',
      exportedAt: new Date().toISOString(),
      project,
    },
    null,
    2
  );
}

export function parseProjectBackup(jsonText: string): StudioProject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('El archivo no contiene un JSON válido.');
  }
  const obj = parsed as { format?: string; project?: StudioProject } & Partial<StudioProject>;
  const project = obj.project || (obj.tracks ? (obj as StudioProject) : null);
  if (!project || !Array.isArray(project.tracks) || typeof project.bpm !== 'number') {
    throw new Error('Estructura de proyecto inválida o incompatible.');
  }
  const now = Date.now();
  return {
    ...project,
    id: `proj-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: now,
  };
}

export interface RemoteSyncResult {
  status: 'pushed' | 'conflict' | 'error';
  message: string;
  remoteProject?: StudioProject;
}

/**
 * Optional user-configured remote sync against any HTTPS REST JSON endpoint.
 * Never deletes or overwrites a newer local version without explicit user confirmation.
 */
export async function syncProjectToRemote(
  project: StudioProject,
  endpointUrl: string,
  apiToken: string,
  forceOverwrite = false
): Promise<RemoteSyncResult> {
  const url = endpointUrl.trim().replace(/\/+$/, '');
  if (!url) {
    return { status: 'error', message: 'Configura una URL de sincronización válida en Configuración.' };
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiToken.trim()) headers.Authorization = `Bearer ${apiToken.trim()}`;

    const itemUrl = `${url}/${encodeURIComponent(project.id)}`;
    if (!forceOverwrite) {
      const checkRes = await fetch(itemUrl, { method: 'GET', headers });
      if (checkRes.ok) {
        const remoteData = (await checkRes.json()) as StudioProject;
        if (remoteData && typeof remoteData.updatedAt === 'number' && remoteData.updatedAt > project.updatedAt) {
          return {
            status: 'conflict',
            message: 'Existe una versión remota más reciente. Confirma antes de sobrescribir.',
            remoteProject: remoteData,
          };
        }
      }
    }

    const putRes = await fetch(itemUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(project),
    });
    if (!putRes.ok) {
      return { status: 'error', message: `El servidor remoto respondió con estado ${putRes.status}.` };
    }
    return { status: 'pushed', message: 'Proyecto sincronizado correctamente con el servidor remoto.' };
  } catch {
    return {
      status: 'error',
      message: 'No se pudo conectar al servidor remoto. Tus datos locales están intactos.',
    };
  }
}
