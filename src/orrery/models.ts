import * as THREE from 'three';
import { sampleOrbitPointsScene, DEG_TO_RAD } from './kepler';
import {
  createCloudTexture,
  createEclipticDialTexture,
  createPlanetTextureSet,
  createRadialGlowTexture,
  createRingTexture,
  createStarPointTexture,
} from './textures';
import type { AsteroidBeltSpec, CelestialBodySpec, MoonSpec, StarSystemSpec } from './types';

export interface MoonRuntime {
  spec: MoonSpec;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
}

export interface BodyRuntime {
  spec: CelestialBodySpec;
  /** Group positioned in heliocentric ecliptic coordinates */
  rootGroup: THREE.Group;
  /** Tilted axial frame holding sphere, clouds, rings, and axis pins */
  axialGroup: THREE.Group;
  /** Primary spinning surface mesh */
  surfaceMesh: THREE.Mesh;
  /** Optional cloud deck mesh */
  cloudMesh?: THREE.Mesh;
  /** Invisible simplified sphere used for easy click/hover raycasting */
  hitMesh: THREE.Mesh;
  /** Orbit track line (null for host star) */
  orbitLine?: THREE.LineLoop;
  /** Brass perihelion marker bead on orbit track */
  perihelionMarker?: THREE.Mesh;
  /** Axis/gimbal armature visible in Frame mode or when selected */
  gimbalGroup: THREE.Group;
  /** Subtle selection ring around the body */
  selectionRing: THREE.Mesh;
  /** Orbiting moons */
  moons: MoonRuntime[];
  /** Star shader material reference for time updates */
  starShaderMaterial?: THREE.ShaderMaterial;
  /** Corona sprite reference for subtle pulsing/depth */
  coronaSprite?: THREE.Sprite;
  /** Base orbit line opacity */
  baseOrbitOpacity: number;
}

export interface BuiltSystemScene {
  group: THREE.Group;
  frameGroup: THREE.Group;
  orbitGroup: THREE.Group;
  bodies: BodyRuntime[];
  bodyMap: Map<string, BodyRuntime>;
  hitMeshes: THREE.Mesh[];
  asteroidBelt?: THREE.InstancedMesh;
  dispose: () => void;
}

/** Shared disposable tracker for a built star system. */
class ResourceBag {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  textures: THREE.Texture[] = [];

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries = [];
    this.materials = [];
    this.textures = [];
  }
}

/** Build an animated photosphere GLSL shader tailored to spectral class. */
function createStarShaderMaterial(
  style: CelestialBodySpec['textureStyle'],
  bag: ResourceBag,
): THREE.ShaderMaterial {
  let coreColor = new THREE.Color('#fff4d6');
  let midColor = new THREE.Color('#f7a83b');
  let darkColor = new THREE.Color('#a64514');
  let rimColor = new THREE.Color('#ffd37a');

  if (style === 'red-dwarf') {
    coreColor = new THREE.Color('#ffb88f');
    midColor = new THREE.Color('#d64526');
    darkColor = new THREE.Color('#5a140c');
    rimColor = new THREE.Color('#ff6e45');
  } else if (style === 'orange-dwarf') {
    coreColor = new THREE.Color('#ffe0ad');
    midColor = new THREE.Color('#e87c2c');
    darkColor = new THREE.Color('#782c0e');
    rimColor = new THREE.Color('#ffae5c');
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: coreColor },
      uMid: { value: midColor },
      uDark: { value: darkColor },
      uRim: { value: rimColor },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        vNormalPos = normalize(position);
        vViewNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uDark;
      uniform vec3 uRim;
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 p = vNormalPos * 3.8;
        float n1 = fbm(p + vec3(uTime * 0.08, -uTime * 0.05, uTime * 0.06));
        float n2 = fbm(p * 2.1 - vec3(uTime * 0.12, uTime * 0.07, -uTime * 0.04));
        float gran = smoothstep(0.22, 0.85, n1 * 0.65 + n2 * 0.45);

        vec3 viewDir = normalize(-vViewPos);
        float ndotv = max(0.0, dot(viewDir, vViewNormal));
        float limb = pow(ndotv, 0.55);
        float fresnel = pow(1.0 - ndotv, 2.6);

        vec3 col = mix(uDark, uMid, smoothstep(0.0, 0.55, gran));
        col = mix(col, uCore, smoothstep(0.45, 0.95, gran) * (0.4 + 0.6 * limb));
        col = mix(col * (0.55 + 0.65 * limb), uRim * 1.15, fresnel * 0.65);

        gl_FragColor = vec4(col * 1.25, 1.0);
      }
    `,
    toneMapped: true,
  });

  return bag.trackMat(mat);
}

/** Build a soft Fresnel atmosphere halo biased subtly by incoming star direction. */
function createAtmosphereMaterial(
  colorHex: string,
  intensity: number,
  bag: ResourceBag,
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: intensity },
      uStarPos: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform vec3 uStarPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 lightDir = normalize(uStarPos - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, dot(viewDir, vWorldNormal)), 2.8);
        float daySide = smoothstep(-0.35, 0.55, dot(vWorldNormal, lightDir));
        float alpha = fresnel * uIntensity * (0.28 + 0.72 * daySide);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

  return bag.trackMat(mat);
}

/**
 * Create a RingGeometry whose UVs sweep cleanly from U=0 (inner edge) to U=1 (outer edge).
 */
function createRadialRingGeometry(
  innerRadius: number,
  outerRadius: number,
  segments = 96,
): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerRadius, outerRadius, segments, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const r = v3.length();
    const u = (r - innerRadius) / (outerRadius - innerRadius);
    uv.setXY(i, u, 0.5);
  }
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Create a brushed radial UV cylinder strip for the ecliptic degree dial.
 */
function createDialRingGeometry(innerR: number, outerR: number, segments = 128): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const pIdx = i * 6;
    positions[pIdx] = cosA * innerR;
    positions[pIdx + 1] = 0;
    positions[pIdx + 2] = sinA * innerR;
    positions[pIdx + 3] = cosA * outerR;
    positions[pIdx + 4] = 0;
    positions[pIdx + 5] = sinA * outerR;

    const uIdx = i * 4;
    uvs[uIdx] = t;
    uvs[uIdx + 1] = 1;
    uvs[uIdx + 2] = t;
    uvs[uIdx + 3] = 0;

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build the deep-space multi-spectral starfield and subtle galactic dust plane.
 */
export function buildStarfield(): { object: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const bag = new ResourceBag();

  const count = 2600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const spectralPalette = [
    new THREE.Color('#bfd8ff'), // O/B blue-white
    new THREE.Color('#e8f0ff'), // A white
    new THREE.Color('#fff7e8'), // F/G warm white
    new THREE.Color('#ffdca8'), // K pale amber
    new THREE.Color('#ffbe98'), // M soft peach
  ];

  // Deterministic pseudo-random helper
  let s = 133791;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    // 35% softly concentrated along a tilted galactic band
    const inBand = i < count * 0.35;
    const radius = 260 + rand() * 340;
    const theta = rand() * Math.PI * 2;
    const phi = inBand
      ? Math.PI * 0.5 + (rand() - 0.5) * 0.38
      : Math.acos(2 * rand() - 1);

    let x = radius * Math.sin(phi) * Math.cos(theta);
    let y = radius * Math.cos(phi);
    let z = radius * Math.sin(phi) * Math.sin(theta);

    if (inBand) {
      // Tilt galactic band ~28 degrees
      const tilt = 0.49;
      const ny = y * Math.cos(tilt) - z * Math.sin(tilt);
      const nz = y * Math.sin(tilt) + z * Math.cos(tilt);
      y = ny;
      z = nz;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const p = spectralPalette[Math.floor(rand() * spectralPalette.length)];
    const brightness = 0.38 + Math.pow(rand(), 1.6) * 0.62;
    colors[i * 3] = p.r * brightness;
    colors[i * 3 + 1] = p.g * brightness;
    colors[i * 3 + 2] = p.b * brightness;
  }

  const geo = bag.trackGeo(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const starTex = bag.trackTex(createStarPointTexture());
  const mat = bag.trackMat(
    new THREE.PointsMaterial({
      size: 2.1,
      sizeAttenuation: true,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const stars = new THREE.Points(geo, mat);
  group.add(stars);

  // Faint secondary distant pinpoint layer for parallax depth
  const dustCount = 1200;
  const dPos = new Float32Array(dustCount * 3);
  const dCol = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 420 + rand() * 180;
    const t = rand() * Math.PI * 2;
    const p = Math.acos(2 * rand() - 1);
    dPos[i * 3] = r * Math.sin(p) * Math.cos(t);
    dPos[i * 3 + 1] = r * Math.cos(p);
    dPos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
    const b = 0.25 + rand() * 0.35;
    dCol[i * 3] = b * 0.82;
    dCol[i * 3 + 1] = b * 0.88;
    dCol[i * 3 + 2] = b;
  }
  const dGeo = bag.trackGeo(new THREE.BufferGeometry());
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  const dMat = bag.trackMat(
    new THREE.PointsMaterial({
      size: 1.25,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  group.add(new THREE.Points(dGeo, dMat));

  return { object: group, dispose: () => bag.dispose() };
}

/**
 * Build instanced asteroid belt with per-instance scale, rotation, and tint variation.
 */
function buildAsteroidBelt(spec: AsteroidBeltSpec, bag: ResourceBag): THREE.InstancedMesh {
  const geo = bag.trackGeo(new THREE.DodecahedronGeometry(0.16, 0));
  const posAttr = geo.attributes.position;
  // Slightly perturb vertices for organic rocky silhouettes
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const s = 0.82 + 0.32 * Math.abs(Math.sin(x * 19 + y * 23 + z * 17));
    posAttr.setXYZ(i, x * s, y * s * 0.78, z * s);
  }
  geo.computeVertexNormals();

  const mat = bag.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.12,
    }),
  );

  const mesh = new THREE.InstancedMesh(geo, mat, spec.count);
  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(spec.color);
  const tint = new THREE.Color();

  let seed = 7919123;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < spec.count; i++) {
    const angle = rand() * Math.PI * 2;
    const r = spec.innerScene + Math.pow(rand(), 0.95) * (spec.outerScene - spec.innerScene);
    const y = (rand() - 0.5) * 2 * spec.verticalSpread;

    dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const sc = 0.45 + Math.pow(rand(), 2.1) * 1.65;
    dummy.scale.set(sc * (0.85 + rand() * 0.3), sc * (0.7 + rand() * 0.35), sc * (0.85 + rand() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    const shade = 0.65 + rand() * 0.55;
    tint.copy(baseColor).multiplyScalar(shade);
    mesh.setColorAt(i, tint);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Build the complete 3D star system: star, composite planets, moons, orbits, habitable zone,
 * and brushed-brass horological observatory frame.
 */
export function buildStarSystemScene(
  system: StarSystemSpec,
  maxAnisotropy: number,
): BuiltSystemScene {
  const bag = new ResourceBag();
  const group = new THREE.Group();
  const frameGroup = new THREE.Group();
  const orbitGroup = new THREE.Group();
  group.add(frameGroup);
  group.add(orbitGroup);

  // Shared brass & titanium instrument materials (varied roughness/metalness for specular contrast)
  const brassMat = bag.trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9b066,
      metalness: 0.92,
      roughness: 0.24,
      clearcoat: 0.3,
      clearcoatRoughness: 0.25,
    }),
  );
  const darkTitaniumMat = bag.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262c38,
      metalness: 0.78,
      roughness: 0.46,
    }),
  );
  const hitMat = bag.trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  const hitGeoShared = bag.trackGeo(new THREE.SphereGeometry(1, 12, 10));

  // --- 1. Observatory Brass Ecliptic Dial & Frame ---
  const ringR = system.eclipticRingRadius;
  const dialInner = ringR - 2.6;
  const dialOuter = ringR + 2.6;
  const dialTex = bag.trackTex(createEclipticDialTexture(maxAnisotropy));
  const dialGeo = bag.trackGeo(createDialRingGeometry(dialInner, dialOuter, 128));
  const dialMat = bag.trackMat(
    new THREE.MeshStandardMaterial({
      map: dialTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      metalness: 0.55,
      roughness: 0.38,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.position.y = -0.05;
  frameGroup.add(dialMesh);

  // Inner & outer beveled brass torus rims framing the dial
  const outerRim = new THREE.Mesh(
    bag.trackGeo(new THREE.TorusGeometry(dialOuter, 0.24, 12, 128)),
    brassMat,
  );
  outerRim.rotation.x = Math.PI / 2;
  outerRim.position.y = -0.04;
  frameGroup.add(outerRim);

  const innerRim = new THREE.Mesh(
    bag.trackGeo(new THREE.TorusGeometry(dialInner, 0.14, 10, 128)),
    brassMat,
  );
  innerRim.rotation.x = Math.PI / 2;
  innerRim.position.y = -0.04;
  frameGroup.add(innerRim);

  // 4 cardinal machined titanium struts & brass finial mounts
  const strutGeo = bag.trackGeo(new THREE.BoxGeometry(ringR * 0.14, 0.22, 0.42));
  const mountGeo = bag.trackGeo(new THREE.CylinderGeometry(0.45, 0.58, 0.5, 16));
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const rib = new THREE.Mesh(strutGeo, darkTitaniumMat);
    const rr = dialOuter + ringR * 0.04;
    rib.position.set(Math.cos(angle) * rr, -0.08, Math.sin(angle) * rr);
    rib.rotation.y = -angle;
    frameGroup.add(rib);

    const mount = new THREE.Mesh(mountGeo, brassMat);
    mount.position.set(Math.cos(angle) * dialOuter, 0.02, Math.sin(angle) * dialOuter);
    frameGroup.add(mount);
  }

  // Subtle concentric astronomical grid rings on the ecliptic plane
  const gridSteps = 3;
  for (let g = 1; g <= gridSteps; g++) {
    const gr = (dialInner / (gridSteps + 1)) * g;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < 96; s++) {
      const a = (s / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * gr, -0.1, Math.sin(a) * gr));
    }
    const gGeo = bag.trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    const gMat = bag.trackMat(
      new THREE.LineBasicMaterial({
        color: 0x6f7c91,
        transparent: true,
        opacity: 0.14,
      }),
    );
    frameGroup.add(new THREE.LineLoop(gGeo, gMat));
  }

  // Subtle cardinal crosshair axes extending to inner dial edge
  const axisVerts = new Float32Array([
    -dialInner, -0.1, 0, dialInner, -0.1, 0,
    0, -0.1, -dialInner, 0, -0.1, dialInner,
  ]);
  const axisGeo = bag.trackGeo(new THREE.BufferGeometry());
  axisGeo.setAttribute('position', new THREE.BufferAttribute(axisVerts, 3));
  const axisMat = bag.trackMat(
    new THREE.LineBasicMaterial({
      color: 0x8f7a52,
      transparent: true,
      opacity: 0.18,
    }),
  );
  frameGroup.add(new THREE.LineSegments(axisGeo, axisMat));

  // --- 2. Habitable Zone Translucent Band ---
  const hz = system.habitableZone;
  const hzGeo = bag.trackGeo(createRadialRingGeometry(hz.innerScene, hz.outerScene, 96));
  const hzMat = bag.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x2ec49c,
      transparent: true,
      opacity: 0.085,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const hzBand = new THREE.Mesh(hzGeo, hzMat);
  hzBand.position.y = -0.07;
  frameGroup.add(hzBand);

  // Inner & outer crisp boundary lines for the habitable zone
  for (const r of [hz.innerScene, hz.outerScene]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, -0.06, Math.sin(a) * r));
    }
    const hzLineGeo = bag.trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    const hzLineMat = bag.trackMat(
      new THREE.LineBasicMaterial({
        color: 0x45d6ae,
        transparent: true,
        opacity: 0.34,
      }),
    );
    frameGroup.add(new THREE.LineLoop(hzLineGeo, hzLineMat));
  }

  // --- 3. Optional Asteroid Belt ---
  let asteroidBelt: THREE.InstancedMesh | undefined;
  if (system.asteroidBelt) {
    asteroidBelt = buildAsteroidBelt(system.asteroidBelt, bag);
    group.add(asteroidBelt);
  }

  // --- 4. Host Star & Composite Planets ---
  const bodies: BodyRuntime[] = [];
  const bodyMap = new Map<string, BodyRuntime>();
  const hitMeshes: THREE.Mesh[] = [];
  const glowTex = bag.trackTex(createRadialGlowTexture(128));

  for (const body of system.bodies) {
    const rootGroup = new THREE.Group();
    const axialGroup = new THREE.Group();
    axialGroup.rotation.z = body.axialTiltDeg * DEG_TO_RAD;
    rootGroup.add(axialGroup);

    const gimbalGroup = new THREE.Group();
    axialGroup.add(gimbalGroup);

    // Selection reticle ring around planet/star
    const selRadius =
      body.kind === 'star'
        ? body.radiusScene * 1.48
        : body.rings
          ? body.radiusScene * body.rings.outerRadiusFactor + 0.55
          : body.radiusScene * 1.72;
    const selGeo = bag.trackGeo(
      new THREE.RingGeometry(selRadius, selRadius + Math.max(0.06, body.radiusScene * 0.032), 64),
    );
    selGeo.rotateX(-Math.PI / 2);
    const selMat = bag.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe6be70,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const selectionRing = new THREE.Mesh(selGeo, selMat);
    rootGroup.add(selectionRing);

    // Hit sphere (always slightly larger than visual sphere so picking is effortless)
    const hitMesh = new THREE.Mesh(hitGeoShared, hitMat);
    const hitRadius =
      body.kind === 'star' ? body.radiusScene * 1.15 : Math.max(body.radiusScene * 1.55, 1.35);
    hitMesh.scale.setScalar(hitRadius);
    hitMesh.userData.bodyId = body.id;
    rootGroup.add(hitMesh);
    hitMeshes.push(hitMesh);

    let surfaceMesh: THREE.Mesh;
    let cloudMesh: THREE.Mesh | undefined;
    let starShaderMaterial: THREE.ShaderMaterial | undefined;
    let coronaSprite: THREE.Sprite | undefined;
    let orbitLine: THREE.LineLoop | undefined;
    let perihelionMarker: THREE.Mesh | undefined;
    const moons: MoonRuntime[] = [];

    if (body.kind === 'star') {
      // Composite star model: (1) animated photosphere, (2) chromosphere shell,
      // (3) volumetric corona sprite, (4) polar axis brass spindle & finials, (5) meridian arc
      const starGeo = bag.trackGeo(new THREE.SphereGeometry(body.radiusScene, 48, 40));
      starShaderMaterial = createStarShaderMaterial(body.textureStyle, bag);
      surfaceMesh = new THREE.Mesh(starGeo, starShaderMaterial);
      axialGroup.add(surfaceMesh);

      // Inner chromosphere Fresnel halo
      const chromoGeo = bag.trackGeo(new THREE.SphereGeometry(body.radiusScene * 1.09, 36, 28));
      const chromoMat = bag.trackMat(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(system.coronaColor) },
          },
          vertexShader: /* glsl */ `
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vN = normalize(normalMatrix * normal);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              float f = pow(1.0 - max(0.0, dot(vN, vV)), 2.2);
              gl_FragColor = vec4(uColor, f * 0.72);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      axialGroup.add(new THREE.Mesh(chromoGeo, chromoMat));

      // Outer corona radial glow sprite
      const spriteMat = bag.trackMat(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color(system.coronaColor),
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      coronaSprite = new THREE.Sprite(spriteMat);
      coronaSprite.scale.setScalar(body.radiusScene * 4.4);
      rootGroup.add(coronaSprite);

      // Brass polar axis spindle & astrolabe meridian ring (inside frameGroup toggle)
      const spindleGeo = bag.trackGeo(
        new THREE.CylinderGeometry(0.05, 0.05, body.radiusScene * 2.75, 12),
      );
      const spindle = new THREE.Mesh(spindleGeo, brassMat);
      gimbalGroup.add(spindle);

      const finialGeo = bag.trackGeo(new THREE.OctahedronGeometry(0.18, 0));
      const northFinial = new THREE.Mesh(finialGeo, brassMat);
      northFinial.position.y = body.radiusScene * 1.4;
      const southFinial = new THREE.Mesh(finialGeo, brassMat);
      southFinial.position.y = -body.radiusScene * 1.4;
      gimbalGroup.add(northFinial, southFinial);

      const meridianGeo = bag.trackGeo(
        new THREE.TorusGeometry(body.radiusScene * 1.32, 0.045, 10, 96),
      );
      const meridian = new THREE.Mesh(meridianGeo, brassMat);
      gimbalGroup.add(meridian);
    } else {
      // Composite planet model: (1) textured PBR globe, (2) optional cloud deck,
      // (3) optional directional Fresnel atmosphere, (4) optional ring disc,
      // (5) axial tilt brass gimbal pin & equatorial collar, (6) orbiting moons
      const texSet = createPlanetTextureSet(body.textureStyle, body.id, maxAnisotropy);
      bag.trackTex(texSet.map);
      bag.trackTex(texSet.bumpMap);
      bag.trackTex(texSet.roughnessMap);

      const planetGeo = bag.trackGeo(new THREE.SphereGeometry(body.radiusScene, 48, 36));
      const planetMat = bag.trackMat(
        new THREE.MeshStandardMaterial({
          map: texSet.map,
          bumpMap: texSet.bumpMap,
          bumpScale: Math.max(0.015, body.radiusScene * 0.03),
          roughnessMap: texSet.roughnessMap,
          roughness: 0.95,
          metalness: body.textureStyle === 'mercury' ? 0.14 : 0.04,
          color: 0xffffff,
        }),
      );
      surfaceMesh = new THREE.Mesh(planetGeo, planetMat);
      surfaceMesh.castShadow = true;
      surfaceMesh.receiveShadow = true;
      axialGroup.add(surfaceMesh);

      if (body.hasClouds) {
        const cloudTint = body.textureStyle === 'venus' ? '#f5dca8' : '#eef5ff';
        const cloudTex = bag.trackTex(createCloudTexture(body.id, cloudTint, maxAnisotropy));
        const cloudGeo = bag.trackGeo(new THREE.SphereGeometry(body.radiusScene * 1.022, 40, 32));
        const cloudMat = bag.trackMat(
          new THREE.MeshStandardMaterial({
            map: cloudTex,
            transparent: true,
            opacity: body.textureStyle === 'venus' ? 0.72 : 0.62,
            roughness: 0.92,
            metalness: 0,
            depthWrite: false,
          }),
        );
        cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
        axialGroup.add(cloudMesh);
      }

      if (body.atmosphereColor) {
        const atmoGeo = bag.trackGeo(new THREE.SphereGeometry(body.radiusScene * 1.055, 36, 28));
        const atmoMat = createAtmosphereMaterial(
          body.atmosphereColor,
          body.atmosphereIntensity ?? 0.45,
          bag,
        );
        axialGroup.add(new THREE.Mesh(atmoGeo, atmoMat));
      }

      if (body.rings) {
        const ringTex = bag.trackTex(createRingTexture(body.rings, maxAnisotropy));
        const ringGeo = bag.trackGeo(
          createRadialRingGeometry(
            body.radiusScene * body.rings.innerRadiusFactor,
            body.radiusScene * body.rings.outerRadiusFactor,
            112,
          ),
        );
        const ringMat = bag.trackMat(
          new THREE.MeshStandardMaterial({
            map: ringTex,
            color: 0xffffff,
            transparent: true,
            opacity: body.rings.opacity,
            side: THREE.DoubleSide,
            roughness: 0.72,
            metalness: 0.08,
            depthWrite: false,
          }),
        );
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.receiveShadow = true;
        axialGroup.add(ringMesh);
      }

      // Precision brass axial tilt pin & equatorial indicator collar (toggled via Frame mode)
      const pinHalf = body.radiusScene * 1.48;
      const pinGeo = bag.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, pinHalf * 2, 8));
      const pin = new THREE.Mesh(pinGeo, brassMat);
      gimbalGroup.add(pin);

      const capGeo = bag.trackGeo(new THREE.SphereGeometry(Math.max(0.045, body.radiusScene * 0.045), 10, 8));
      const capTop = new THREE.Mesh(capGeo, brassMat);
      capTop.position.y = pinHalf;
      const capBot = new THREE.Mesh(capGeo, brassMat);
      capBot.position.y = -pinHalf;
      gimbalGroup.add(capTop, capBot);

      // Omit dark equatorial collar on ringed planets so it never slices across the globe inside the rings
      if (!body.rings) {
        const eqCollarGeo = bag.trackGeo(
          new THREE.TorusGeometry(body.radiusScene * 1.18, 0.015, 8, 48),
        );
        eqCollarGeo.rotateX(Math.PI / 2);
        const eqCollar = new THREE.Mesh(eqCollarGeo, darkTitaniumMat);
        gimbalGroup.add(eqCollar);
      }

      // Orbiting natural satellites
      if (body.moons) {
        for (const mSpec of body.moons) {
          const mPivot = new THREE.Group();
          mPivot.rotation.z = mSpec.inclinationDeg * DEG_TO_RAD;
          rootGroup.add(mPivot);

          // Tiny moon orbit track
          const mPts: THREE.Vector3[] = [];
          for (let i = 0; i < 64; i++) {
            const a = (i / 64) * Math.PI * 2;
            mPts.push(
              new THREE.Vector3(Math.cos(a) * mSpec.orbitRadiusScene, 0, Math.sin(a) * mSpec.orbitRadiusScene),
            );
          }
          const mOrbitGeo = bag.trackGeo(new THREE.BufferGeometry().setFromPoints(mPts));
          const mOrbitMat = bag.trackMat(
            new THREE.LineBasicMaterial({
              color: 0x94a3b8,
              transparent: true,
              opacity: 0.25,
            }),
          );
          mPivot.add(new THREE.LineLoop(mOrbitGeo, mOrbitMat));

          const mTexSet = createPlanetTextureSet(mSpec.textureStyle, mSpec.id, maxAnisotropy);
          bag.trackTex(mTexSet.map);
          bag.trackTex(mTexSet.bumpMap);
          bag.trackTex(mTexSet.roughnessMap);

          const mGeo = bag.trackGeo(new THREE.SphereGeometry(mSpec.radiusScene, 20, 16));
          const mMat = bag.trackMat(
            new THREE.MeshStandardMaterial({
              map: mTexSet.map,
              bumpMap: mTexSet.bumpMap,
              bumpScale: 0.01,
              roughness: 0.9,
              metalness: 0.05,
              color: 0xffffff,
            }),
          );
          const mMesh = new THREE.Mesh(mGeo, mMat);
          mPivot.add(mMesh);

          moons.push({ spec: mSpec, pivot: mPivot, mesh: mMesh });
        }
      }

      // Keplerian orbit ellipse line & perihelion marker bead
      if (body.orbit) {
        const orbitPts = sampleOrbitPointsScene(body.orbit, 200);
        const orbitGeo = bag.trackGeo(new THREE.BufferGeometry());
        orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPts, 3));
        const baseOrbitOpacity = body.inHabitableZone ? 0.48 : 0.34;
        const orbitMat = bag.trackMat(
          new THREE.LineBasicMaterial({
            color: new THREE.Color(body.color),
            transparent: true,
            opacity: baseOrbitOpacity,
          }),
        );
        orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
        orbitGroup.add(orbitLine);

        // Perihelion marker bead positioned at index 0 (E = 0 => periapsis)
        const pGeo = bag.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
        perihelionMarker = new THREE.Mesh(pGeo, brassMat);
        perihelionMarker.position.set(orbitPts[0], orbitPts[1], orbitPts[2]);
        orbitGroup.add(perihelionMarker);
      }
    }

    group.add(rootGroup);

    const runtime: BodyRuntime = {
      spec: body,
      rootGroup,
      axialGroup,
      surfaceMesh,
      cloudMesh,
      hitMesh,
      orbitLine,
      perihelionMarker,
      gimbalGroup,
      selectionRing,
      moons,
      starShaderMaterial,
      coronaSprite,
      baseOrbitOpacity: body.inHabitableZone ? 0.48 : 0.34,
    };

    bodies.push(runtime);
    bodyMap.set(body.id, runtime);
  }

  return {
    group,
    frameGroup,
    orbitGroup,
    bodies,
    bodyMap,
    hitMeshes,
    asteroidBelt,
    dispose: () => bag.dispose(),
  };
}
