import { useCallback, useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { OrreryViewport } from './components/OrreryViewport';
import { TelemetryCard } from './components/TelemetryCard';
import { getSystemById } from './orrery/catalog';
import type { LiveOrbitalTelemetry, OrreryViewOptions, SystemId } from './orrery/types';

export default function App() {
  const [systemId, setSystemId] = useState<SystemId>('sol');
  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [timeScaleDaysPerSec, setTimeScaleDaysPerSec] = useState<number>(15);
  const [simDays, setSimDays] = useState(0);
  const [telemetry, setTelemetry] = useState<LiveOrbitalTelemetry | null>(null);
  const [telemetryOpen, setTelemetryOpen] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [viewOptions, setViewOptions] = useState<OrreryViewOptions>({
    showOrbits: true,
    showFrame: true,
    showLabels: true,
  });

  const system = useMemo(() => getSystemById(systemId), [systemId]);
  const focusedBody = useMemo(
    () => (focusedBodyId ? system.bodies.find((b) => b.id === focusedBodyId) ?? null : null),
    [system, focusedBodyId],
  );

  // Expose live state on document.body for inspection & automated verification
  useEffect(() => {
    document.body.dataset.system = systemId;
    document.body.dataset.focused = focusedBodyId ?? 'overview';
    document.body.dataset.playing = playing ? 'true' : 'false';
    document.body.dataset.simDays = simDays.toFixed(1);
  }, [systemId, focusedBodyId, playing, simDays]);

  const handleSelectBody = useCallback((bodyId: string | null) => {
    setFocusedBodyId(bodyId);
    if (bodyId) {
      setTelemetryOpen(true);
    }
  }, []);

  const handleChangeSystem = useCallback((nextId: SystemId) => {
    setSystemId(nextId);
    setFocusedBodyId(null);
    setTelemetry(null);
    setSimDays(0);
    // Use comfortable default speed for fast-orbiting compact exoplanet systems
    setTimeScaleDaysPerSec(nextId === 'sol' ? 15 : nextId === 'trappist-1' ? 0.5 : 2);
  }, []);

  const handleToggleOption = useCallback((key: keyof OrreryViewOptions) => {
    setViewOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleResetOverview = useCallback(() => {
    setFocusedBodyId(null);
    setTelemetry(null);
    setResetSignal((n) => n + 1);
  }, []);

  const handleTelemetryTick = useCallback(
    (nextDays: number, nextTelemetry: LiveOrbitalTelemetry | null) => {
      setSimDays(nextDays);
      setTelemetry(nextTelemetry);
    },
    [],
  );

  // Keyboard shortcuts: Space (Play/Pause), H (Hide/Show Dock), R (Reset Overview), Escape (Clear Focus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === 'r' || e.key === 'R') {
        handleResetOverview();
      } else if (e.key === 'Escape') {
        handleResetOverview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetOverview]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#05070c]">
      {/* Full-bleed 3D WebGL viewport */}
      <OrreryViewport
        systemId={systemId}
        focusedBodyId={focusedBodyId}
        playing={playing}
        timeScaleDaysPerSec={timeScaleDaysPerSec}
        viewOptions={viewOptions}
        resetSignal={resetSignal}
        onSelectBody={handleSelectBody}
        onTelemetryTick={handleTelemetryTick}
      />

      {/* Minimal Top-Left Brand Header (unboxed metadata separators, zero pills) */}
      <header className="pointer-events-none fixed left-4 right-4 top-4 z-20 flex items-start justify-between gap-4">
        <div className="pointer-events-auto min-w-0">
          <h1 className="font-display text-lg font-semibold tracking-tight text-slate-50 sm:text-xl">
            Helios Orrery
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
            <span className="text-amber-300/90">{system.name}</span>
            <span aria-hidden="true">·</span>
            <span>{system.spectralType}</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline">{system.constellation}</span>
            <span aria-hidden="true" className="hidden md:inline">
              ·
            </span>
            <span className="hidden font-mono tabular-nums md:inline">{system.distanceLabel}</span>
          </div>
        </div>

        {/* Top-right compact telemetry card reopen button when a body is focused but card is hidden */}
        {focusedBody && !telemetryOpen && (
          <button
            type="button"
            onClick={() => setTelemetryOpen(true)}
            className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-700/80 bg-[#0a0e16]/92 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-200"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Telemetry
          </button>
        )}
      </header>

      {/* Orbital Telemetry Card (rendered only when a planet or star is actively focused) */}
      {focusedBody && telemetryOpen && (
        <div className="pointer-events-none fixed right-4 top-16 z-20">
          <TelemetryCard
            body={focusedBody}
            telemetry={telemetry}
            habitableZone={system.habitableZone}
            onClose={() => setTelemetryOpen(false)}
            onOverview={handleResetOverview}
          />
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        system={system}
        focusedBodyId={focusedBodyId}
        playing={playing}
        timeScaleDaysPerSec={timeScaleDaysPerSec}
        simDays={simDays}
        viewOptions={viewOptions}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onChangeSystem={handleChangeSystem}
        onSelectBody={handleSelectBody}
        onTogglePlay={() => setPlaying((p) => !p)}
        onChangeTimeScale={setTimeScaleDaysPerSec}
        onToggleOption={handleToggleOption}
        onResetOverview={handleResetOverview}
      />
    </main>
  );
}
