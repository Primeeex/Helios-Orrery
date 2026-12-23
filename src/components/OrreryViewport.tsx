import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getSystemById } from '../orrery/catalog';
import { buildLiveTelemetry, computeOrbitState, DEG_TO_RAD, type OrbitState } from '../orrery/kepler';
import { buildStarfield, buildStarSystemScene, type BuiltSystemScene } from '../orrery/models';
import type {
  LiveOrbitalTelemetry,
  OrreryViewOptions,
  SystemId,
} from '../orrery/types';

export interface OrreryViewportProps {
  systemId: SystemId;
  focusedBodyId: string | null;
  playing: boolean;
  timeScaleDaysPerSec: number;
  viewOptions: OrreryViewOptions;
  resetSignal: number;
  onSelectBody: (bodyId: string | null) => void;
  onTelemetryTick: (simDays: number, telemetry: LiveOrbitalTelemetry | null) => void;
}

// Pre-allocated scratch math helpers outside the render loop (zero GC in rAF)
const _orbitScratch: OrbitState = {
  meanAnomalyRad: 0,
  eccentricAnomalyRad: 0,
  trueAnomalyRad: 0,
  radiusAU: 0,
  radiusScene: 0,
  positionScene: { x: 0, y: 0, z: 0 },
  positionAU: { x: 0, y: 0, z: 0 },
  velocityKmS: 0,
  orbitProgress: 0,
};
const _targetWorld = new THREE.Vector3();
const _prevTargetWorld = new THREE.Vector3();
const _deltaTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _toCamDir = new THREE.Vector3();
const _sunToBodyDir = new THREE.Vector3();
const _sideAxis = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function OrreryViewport({
  systemId,
  focusedBodyId,
  playing,
  timeScaleDaysPerSec,
  viewOptions,
  resetSignal,
  onSelectBody,
  onTelemetryTick,
}: OrreryViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Store live React props in refs so WebGLRenderer mounts once and never tears down
  const stateRef = useRef({
    systemId,
    focusedBodyId,
    playing,
    timeScaleDaysPerSec,
    viewOptions,
    onSelectBody,
    onTelemetryTick,
  });
  stateRef.current = {
    systemId,
    focusedBodyId,
    playing,
    timeScaleDaysPerSec,
    viewOptions,
    onSelectBody,
    onTelemetryTick,
  };

  // Internal transition commands triggered by React prop effects
  const controllerRef = useRef<{
    loadSystem?: (id: SystemId) => void;
    focusBody?: (id: string | null) => void;
    applyViewOptions?: (opts: OrreryViewOptions) => void;
  }>({});

  // Sync system switches cleanly inside the persistent renderer
  useEffect(() => {
    controllerRef.current.loadSystem?.(systemId);
  }, [systemId]);

  // Sync focus transitions cleanly
  useEffect(() => {
    controllerRef.current.focusBody?.(focusedBodyId);
  }, [focusedBodyId, systemId]);

  // Sync view visibility toggles
  useEffect(() => {
    controllerRef.current.applyViewOptions?.(viewOptions);
  }, [viewOptions]);

  // Explicit overview reset trigger
  useEffect(() => {
    if (resetSignal > 0) {
      controllerRef.current.focusBody?.(null);
    }
  }, [resetSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable.');
      return;
    }

    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.dataset.testid = 'orrery-canvas';

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL rendering context was lost. Reload to restore the 3D orrery.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05070c');
    scene.fog = new THREE.FogExp2('#05070c', 0.00145);

    // Zero-dependency procedural studio environment map for metallic brass/titanium reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 1600);
    const initialSystem = getSystemById(stateRef.current.systemId);
    camera.position.set(0, initialSystem.overviewDistance * 0.68, initialSystem.overviewDistance * 1.02);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 2.2;
    controls.maxDistance = 300;
    controls.maxPolarAngle = Math.PI * 0.94;
    controls.target.set(0, 0, 0);

    // Balanced warm/cool lighting rig
    const starLight = new THREE.PointLight(0xfff1d6, 2.25, 420, 0.0);
    starLight.position.set(0, 0, 0);
    scene.add(starLight);

    const hemiLight = new THREE.HemisphereLight(0x8aa8d8, 0x161a24, 0.42);
    scene.add(hemiLight);

    // Warm key rim light from high front-right so brass ecliptic dial and outer ice giants catch crisp speculars
    const keyRimLight = new THREE.DirectionalLight(0xffebd1, 0.34);
    keyRimLight.position.set(55, 70, 45);
    scene.add(keyRimLight);

    // Subtle cool fill from opposite quadrant
    const coolFillLight = new THREE.DirectionalLight(0x80a6e0, 0.22);
    coolFillLight.position.set(-60, -25, -45);
    scene.add(coolFillLight);

    const starfield = buildStarfield();
    scene.add(starfield.object);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // Runtime mutable state
    let activeSystem = initialSystem;
    let built: BuiltSystemScene = buildStarSystemScene(activeSystem, maxAnisotropy);
    scene.add(built.group);

    let simDays = 0;
    let shaderElapsed = 0;
    let transitionActive = false;
    let hasTrackedTarget = false;
    let activeTrackedId: string | null = stateRef.current.focusedBodyId;
    let hoveredBodyId: string | null = null;
    const transitionGoalCam = new THREE.Vector3();
    const transitionGoalTarget = new THREE.Vector3();

    // Reusable DOM label buttons created per star system (updated smoothly via transform without React re-renders)
    const labelNodes = new Map<string, HTMLButtonElement>();
    const rebuildLabelNodes = () => {
      const layer = labelLayerRef.current;
      if (!layer) return;
      layer.innerHTML = '';
      labelNodes.clear();

      for (const body of activeSystem.bodies) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', `Focus ${body.name}`);
        btn.className =
          'pointer-events-auto absolute left-0 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium tracking-wide transition-opacity duration-150 focus-visible:outline focus-visible:outline-1 focus-visible:outline-amber-400';
        btn.style.backgroundColor = 'rgba(7, 10, 17, 0.78)';
        btn.style.border = '1px solid rgba(148, 163, 184, 0.22)';
        btn.style.color = body.kind === 'star' ? '#f6d18a' : '#e2e8f0';
        btn.style.fontFamily = 'var(--font-sans)';
        btn.style.willChange = 'transform, opacity';

        const dot = document.createElement('span');
        dot.style.display = 'inline-block';
        dot.style.width = '6px';
        dot.style.height = '6px';
        dot.style.borderRadius = '9999px';
        dot.style.marginRight = '5px';
        dot.style.verticalAlign = 'middle';
        dot.style.backgroundColor = body.color;
        btn.appendChild(dot);

        const text = document.createTextNode(body.name);
        btn.appendChild(text);

        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          stateRef.current.onSelectBody(body.id);
        });

        layer.appendChild(btn);
        labelNodes.set(body.id, btn);
      }
    };

    const applyViewOptions = (opts: OrreryViewOptions) => {
      built.frameGroup.visible = opts.showFrame;
      built.orbitGroup.visible = opts.showOrbits;
      for (const b of built.bodies) {
        b.gimbalGroup.visible = opts.showFrame;
      }
      if (labelLayerRef.current) {
        labelLayerRef.current.style.opacity = opts.showLabels ? '1' : '0';
        labelLayerRef.current.style.pointerEvents = 'none';
      }
      for (const node of labelNodes.values()) {
        node.style.pointerEvents = opts.showLabels ? 'auto' : 'none';
      }
    };

    const updatePositions = (days: number, elapsedSec: number) => {
      for (const b of built.bodies) {
        if (b.spec.orbit) {
          computeOrbitState(b.spec.orbit, days, activeSystem.starMassSolar, _orbitScratch);
          b.rootGroup.position.set(
            _orbitScratch.positionScene.x,
            _orbitScratch.positionScene.y,
            _orbitScratch.positionScene.z,
          );
        } else {
          b.rootGroup.position.set(0, 0, 0);
        }

        // Axial spin (scaled gracefully so fast rotators feel lively without strobing)
        const spinHours = b.spec.rotationPeriodHours;
        const spinRate = Math.sign(spinHours) * Math.min(2.2, 24 / Math.max(8, Math.abs(spinHours)));
        b.surfaceMesh.rotation.y = elapsedSec * 0.22 * spinRate + days * 0.015 * spinRate;
        if (b.cloudMesh) {
          b.cloudMesh.rotation.y = b.surfaceMesh.rotation.y * 1.18 + elapsedSec * 0.04;
        }

        // Star granulation shader animation
        if (b.starShaderMaterial) {
          b.starShaderMaterial.uniforms.uTime.value = elapsedSec;
        }

        // Orbiting moons
        for (const m of b.moons) {
          const angle =
            m.spec.initialAngleDeg * DEG_TO_RAD + (days / m.spec.periodDays) * Math.PI * 2;
          m.mesh.position.set(
            Math.cos(angle) * m.spec.orbitRadiusScene,
            0,
            Math.sin(angle) * m.spec.orbitRadiusScene,
          );
          m.mesh.rotation.y = -angle;
        }

        // Selection ring & orbit track emphasis
        const isSelected = activeTrackedId === b.spec.id;
        const isHovered = hoveredBodyId === b.spec.id;
        const selMat = b.selectionRing.material as THREE.MeshBasicMaterial;
        selMat.opacity = isSelected ? 0.5 : isHovered ? 0.38 : 0;
        b.selectionRing.rotation.y = elapsedSec * 0.2;

        if (b.orbitLine) {
          const oMat = b.orbitLine.material as THREE.LineBasicMaterial;
          oMat.opacity = isSelected ? 0.92 : isHovered ? 0.72 : b.baseOrbitOpacity;
        }
      }

      if (built.asteroidBelt) {
        built.asteroidBelt.rotation.y = days * 0.00075;
      }
    };

    const computeFocusPose = (bodyId: string | null) => {
      if (!bodyId) {
        transitionGoalTarget.set(0, 0, 0);
        transitionGoalCam.set(
          0,
          activeSystem.overviewDistance * 0.68,
          activeSystem.overviewDistance * 1.02,
        );
        controls.minDistance = 2.2;
        return;
      }

      const body = built.bodyMap.get(bodyId);
      if (!body) {
        transitionGoalTarget.set(0, 0, 0);
        transitionGoalCam.set(0, activeSystem.overviewDistance * 0.68, activeSystem.overviewDistance * 1.02);
        return;
      }

      body.rootGroup.getWorldPosition(_targetWorld);
      transitionGoalTarget.copy(_targetWorld);

      const visualR = body.spec.rings
        ? body.spec.radiusScene * body.spec.rings.outerRadiusFactor
        : body.spec.radiusScene;
      const dist = body.spec.kind === 'star' ? Math.max(18, visualR * 4.2) : Math.max(4.4, visualR * 4.1);
      controls.minDistance = Math.max(1.8, body.spec.radiusScene * 1.9);

      if (body.spec.kind === 'star') {
        _toCamDir.set(0.32, 0.42, 0.85).normalize();
      } else {
        // Position camera on the sunlit 3/4 side of the planet for dramatic crescent/terminator framing
        _sunToBodyDir.copy(_targetWorld);
        if (_sunToBodyDir.lengthSq() < 0.001) {
          _sunToBodyDir.set(0, 0, 1);
        } else {
          _sunToBodyDir.normalize();
        }
        _sideAxis.crossVectors(_upVec, _sunToBodyDir).normalize();
        _toCamDir
          .copy(_sunToBodyDir)
          .multiplyScalar(-0.55)
          .addScaledVector(_sideAxis, 0.78)
          .addScaledVector(_upVec, 0.36)
          .normalize();
      }

      transitionGoalCam.copy(_targetWorld).addScaledVector(_toCamDir, dist);
    };

    const loadSystem = (nextId: SystemId) => {
      if (nextId === activeSystem.id && built) return;
      scene.remove(built.group);
      built.dispose();

      activeSystem = getSystemById(nextId);
      simDays = 0;
      activeTrackedId = null;
      hasTrackedTarget = false;
      hoveredBodyId = null;

      starLight.color.set(activeSystem.starLightColor);
      starLight.intensity = nextId === 'trappist-1' ? 2.0 : nextId === 'kepler-186' ? 2.15 : 2.25;

      built = buildStarSystemScene(activeSystem, maxAnisotropy);
      scene.add(built.group);
      rebuildLabelNodes();
      updatePositions(simDays, shaderElapsed);
      applyViewOptions(stateRef.current.viewOptions);

      computeFocusPose(null);
      transitionActive = true;
      stateRef.current.onTelemetryTick(simDays, null);
    };

    const focusBody = (bodyId: string | null) => {
      activeTrackedId = bodyId;
      hasTrackedTarget = false;
      updatePositions(simDays, shaderElapsed);
      computeFocusPose(bodyId);
      transitionActive = true;

      if (bodyId) {
        const b = built.bodyMap.get(bodyId);
        if (b) {
          stateRef.current.onTelemetryTick(
            simDays,
            buildLiveTelemetry(
              b.spec,
              simDays,
              activeSystem.starMassSolar,
              activeSystem.luminositySolar,
            ),
          );
        }
      } else {
        stateRef.current.onTelemetryTick(simDays, null);
      }
    };

    controllerRef.current = {
      loadSystem,
      focusBody,
      applyViewOptions,
    };

    // Initial setup
    rebuildLabelNodes();
    updatePositions(simDays, shaderElapsed);
    applyViewOptions(stateRef.current.viewOptions);
    if (stateRef.current.focusedBodyId) {
      computeFocusPose(stateRef.current.focusedBodyId);
      controls.target.copy(transitionGoalTarget);
      camera.position.copy(transitionGoalCam);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Cancel scripted camera fly-to whenever the user grabs the controls
    const onControlStart = () => {
      transitionActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Raycasting click & throttled hover detection
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const updatePointerNdc = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;

      updatePointerNdc(ev);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(built.hitMeshes, false);
      if (hits.length > 0) {
        const hitId = String(hits[0].object.userData.bodyId ?? '');
        hoveredBodyId = hitId || null;
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredBodyId = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
      if (moved > 6) return; // Dragged camera, not a click

      updatePointerNdc(ev);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(built.hitMeshes, false);
      if (hits.length > 0) {
        const hitId = String(hits[0].object.userData.bodyId ?? '');
        if (hitId) {
          stateRef.current.onSelectBody(hitId);
        }
      }
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Update projected 3D DOM labels directly via transform (60fps, zero React re-renders)
    const updateLabels = () => {
      if (!stateRef.current.viewOptions.showLabels) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;

      for (const b of built.bodies) {
        const node = labelNodes.get(b.spec.id);
        if (!node) continue;

        b.rootGroup.getWorldPosition(_projVec);
        const yOffset =
          b.spec.kind === 'star'
            ? b.spec.radiusScene + 1.4
            : b.spec.radiusScene + (b.spec.rings ? 1.1 : 0.75);
        _projVec.y += yOffset;
        _projVec.project(camera);

        const inFront = _projVec.z >= -1 && _projVec.z <= 1;
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        const inside = inFront && sx > -40 && sx < w + 40 && sy > -40 && sy < h + 40;

        if (!inside) {
          node.style.opacity = '0';
          node.style.pointerEvents = 'none';
          continue;
        }

        const isSel = activeTrackedId === b.spec.id;
        // Hide the label of the actively focused body since its Telemetry Card is open
        if (isSel) {
          node.style.opacity = '0';
          node.style.pointerEvents = 'none';
          continue;
        }
        node.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        node.style.opacity = '0.88';
        node.style.pointerEvents = 'auto';
        node.style.borderColor = 'rgba(148, 163, 184, 0.2)';
      }
    };

    // Main render loop with software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let lastTimeMs = performance.now();
    let lastTelemetryPushMs = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.min(0.1, Math.max(0.001, (now - lastTimeMs) / 1000));
      lastTimeMs = now;
      shaderElapsed += rawDt;

      if (stateRef.current.playing) {
        simDays += rawDt * stateRef.current.timeScaleDaysPerSec;
      }

      updatePositions(simDays, shaderElapsed);

      // Keep camera smoothly following a focused orbiting body
      if (activeTrackedId) {
        const targetBody = built.bodyMap.get(activeTrackedId);
        if (targetBody) {
          targetBody.rootGroup.getWorldPosition(_targetWorld);

          if (transitionActive) {
            // Recompute destination relative to moving body
            const prevGoalOffsetX = transitionGoalCam.x - transitionGoalTarget.x;
            const prevGoalOffsetY = transitionGoalCam.y - transitionGoalTarget.y;
            const prevGoalOffsetZ = transitionGoalCam.z - transitionGoalTarget.z;
            transitionGoalTarget.copy(_targetWorld);
            transitionGoalCam.set(
              _targetWorld.x + prevGoalOffsetX,
              _targetWorld.y + prevGoalOffsetY,
              _targetWorld.z + prevGoalOffsetZ,
            );
            const k = isSoftwareGl ? 0.45 : 1 - Math.exp(-5.0 * rawDt);
            controls.target.lerp(transitionGoalTarget, k);
            camera.position.lerp(transitionGoalCam, k);
            if (
              controls.target.distanceToSquared(transitionGoalTarget) < 0.02 &&
              camera.position.distanceToSquared(transitionGoalCam) < 0.04
            ) {
              controls.target.copy(transitionGoalTarget);
              camera.position.copy(transitionGoalCam);
              transitionActive = false;
            }
          } else if (hasTrackedTarget) {
            // Translate both camera and OrbitControls target by the body's frame delta
            _deltaTarget.subVectors(_targetWorld, _prevTargetWorld);
            camera.position.add(_deltaTarget);
            controls.target.add(_deltaTarget);
          }

          _prevTargetWorld.copy(_targetWorld);
          hasTrackedTarget = true;
        }
      } else if (transitionActive) {
        const k = isSoftwareGl ? 0.45 : 1 - Math.exp(-4.6 * rawDt);
        controls.target.lerp(transitionGoalTarget, k);
        camera.position.lerp(transitionGoalCam, k);
        if (
          controls.target.distanceToSquared(transitionGoalTarget) < 0.03 &&
          camera.position.distanceToSquared(transitionGoalCam) < 0.08
        ) {
          controls.target.copy(transitionGoalTarget);
          camera.position.copy(transitionGoalCam);
          transitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      updateLabels();

      // Throttle telemetry state updates to React (<= 10Hz)
      if (now - lastTelemetryPushMs > 120) {
        lastTelemetryPushMs = now;
        const body = activeTrackedId ? built.bodyMap.get(activeTrackedId) : undefined;
        const telemetry = body
          ? buildLiveTelemetry(
              body.spec,
              simDays,
              activeSystem.starMassSolar,
              activeSystem.luminositySolar,
            )
          : null;
        stateRef.current.onTelemetryTick(simDays, telemetry);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', onResize);

      built.dispose();
      starfield.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070c]">
      {/* Dedicated WebGL mount container kept isolated from React HUD re-renders */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Projected 3D labels updated via direct DOM transforms */}
      <div
        ref={labelLayerRef}
        className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-200"
        aria-hidden={!viewOptions.showLabels}
      />

      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#070a11] px-6 text-center"
        >
          <p className="font-display text-xl font-semibold text-slate-100">
            3D Viewport Unavailable
          </p>
          <p className="mt-2 max-w-md text-sm text-slate-400">{webglError}</p>
        </div>
      )}
    </div>
  );
}
