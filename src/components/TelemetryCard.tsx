import { Compass, X } from 'lucide-react';
import { formatPeriod } from '../orrery/kepler';
import type { CelestialBodySpec, HabitableZoneSpec, LiveOrbitalTelemetry } from '../orrery/types';

interface TelemetryCardProps {
  body: CelestialBodySpec;
  telemetry: LiveOrbitalTelemetry | null;
  habitableZone: HabitableZoneSpec;
  onClose: () => void;
  onOverview: () => void;
}

function OrbitMiniDiagram({
  body,
  telemetry,
  habitableZone,
}: {
  body: CelestialBodySpec;
  telemetry: LiveOrbitalTelemetry | null;
  habitableZone: HabitableZoneSpec;
}) {
  const orbit = body.orbit;
  if (!orbit || !telemetry) return null;

  const size = 128;
  const cx = size / 2;
  const cy = size / 2;
  const e = orbit.eccentricity;
  const maxR = 46;
  const a = maxR / (1 + e * 0.45);
  const b = a * Math.sqrt(1 - e * e);
  const focalOffset = a * e; // Shift ellipse center left so star sits at right focus (+x)

  const E = (telemetry.eccentricAnomalyDeg * Math.PI) / 180;
  // Center of ellipse is at (cx - focalOffset, cy)
  const px = cx - focalOffset + a * Math.cos(E);
  const py = cy - b * Math.sin(E);

  const periX = cx - focalOffset + a;
  const apoX = cx - focalOffset - a;

  // Approximate HZ arc indication relative to current orbit's semi-major axis
  const hzInside =
    orbit.semiMajorAxisAU >= habitableZone.innerAU &&
    orbit.semiMajorAxisAU <= habitableZone.outerAU;

  return (
    <div className="flex items-center justify-between gap-4 border-y border-slate-800/80 py-3">
      <svg
        width={size}
        height={84}
        viewBox={`0 22 ${size} 84`}
        className="shrink-0 overflow-visible"
        aria-label={`Live elliptical orbit position for ${body.name}`}
      >
        {/* Crosshair axis */}
        <line
          x1={8}
          y1={cy}
          x2={size - 8}
          y2={cy}
          stroke="rgba(148,163,184,0.18)"
          strokeDasharray="2 3"
        />
        {/* Eccentric orbit ellipse */}
        <ellipse
          cx={cx - focalOffset}
          cy={cy}
          rx={a}
          ry={b}
          fill="none"
          stroke={hzInside ? 'rgba(69, 214, 174, 0.55)' : 'rgba(203, 213, 225, 0.35)'}
          strokeWidth={1.25}
        />
        {/* Radius vector from star focus to planet */}
        <line
          x1={cx}
          y1={cy}
          x2={px}
          y2={py}
          stroke={body.color}
          strokeOpacity={0.6}
          strokeWidth={1}
        />
        {/* Periapsis & apoapsis ticks */}
        <circle cx={periX} cy={cy} r={2} fill="#e2b562" />
        <circle cx={apoX} cy={cy} r={1.8} fill="#64748b" />
        {/* Host star at focus */}
        <circle cx={cx} cy={cy} r={4.2} fill="#f5c26b" />
        {/* Live planet position */}
        <circle cx={px} cy={py} r={4.5} fill={body.color} stroke="#0a0e16" strokeWidth={1.5} />
      </svg>

      <div className="min-w-0 flex-1 space-y-1.5 text-right font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between text-slate-400">
          <span>Periapsis</span>
          <span className="text-slate-200">
            {telemetry.perihelionAU < 0.1
              ? `${telemetry.perihelionAU.toFixed(4)} AU`
              : `${telemetry.perihelionAU.toFixed(3)} AU`}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Apoapsis</span>
          <span className="text-slate-200">
            {telemetry.aphelionAU < 0.1
              ? `${telemetry.aphelionAU.toFixed(4)} AU`
              : `${telemetry.aphelionAU.toFixed(3)} AU`}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>True anomaly</span>
          <span className="text-amber-300">{telemetry.trueAnomalyDeg.toFixed(1)}°</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Insolation</span>
          <span className="text-slate-200">{telemetry.solarFluxRelative.toFixed(2)} S⊕</span>
        </div>
      </div>
    </div>
  );
}

export function TelemetryCard({
  body,
  telemetry,
  habitableZone,
  onClose,
  onOverview,
}: TelemetryCardProps) {
  const tempC = Math.round(body.tempK - 273.15);

  return (
    <aside
      aria-label={`Orbital telemetry for ${body.name}`}
      className="pointer-events-auto flex max-h-[calc(100vh-180px)] w-[308px] max-w-[calc(100vw-24px)] flex-col overflow-y-auto rounded-lg border border-slate-700/70 bg-[#0a0e16]/92 p-4 text-slate-100 shadow-2xl orrery-scroll"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: body.color }}
              aria-hidden="true"
            />
            <span className="truncate">{body.designation}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{body.classification}</span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-50">
            {body.name}
          </h2>
          {body.inHabitableZone && (
            <p className="mt-0.5 text-[11px] font-medium text-emerald-300">
              Within conservative habitable zone
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close telemetry card"
          className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live primary orbital metrics */}
      {body.orbit && telemetry ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3">
            <div>
              <p className="text-[11px] text-slate-400">Orbital radius</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-50">
                {telemetry.distanceAU < 0.1
                  ? telemetry.distanceAU.toFixed(4)
                  : telemetry.distanceAU.toFixed(3)}
                <span className="ml-1 text-[11px] font-normal text-slate-400">AU</span>
              </p>
              <p className="font-mono text-[10px] tabular-nums text-slate-500">
                {telemetry.distanceMillionKm.toFixed(1)} M km
              </p>
            </div>

            <div>
              <p className="text-[11px] text-slate-400">Orbital speed</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-300">
                {telemetry.velocityKmS.toFixed(2)}
                <span className="ml-1 text-[11px] font-normal text-slate-400">km/s</span>
              </p>
              <p className="font-mono text-[10px] tabular-nums text-slate-500">
                {(telemetry.orbitProgress * 100).toFixed(1)}% phase
              </p>
            </div>
          </div>

          <div className="mt-3">
            <OrbitMiniDiagram body={body} telemetry={telemetry} habitableZone={habitableZone} />
          </div>

          {/* Orbital Elements */}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Period</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {formatPeriod(body.orbit.periodDays)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Eccentricity</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {body.orbit.eccentricity.toFixed(4)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Inclination</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {body.orbit.inclinationDeg.toFixed(2)}°
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Axial tilt</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {body.axialTiltDeg.toFixed(2)}°
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <div className="mt-3 border-t border-slate-800/80 pt-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-slate-400">Photosphere temperature</span>
            <span className="font-mono text-lg font-semibold tabular-nums text-amber-300">
              {body.tempK.toLocaleString()}
              <span className="ml-1 text-[11px] font-normal text-slate-400">K</span>
            </span>
          </div>
        </div>
      )}

      {/* Physical Properties */}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-800/80 pt-3 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Radius</dt>
          <dd className="font-mono tabular-nums text-slate-200">{body.radiusRelativeLabel}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Mass</dt>
          <dd className="font-mono tabular-nums text-slate-200">{body.massLabel}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Gravity</dt>
          <dd className="font-mono tabular-nums text-slate-200">{body.gravityLabel}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Day</dt>
          <dd className="whitespace-nowrap font-mono tabular-nums text-slate-200">
            {Math.abs(body.rotationPeriodHours) >= 48
              ? `${(Math.abs(body.rotationPeriodHours) / 24).toFixed(1)} d`
              : `${Math.abs(body.rotationPeriodHours).toFixed(1)} h`}
            {body.rotationPeriodHours < 0 ? ' (R)' : ''}
          </dd>
        </div>
        <div className="col-span-2 flex justify-between gap-2 border-t border-slate-800/50 pt-1.5">
          <dt className="text-slate-400">Equilibrium temp</dt>
          <dd className="whitespace-nowrap font-mono tabular-nums text-slate-200">
            {body.tempK} K <span className="text-slate-500">({tempC >= 0 ? `+${tempC}` : tempC}°C)</span>
          </dd>
        </div>
      </dl>

      <p className="mt-3 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
        {body.summary}
      </p>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        {body.atmosphereSummary}
      </p>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
        <span className="truncate text-[11px] text-slate-500">{body.discoveryNote}</span>
        <button
          type="button"
          onClick={onOverview}
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400"
        >
          <Compass className="h-3.5 w-3.5" />
          Overview
        </button>
      </div>
    </aside>
  );
}
