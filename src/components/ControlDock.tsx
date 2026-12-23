import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Tag,
} from 'lucide-react';
import { formatSimulationDate } from '../orrery/kepler';
import { STAR_SYSTEMS } from '../orrery/catalog';
import type { OrreryViewOptions, StarSystemSpec, SystemId } from '../orrery/types';

interface ControlDockProps {
  system: StarSystemSpec;
  focusedBodyId: string | null;
  playing: boolean;
  timeScaleDaysPerSec: number;
  simDays: number;
  viewOptions: OrreryViewOptions;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChangeSystem: (id: SystemId) => void;
  onSelectBody: (id: string | null) => void;
  onTogglePlay: () => void;
  onChangeTimeScale: (daysPerSec: number) => void;
  onToggleOption: (key: keyof OrreryViewOptions) => void;
  onResetOverview: () => void;
}

const SPEED_PRESETS = [
  { label: '0.5d', value: 0.5 },
  { label: '2d', value: 2 },
  { label: '15d', value: 15 },
  { label: '60d', value: 60 },
];

export function ControlDock({
  system,
  focusedBodyId,
  playing,
  timeScaleDaysPerSec,
  simDays,
  viewOptions,
  collapsed,
  onToggleCollapse,
  onChangeSystem,
  onSelectBody,
  onTogglePlay,
  onChangeTimeScale,
  onToggleOption,
  onResetOverview,
}: ControlDockProps) {
  // Exponential mapping between slider 0..100 and 0.1..180 Earth days/sec
  const sliderValue = Math.round(
    (Math.log10(Math.max(0.1, Math.min(180, Math.abs(timeScaleDaysPerSec))) / 0.1) /
      Math.log10(180 / 0.1)) *
      100,
  );
  const handleSlider = (raw: number) => {
    const val = 0.1 * Math.pow(180 / 0.1, raw / 100);
    onChangeTimeScale(Number(val.toFixed(2)));
  };

  return (
    <div
      className="pointer-events-none fixed bottom-3 left-1/2 z-20 flex w-[min(1060px,calc(100vw-24px))] flex-col items-center transition-transform duration-300 ease-out orrery-transition"
      style={{
        transform: collapsed
          ? 'translate3d(-50%, calc(100% - 34px), 0)'
          : 'translate3d(-50%, 0, 0)',
      }}
    >
      {/* Attached Collapse / Expand Tab */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show controls dock' : 'Hide controls dock'}
        className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-t-md border border-b-0 border-slate-700/80 bg-[#0a0e16]/94 px-3.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:text-amber-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        {collapsed ? 'Show Controls' : 'Hide Controls'}
      </button>

      {/* Main Dock Surface — solid rgba over WebGL (no backdrop-filter) */}
      <div className="pointer-events-auto w-full rounded-lg border border-slate-700/80 bg-[#0a0e16]/94 px-3.5 py-2.5 shadow-2xl">
        {/* Primary Row: System Switcher | Time Controls | View Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
          {/* System Selector */}
          <div
            role="tablist"
            aria-label="Star system selector"
            className="flex shrink-0 items-center gap-0.5 rounded-md border border-slate-800 bg-[#06090f] p-0.5"
          >
            {STAR_SYSTEMS.map((sys) => {
              const active = sys.id === system.id;
              return (
                <button
                  key={sys.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => onChangeSystem(sys.id)}
                  className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-amber-400/18 text-amber-200'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {sys.name}
                </button>
              );
            })}
          </div>

          {/* Playback & Time Scale */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={playing ? 'Pause simulation' : 'Play simulation'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-slate-700/80 bg-slate-900 text-amber-300 transition-colors hover:border-amber-400/70 hover:bg-slate-800 focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <div className="flex items-center gap-2">
              <label htmlFor="time-scale-slider" className="sr-only">
                Time scale in Earth days per second
              </label>
              <input
                id="time-scale-slider"
                type="range"
                min={0}
                max={100}
                value={sliderValue}
                onChange={(e) => handleSlider(Number(e.target.value))}
                className="orrery-slider w-20 sm:w-24"
              />
              <span className="w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-200">
                {timeScaleDaysPerSec < 1
                  ? `${timeScaleDaysPerSec.toFixed(1)} d/s`
                  : `${Math.round(timeScaleDaysPerSec)} d/s`}
              </span>
            </div>

            <div className="hidden items-center gap-0.5 sm:flex">
              {SPEED_PRESETS.map((preset) => {
                const active = Math.abs(timeScaleDaysPerSec - preset.value) < 0.05;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeTimeScale(preset.value)}
                    className={`whitespace-nowrap shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                      active
                        ? 'bg-slate-700/80 text-amber-200'
                        : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <span
              className="hidden border-l border-slate-800 pl-2 font-mono text-[11px] tabular-nums text-slate-400 md:inline-block"
              aria-label="Simulation epoch date"
            >
              {formatSimulationDate(simDays)}
            </span>
          </div>

          {/* Layer Toggles & Overview Reset */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleOption('showOrbits')}
              aria-pressed={viewOptions.showOrbits}
              aria-label="Toggle orbit paths"
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                viewOptions.showOrbits
                  ? 'border-amber-400/45 bg-amber-400/12 text-amber-200'
                  : 'border-slate-800 bg-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Orbit className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Orbits</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleOption('showFrame')}
              aria-pressed={viewOptions.showFrame}
              aria-label="Toggle observatory frame and habitable zone"
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                viewOptions.showFrame
                  ? 'border-amber-400/45 bg-amber-400/12 text-amber-200'
                  : 'border-slate-800 bg-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Frame</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleOption('showLabels')}
              aria-pressed={viewOptions.showLabels}
              aria-label="Toggle body labels"
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                viewOptions.showLabels
                  ? 'border-amber-400/45 bg-amber-400/12 text-amber-200'
                  : 'border-slate-800 bg-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Labels</span>
            </button>
            <button
              type="button"
              onClick={onResetOverview}
              aria-label="Reset camera to system overview"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-slate-800 text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Secondary Row: Horizontal Planet / Star Focus Strip */}
        <div
          className="mt-2 flex items-center gap-1 overflow-x-auto border-t border-slate-800/80 pt-2 orrery-scroll"
          aria-label="Celestial body focus selector"
        >
          <button
            type="button"
            onClick={() => onSelectBody(null)}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              focusedBodyId === null
                ? 'bg-slate-800 text-amber-200'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
            }`}
          >
            <Eye className="h-3 w-3" />
            Overview
          </button>

          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-slate-800" aria-hidden="true" />

          {system.bodies.map((body) => {
            const active = focusedBodyId === body.id;
            return (
              <button
                key={body.id}
                type="button"
                onClick={() => onSelectBody(body.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-amber-400/18 text-amber-100'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: body.color }}
                  aria-hidden="true"
                />
                {body.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
