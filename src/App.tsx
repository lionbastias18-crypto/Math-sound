import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Download,
  FolderOpen,
  FunctionSquare,
  Home,
  Library,
  Menu,
  Music2,
  Piano,
  Play,
  Save,
  Settings,
  Sliders,
  Square,
  Waves,
  X,
} from 'lucide-react';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ToastHost, type ToastMessage } from './components/ToastHost';
import { audioEngine } from './engine/audioEngine';
import { BUILTIN_INSTRUMENTS, DEFAULT_SAMPLE_EDIT } from './engine/instruments';
import { createProjectFromPreset, createTrack, recomputeAllTrackNotes } from './engine/presets';
import { decodeSoundFontSample, parseSoundFont } from './engine/sf2Parser';
import {
  clearRecoveryDraft,
  createSnapshot,
  DEFAULT_SETTINGS,
  deleteProject,
  deleteStoredSample,
  listProjects,
  listStoredSamples,
  loadRecoveryDraft,
  loadSettings,
  saveProject,
  saveRecoveryDraft,
  saveSettings,
  saveStoredSample,
} from './engine/storage';
import { ExportScreen } from './screens/ExportScreen';
import { HomeScreen } from './screens/HomeScreen';
import { InstrumentsScreen } from './screens/InstrumentsScreen';
import { MathEditorScreen } from './screens/MathEditorScreen';
import { MixerScreen } from './screens/MixerScreen';
import { PianoRollScreen } from './screens/PianoRollScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SoundEditorScreen } from './screens/SoundEditorScreen';
import { StudioScreen } from './screens/StudioScreen';
import { VisualizerScreen } from './screens/VisualizerScreen';
import type {
  InstrumentDef,
  ProjectSnapshot,
  ScreenId,
  StoredSample,
  StudioProject,
  StudioSettings,
  Track,
} from './types/studio';

const NAV_ITEMS: Array<{ id: ScreenId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'projects', label: 'Mis proyectos', icon: FolderOpen },
  { id: 'math', label: 'Editor matemático', icon: FunctionSquare },
  { id: 'studio', label: 'Estudio musical', icon: Music2 },
  { id: 'pianoroll', label: 'Piano roll', icon: Piano },
  { id: 'mixer', label: 'Mezclador', icon: Sliders },
  { id: 'instruments', label: 'Instrumentos', icon: Library },
  { id: 'soundeditor', label: 'Editor de sonidos', icon: Waves },
  { id: 'visualizer', label: 'Visualizador', icon: Activity },
  { id: 'export', label: 'Exportación', icon: Download },
  { id: 'settings', label: 'Configuración', icon: Settings },
];

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [project, setProject] = useState<StudioProject>(() => createProjectFromPreset('electronica'));
  const [undoStack, setUndoStack] = useState<StudioProject[]>([]);
  const [redoStack, setRedoStack] = useState<StudioProject[]>([]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => project.tracks[0]?.id || '');
  const [savedProjects, setSavedProjects] = useState<StudioProject[]>([]);
  const [customInstruments, setCustomInstruments] = useState<InstrumentDef[]>([]);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [recoveryDraft, setRecoveryDraft] = useState<{ project: StudioProject; savedAt: number } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const workerRef = useRef<Worker | null>(null);
  const dirtyRef = useRef(false);
  const projectRef = useRef(project);
  projectRef.current = project;

  const allInstruments = useMemo(
    () => [...customInstruments, ...BUILTIN_INSTRUMENTS],
    [customInstruments]
  );

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Initialize IndexedDB state & stored samples/SoundFonts on boot
  useEffect(() => {
    (async () => {
      try {
        const [loadedSettings, projs, recovery, storedSamples] = await Promise.all([
          loadSettings(),
          listProjects(),
          loadRecoveryDraft(),
          listStoredSamples(),
        ]);
        setSettings(loadedSettings);
        audioEngine.setLatencyHint(loadedSettings.audioLatencyHint);
        setSavedProjects(projs);
        if (recovery && recovery.project?.tracks?.length) {
          setRecoveryDraft(recovery);
        }

        // Hydrate custom imported samples & SF2/SF3 presets
        const hydrated: InstrumentDef[] = [];
        for (const s of storedSamples) {
          if (s.sourceType === 'audio') {
            try {
              const buf = await audioEngine.decodeAudioBytes(s.data);
              audioEngine.registerSampleBuffer(s.id, buf);
              hydrated.push({
                id: `inst-${s.id}`,
                name: s.name.replace(/\.[^.]+$/, ''),
                category: 'Muestras',
                sourceType: 'sample',
                sampleId: s.id,
                sampleName: s.name,
                sampleEdit: { ...DEFAULT_SAMPLE_EDIT },
                sfBaseMidi: 60,
                description: `Audio importado (${(s.size / 1024).toFixed(0)} KB)`,
              });
            } catch {
              // Skip unreadable samples
            }
          } else if (s.sourceType === 'sf2' || s.sourceType === 'sf3') {
            try {
              const parsed = parseSoundFont(s.data);
              const ctx = audioEngine.ensureContext();
              for (let idx = 0; idx < Math.min(16, parsed.presets.length); idx++) {
                const preset = parsed.presets[idx];
                const sampleKey = `${s.id}-p${idx}`;
                try {
                  const buf = await decodeSoundFontSample(ctx, parsed.rawSmpl, preset);
                  audioEngine.registerSampleBuffer(sampleKey, buf);
                  hydrated.push({
                    id: `sf-${sampleKey}`,
                    name: `${preset.name} (${parsed.name})`,
                    category: 'SoundFont',
                    sourceType: 'sf2',
                    sampleId: sampleKey,
                    sampleName: s.name,
                    sampleEdit: { ...DEFAULT_SAMPLE_EDIT },
                    sfPresetIndex: idx,
                    sfBank: preset.bank,
                    sfProgram: preset.program,
                    sfBaseMidi: preset.baseMidi,
                    description: `${parsed.format.toUpperCase()} v${parsed.version} · Banco ${preset.bank} · Programa ${preset.program}`,
                  });
                } catch {
                  // Individual SF3 Vorbis preset failed to decode
                }
              }
            } catch {
              // Corrupted SF file
            }
          }
        }
        if (hydrated.length > 0) setCustomInstruments(hydrated);
      } catch {
        // IndexedDB unavailable (private mode, etc.)
      }
    })();
  }, []);

  // Setup optional Web Worker for math recomputation
  useEffect(() => {
    if (!settings.useWebWorker || typeof Worker === 'undefined') {
      workerRef.current?.terminate();
      workerRef.current = null;
      return;
    }
    try {
      const worker = new Worker(new URL('./workers/mathWorker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
    }
  }, [settings.useWebWorker]);

  // Wire audio engine playhead callback
  useEffect(() => {
    audioEngine.onPlayheadUpdate = (beat, playing) => {
      setPlayheadBeat(beat);
      setIsPlaying(playing);
    };
    return () => {
      audioEngine.pause();
    };
  }, []);

  // Keep live audio engine synced with project changes without stopping playback
  useEffect(() => {
    audioEngine.syncProject(project, allInstruments);
  }, [project, allInstruments]);

  // Auto-save recovery snapshot to IndexedDB
  useEffect(() => {
    if (!settings.autoSaveEnabled) return;
    const ms = Math.max(5, settings.autoSaveIntervalSec) * 1000;
    const id = window.setInterval(() => {
      if (dirtyRef.current) {
        saveRecoveryDraft(projectRef.current).catch(() => {});
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [settings.autoSaveEnabled, settings.autoSaveIntervalSec]);

  const commitProject = useCallback((next: StudioProject, pushHistory = true) => {
    if (pushHistory) {
      setUndoStack((prev) => [...prev.slice(-24), projectRef.current]);
      setRedoStack([]);
    }
    dirtyRef.current = true;
    setProject(next);
  }, []);

  const handleUpdateProject = useCallback((patch: Partial<StudioProject>) => {
    const merged = { ...projectRef.current, ...patch, updatedAt: Date.now() };
    const shouldRecompute =
      'durationBeats' in patch ||
      'keyRoot' in patch ||
      'scale' in patch ||
      'xMin' in patch ||
      'xMax' in patch ||
      'customVariables' in patch ||
      'customFunctions' in patch;
    commitProject(shouldRecompute ? recomputeAllTrackNotes(merged) : merged);
  }, [commitProject]);

  const handleUpdateTrack = useCallback((trackId: string, patch: Partial<Track>) => {
    const cur = projectRef.current;
    const updatedTracks = cur.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t));
    const merged = { ...cur, tracks: updatedTracks, updatedAt: Date.now() };
    const needsNotes =
      'formula' in patch ||
      'method' in patch ||
      'quantize' in patch ||
      'octave' in patch ||
      'octaveSpan' in patch ||
      'sensitivity' in patch ||
      'pitchOffset' in patch ||
      'freqScale' in patch ||
      'rhythmThreshold' in patch ||
      'gate' in patch;
    commitProject(needsNotes ? recomputeAllTrackNotes(merged) : merged);
  }, [commitProject]);

  const handleAddTrack = () => {
    const idx = project.tracks.length;
    const newTrack = createTrack({
      index: idx,
      name: `Pista extra ${idx + 1}`,
      formula: 'sin(π * x / 3) * cos(x)',
      method: 'melodico',
      instrumentId: 'synth-analog',
    });
    const next = recomputeAllTrackNotes({
      ...project,
      tracks: [...project.tracks, newTrack],
    });
    commitProject(next);
    setSelectedTrackId(newTrack.id);
    pushToast(`Pista ${newTrack.label} añadida.`, 'success');
  };

  const handleDuplicateTrack = (trackId: string) => {
    const src = project.tracks.find((t) => t.id === trackId);
    if (!src) return;
    const idx = project.tracks.length;
    const clone = createTrack({
      ...JSON.parse(JSON.stringify(src)),
      id: `track-${Date.now().toString(36)}`,
      label: `Y${idx + 1}`,
      name: `${src.name} (copia)`,
      index: idx,
    });
    commitProject(recomputeAllTrackNotes({ ...project, tracks: [...project.tracks, clone] }));
    pushToast(`Pista duplicada como ${clone.label}.`, 'info');
  };

  const handleDeleteTrack = (trackId: string) => {
    if (project.tracks.length <= 1) return;
    const remaining = project.tracks.filter((t) => t.id !== trackId);
    commitProject({ ...project, tracks: remaining });
    if (selectedTrackId === trackId) setSelectedTrackId(remaining[0].id);
  };

  const handleApplyPreset = (presetId: string) => {
    const next = createProjectFromPreset(presetId);
    commitProject(next);
    setSelectedTrackId(next.tracks[0]?.id || '');
    pushToast(`Estilo «${next.name.replace('Composición ', '')}» cargado.`, 'success');
  };

  const handlePlayToggle = () => {
    if (isPlaying) {
      audioEngine.pause();
    } else {
      audioEngine.start(project, allInstruments, loopEnabled, playheadBeat);
    }
  };

  const handleStop = () => {
    audioEngine.stop();
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, project]);
    setProject(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, project]);
    setProject(next);
  };

  const handleSaveProject = async (customName?: string) => {
    try {
      const target: StudioProject = customName
        ? {
            ...project,
            id: `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            name: customName,
            createdAt: Date.now(),
          }
        : project;
      const saved = await saveProject(target);
      await createSnapshot(saved);
      await clearRecoveryDraft();
      dirtyRef.current = false;
      setProject(saved);
      setRecoveryDraft(null);
      setSavedProjects(await listProjects());
      pushToast(`Proyecto «${saved.name}» guardado en IndexedDB.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'No se pudo guardar el proyecto.', 'error');
    }
  };

  const handleOpenProject = (p: StudioProject) => {
    const ready = recomputeAllTrackNotes(p);
    setProject(ready);
    setSelectedTrackId(ready.tracks[0]?.id || '');
    setUndoStack([]);
    setRedoStack([]);
    dirtyRef.current = false;
    pushToast(`Proyecto «${ready.name}» abierto.`, 'info');
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProject(id);
    setSavedProjects(await listProjects());
    pushToast('Proyecto eliminado de IndexedDB.', 'info');
  };

  const handleRestoreSnapshot = (snap: ProjectSnapshot) => {
    handleOpenProject(snap.data);
    pushToast(`Versión restaurada: ${snap.name}`, 'success');
  };

  const handleUpdateSettings = async (patch: Partial<StudioSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.audioLatencyHint) audioEngine.setLatencyHint(patch.audioLatencyHint);
    await saveSettings(next).catch(() => {});
  };

  const handleImportAudioFile = async (file: File) => {
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      pushToast('El archivo supera el límite seguro de 25 MB.', 'error');
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const buffer = await audioEngine.decodeAudioBytes(bytes);
      const id = `smp-${Date.now().toString(36)}`;
      audioEngine.registerSampleBuffer(id, buffer);

      const stored: StoredSample = {
        id,
        name: file.name,
        mimeType: file.type || 'audio/wav',
        size: file.size,
        createdAt: Date.now(),
        sourceType: 'audio',
        data: bytes,
      };
      await saveStoredSample(stored).catch(() => {});

      const inst: InstrumentDef = {
        id: `inst-${id}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        category: 'Muestras',
        sourceType: 'sample',
        sampleId: id,
        sampleName: file.name,
        sampleEdit: { ...DEFAULT_SAMPLE_EDIT },
        sfBaseMidi: 60,
        description: `Audio importado · ${buffer.duration.toFixed(2)}s · ${buffer.sampleRate} Hz`,
      };
      setCustomInstruments((prev) => [inst, ...prev]);
      if (selectedTrackId) handleUpdateTrack(selectedTrackId, { instrumentId: inst.id });
      pushToast(`Sonido «${inst.name}» importado y asignado.`, 'success');
    } catch {
      pushToast('No se pudo decodificar el archivo de audio. Comprueba el formato (WAV/MP3/OGG/FLAC).', 'error');
    }
  };

  const handleImportSoundFontFile = async (file: File) => {
    const maxBytes = 64 * 1024 * 1024;
    if (file.size > maxBytes) {
      pushToast('El SoundFont supera el límite de 64 MB para memoria móvil.', 'error');
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const parsed = parseSoundFont(bytes);
      const ctx = audioEngine.ensureContext();
      const id = `sf-${Date.now().toString(36)}`;

      const created: InstrumentDef[] = [];
      for (let idx = 0; idx < Math.min(20, parsed.presets.length); idx++) {
        const preset = parsed.presets[idx];
        const sampleKey = `${id}-p${idx}`;
        try {
          const buf = await decodeSoundFontSample(ctx, parsed.rawSmpl, preset);
          audioEngine.registerSampleBuffer(sampleKey, buf);
          created.push({
            id: `sf-${sampleKey}`,
            name: `${preset.name} (${parsed.name})`,
            category: 'SoundFont',
            sourceType: 'sf2',
            sampleId: sampleKey,
            sampleName: file.name,
            sampleEdit: { ...DEFAULT_SAMPLE_EDIT },
            sfPresetIndex: idx,
            sfBank: preset.bank,
            sfProgram: preset.program,
            sfBaseMidi: preset.baseMidi,
            description: `${parsed.format.toUpperCase()} v${parsed.version} · Banco ${preset.bank} · Programa ${preset.program}`,
          });
        } catch {
          // Skip individual preset if browser cannot decode SF3 Ogg chunk
        }
      }

      if (created.length === 0) {
        pushToast('Se leyó el archivo SoundFont pero ningún preset pudo decodificarse en este navegador.', 'error');
        return;
      }

      const stored: StoredSample = {
        id,
        name: file.name,
        mimeType: 'application/octet-stream',
        size: file.size,
        createdAt: Date.now(),
        sourceType: parsed.format,
        data: bytes,
      };
      await saveStoredSample(stored).catch(() => {});

      setCustomInstruments((prev) => [...created, ...prev]);
      if (selectedTrackId) handleUpdateTrack(selectedTrackId, { instrumentId: created[0].id });
      pushToast(`SoundFont «${parsed.name}» (${created.length} instrumentos) cargado.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Error al cargar SoundFont SF2/SF3.', 'error');
    }
  };

  const handleDeleteCustomInstrument = async (instId: string) => {
    const inst = customInstruments.find((i) => i.id === instId);
    if (!inst) return;
    if (inst.sampleId) {
      audioEngine.removeSampleBuffer(inst.sampleId);
      if (inst.sourceType === 'sample') {
        await deleteStoredSample(inst.sampleId).catch(() => {});
      }
    }
    setCustomInstruments((prev) => prev.filter((i) => i.id !== instId));
    pushToast(`Instrumento «${inst.name}» eliminado.`, 'info');
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.code === 'Space' && !editing) {
        e.preventDefault();
        handlePlayToggle();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editing) {
        e.preventDefault();
        if (e.shiftKey) handleRedo(); else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const navigate = (next: ScreenId) => {
    setScreen(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#090B10] text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-56 lg:w-60 shrink-0 flex-col border-r border-[#232938] bg-[#0D1017]">
        <div className="flex h-14 items-center px-5 border-b border-[#232938]">
          <button
            onClick={() => navigate('home')}
            className="text-sm font-bold tracking-tight text-slate-50 font-display truncate"
          >
            NúmMúsica
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-2.5 rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#171B26] text-amber-400'
                    : 'text-slate-400 hover:bg-[#131722] hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#232938] p-3 text-[11px] text-slate-500 font-mono tabular-nums">
          <div className="truncate text-slate-300 font-sans font-medium">{project.name}</div>
          <div className="mt-0.5">{project.bpm} BPM · {project.tracks.length} pistas</div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-[#0D1017] border-r border-[#232938] flex flex-col">
            <div className="flex h-14 items-center justify-between px-4 border-b border-[#232938]">
              <span className="text-sm font-bold text-slate-50 font-display">NúmMúsica</span>
              <button onClick={() => setMobileMenuOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 rounded px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-[#171B26] text-amber-400' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top transport header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#232938] bg-[#090B10]/95 px-4 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded border border-[#232938] p-1.5 text-slate-300"
              aria-label="Abrir menú"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-slate-100 truncate">
              {NAV_ITEMS.find((n) => n.id === screen)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              onClick={handlePlayToggle}
              className="flex items-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#090B10] hover:bg-amber-400 whitespace-nowrap"
            >
              {isPlaying ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{isPlaying ? 'Pausa' : 'Play'}</span>
            </button>
            <button
              onClick={() => handleSaveProject()}
              className="hidden sm:flex items-center gap-1.5 rounded border border-[#2B3447] bg-[#171B26] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2433] whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Guardar</span>
            </button>
          </div>
        </header>

        {/* Active screen */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-6">
          {screen === 'home' && (
            <HomeScreen
              project={project}
              savedProjects={savedProjects}
              isPlaying={isPlaying}
              playheadBeat={playheadBeat}
              onPlayToggle={handlePlayToggle}
              onStop={handleStop}
              onNavigate={navigate}
              onApplyPreset={handleApplyPreset}
              onOpenProject={handleOpenProject}
              onSetEditorMode={(mode) => handleUpdateSettings({ editorMode: mode })}
            />
          )}

          {screen === 'projects' && (
            <ProjectsScreen
              project={project}
              savedProjects={savedProjects}
              settings={settings}
              recoveryDraft={recoveryDraft}
              onSaveProject={handleSaveProject}
              onCreateNew={(name) => {
                const next = createProjectFromPreset(project.stylePreset, name);
                commitProject(next);
                setSelectedTrackId(next.tracks[0]?.id || '');
                pushToast(`Proyecto «${name}» creado.`, 'success');
              }}
              onOpenProject={handleOpenProject}
              onDeleteProject={handleDeleteProject}
              onRestoreSnapshot={handleRestoreSnapshot}
              onRecoverDraft={() => {
                if (recoveryDraft) {
                  handleOpenProject(recoveryDraft.project);
                  setRecoveryDraft(null);
                  clearRecoveryDraft().catch(() => {});
                }
              }}
              onDismissRecovery={() => {
                setRecoveryDraft(null);
                clearRecoveryDraft().catch(() => {});
              }}
              onToast={pushToast}
            />
          )}

          {screen === 'math' && (
            <MathEditorScreen
              project={project}
              selectedTrackId={selectedTrackId}
              playheadBeat={playheadBeat}
              onSelectTrack={setSelectedTrackId}
              onUpdateTrack={handleUpdateTrack}
              onUpdateProject={handleUpdateProject}
            />
          )}

          {screen === 'studio' && (
            <StudioScreen
              project={project}
              instruments={allInstruments}
              editorMode={settings.editorMode}
              isPlaying={isPlaying}
              playheadBeat={playheadBeat}
              loopEnabled={loopEnabled}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onToggleEditorMode={(mode) => handleUpdateSettings({ editorMode: mode })}
              onPlayToggle={handlePlayToggle}
              onStop={handleStop}
              onToggleLoop={() => setLoopEnabled((v) => !v)}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSave={() => handleSaveProject()}
              onUpdateProject={handleUpdateProject}
              onUpdateTrack={handleUpdateTrack}
              onAddTrack={handleAddTrack}
              onDuplicateTrack={handleDuplicateTrack}
              onDeleteTrack={handleDeleteTrack}
              onApplyPreset={handleApplyPreset}
              onOpenTrackIn={(trackId, target) => {
                setSelectedTrackId(trackId);
                navigate(target);
              }}
            />
          )}

          {screen === 'pianoroll' && (
            <PianoRollScreen
              project={project}
              instruments={allInstruments}
              selectedTrackId={selectedTrackId}
              playheadBeat={playheadBeat}
              isPlaying={isPlaying}
              onSelectTrack={setSelectedTrackId}
              onUpdateTrack={handleUpdateTrack}
              onPlayToggle={handlePlayToggle}
              onToast={pushToast}
            />
          )}

          {screen === 'mixer' && (
            <MixerScreen
              project={project}
              isPlaying={isPlaying}
              onPlayToggle={handlePlayToggle}
              onUpdateProject={handleUpdateProject}
              onUpdateTrack={handleUpdateTrack}
            />
          )}

          {screen === 'instruments' && (
            <InstrumentsScreen
              project={project}
              instruments={allInstruments}
              customInstruments={customInstruments}
              selectedTrackId={selectedTrackId}
              onSelectTrack={setSelectedTrackId}
              onUpdateTrack={handleUpdateTrack}
              onImportAudioFile={handleImportAudioFile}
              onImportSoundFontFile={handleImportSoundFontFile}
              onDeleteCustomInstrument={handleDeleteCustomInstrument}
            />
          )}

          {screen === 'soundeditor' && (
            <SoundEditorScreen
              project={project}
              instruments={allInstruments}
              selectedTrackId={selectedTrackId}
              onSelectTrack={setSelectedTrackId}
              onUpdateTrack={handleUpdateTrack}
            />
          )}

          {screen === 'visualizer' && (
            <VisualizerScreen
              project={project}
              isPlaying={isPlaying}
              lowRamMode={settings.lowRamMode}
              onPlayToggle={handlePlayToggle}
              onUpdateProject={handleUpdateProject}
            />
          )}

          {screen === 'export' && (
            <ExportScreen
              project={project}
              instruments={allInstruments}
              onToast={pushToast}
            />
          )}

          {screen === 'settings' && (
            <SettingsScreen
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      <OfflineBanner />
      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
