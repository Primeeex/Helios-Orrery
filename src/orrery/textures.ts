import * as THREE from 'three';
import type { RingSpec, TextureStyle } from './types';

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/** Deterministic PRNG (Mulberry32) so procedural surfaces are crisp and reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seamless horizontal-wrapping value noise on unit sphere longitude/latitude. */
function createNoise2D(seed: number) {
  const rng = mulberry32(seed);
  const size = 64;
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng();
  }

  const sample = (x: number, y: number): number => {
    const gx = ((x % size) + size) % size;
    const gy = ((y % size) + size) % size;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % size;
    const y1 = (y0 + 1) % size;
    const fx = gx - x0;
    const fy = gy - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = grid[y0 * size + x0];
    const b = grid[y0 * size + x1];
    const c = grid[y1 * size + x0];
    const d = grid[y1 * size + x1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  return (u: number, v: number, octaves = 5, baseFreq = 6): number => {
    let total = 0;
    let amp = 0.5;
    let norm = 0;
    let freq = baseFreq;
    for (let o = 0; o < octaves; o++) {
      // Periodic along U so equirectangular seam vanishes
      const x = u * freq;
      const y = v * freq;
      total += sample(x, y) * amp;
      norm += amp;
      freq *= 2;
      amp *= 0.5;
    }
    return total / norm;
  };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.ClampToEdgeWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function styleSeed(style: TextureStyle, extraKey: string): number {
  let h = 2166136261;
  const str = `${style}:${extraKey}`;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates paired albedo, bump, and roughness CanvasTextures for a planet or moon.
 */
export function createPlanetTextureSet(
  style: TextureStyle,
  seedKey: string,
  maxAnisotropy: number,
): PlanetTextureSet {
  const width = 512;
  const height = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const colorCtx = colorCanvas.getContext('2d')!;
  const colorImg = colorCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(width, height);

  const seed = styleSeed(style, seedKey);
  const fbm = createNoise2D(seed);
  const detail = createNoise2D(seed ^ 0x9e3779b9);
  const rng = mulberry32(seed ^ 0x85ebca6b);

  // Optional craters list for rocky worlds
  const craters: Array<{ u: number; v: number; r: number; d: number }> = [];
  if (style === 'mercury' || style === 'moon' || style === 'mars' || style === 'volcanic-exo') {
    const count = style === 'mars' ? 28 : 54;
    for (let i = 0; i < count; i++) {
      craters.push({
        u: rng(),
        v: 0.1 + rng() * 0.8,
        r: 0.012 + Math.pow(rng(), 2) * 0.055,
        d: 0.4 + rng() * 0.6,
      });
    }
  }

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = Math.abs(v - 0.5) * 2; // 0 equator, 1 pole
    const latCos = Math.max(0.2, Math.cos((v - 0.5) * Math.PI));

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 4;

      const n1 = fbm(u, v, 5, 4);
      const n2 = detail(u, v, 4, 8);
      const warp = fbm(u + 0.37, v + 0.19, 3, 4) * 0.18;

      let rgb: [number, number, number] = [160, 160, 160];
      let bump = 128;
      let rough = 215;

      switch (style) {
        case 'mercury':
        case 'moon': {
          const baseDark: [number, number, number] =
            style === 'mercury' ? [96, 90, 84] : [102, 106, 112];
          const baseLight: [number, number, number] =
            style === 'mercury' ? [178, 168, 156] : [192, 195, 200];
          const maria = style === 'moon' && n1 < 0.44 ? 0.65 : 1.0;
          rgb = mixRgb(baseDark, baseLight, n1 * 0.72 + n2 * 0.32);
          rgb = [rgb[0] * maria, rgb[1] * maria, rgb[2] * maria];
          bump = 90 + n1 * 90 + n2 * 60;
          rough = 225 + (n2 - 0.5) * 30;
          break;
        }
        case 'earth': {
          const continent = n1 * 0.78 + n2 * 0.25 - lat * 0.08;
          if (lat > 0.84 - n2 * 0.08) {
            // Polar ice cap
            rgb = mixRgb([214, 224, 232], [242, 246, 250], n2);
            bump = 165 + n2 * 30;
            rough = 175;
          } else if (continent < 0.495) {
            // Deep to shallow ocean
            const depth = Math.max(0, Math.min(1, continent / 0.495));
            rgb = mixRgb([12, 38, 86], [28, 110, 158], Math.pow(depth, 2.2));
            bump = 112;
            rough = 72 + n2 * 26; // Glossy ocean specular highlight
          } else if (continent < 0.53) {
            // Coastal lowland / beach
            rgb = mixRgb([188, 174, 134], [64, 116, 62], (continent - 0.495) / 0.035);
            bump = 132 + n2 * 18;
            rough = 205;
          } else if (continent < 0.66) {
            // Temperate forest / arid belt around subtropics
            const arid = Math.max(0, 1 - Math.abs(lat - 0.34) * 5.2) * n2;
            const green = mixRgb([36, 90, 48], [88, 126, 62], n2);
            rgb = mixRgb(green, [182, 152, 102], Math.min(0.85, arid * 1.1));
            bump = 148 + (continent - 0.53) * 180 + n2 * 24;
            rough = 212 + n2 * 22;
          } else {
            // Mountain ranges & snow peaks
            const m = Math.min(1, (continent - 0.66) / 0.2);
            rgb = mixRgb([118, 108, 96], [232, 236, 242], m);
            bump = 195 + m * 55;
            rough = 228;
          }
          break;
        }
        case 'ocean-exo': {
          const island = n1 * 0.72 + n2 * 0.32;
          if (lat > 0.78 - n2 * 0.1) {
            rgb = mixRgb([196, 218, 232], [235, 244, 250], n2);
            bump = 158 + n2 * 28;
            rough = 150;
          } else if (island < 0.57) {
            const d = island / 0.57;
            rgb = mixRgb([8, 42, 66], [30, 122, 146], Math.pow(d, 2.0));
            bump = 110;
            rough = 68 + n2 * 20;
          } else {
            const h = Math.min(1, (island - 0.57) / 0.25);
            rgb = mixRgb([44, 86, 78], [148, 122, 104], h);
            bump = 145 + h * 90;
            rough = 205;
          }
          break;
        }
        case 'ice-exo': {
          const ridge = Math.abs(Math.sin((u * 14 + n1 * 3.5) * Math.PI) * Math.cos((v * 9 + n2 * 2.5) * Math.PI));
          rgb = mixRgb([144, 174, 198], [228, 238, 246], n1 * 0.55 + ridge * 0.45);
          if (ridge < 0.12) {
            rgb = mixRgb([96, 118, 142], rgb, ridge / 0.12);
          }
          bump = 120 + ridge * 95 + n2 * 30;
          rough = 105 + ridge * 60;
          break;
        }
        case 'volcanic-exo': {
          const crack = Math.abs(n1 - 0.5);
          const lava = crack < 0.032 ? (1 - crack / 0.032) : 0;
          const rock = mixRgb([42, 34, 34], [108, 80, 68], n2 * 0.8 + n1 * 0.2);
          rgb = mixRgb(rock, [240, 108, 42], lava * 0.92);
          bump = 120 + n2 * 80 - lava * 45;
          rough = 235 - lava * 110;
          break;
        }
        case 'venus': {
          const band = 0.5 + 0.5 * Math.sin((v * 9 + warp * 2.8) * Math.PI);
          rgb = mixRgb([184, 142, 86], [236, 208, 152], band * 0.6 + n1 * 0.4);
          rgb = mixRgb(rgb, [160, 112, 68], Math.max(0, n2 - 0.62) * 1.4);
          bump = 115 + band * 25 + n2 * 25;
          rough = 192;
          break;
        }
        case 'mars': {
          if (lat > 0.87 - n2 * 0.07) {
            rgb = mixRgb([212, 198, 186], [240, 236, 232], n2);
            bump = 165 + n2 * 20;
            rough = 185;
          } else {
            const darkBasalt = Math.max(0, 0.54 - n1) * 1.8;
            rgb = mixRgb([186, 98, 60], [218, 142, 92], n2);
            rgb = mixRgb(rgb, [104, 54, 42], Math.min(0.85, darkBasalt));
            bump = 105 + n1 * 80 + n2 * 55;
            rough = 228 + (n2 - 0.5) * 20;
          }
          break;
        }
        case 'jupiter': {
          const bandCoord = v * 15 + warp * 0.95 + (n2 - 0.5) * 0.14;
          const b1 = 0.5 + 0.5 * Math.sin(bandCoord * Math.PI);
          const b2 = 0.5 + 0.5 * Math.cos(bandCoord * Math.PI * 0.46 + 0.8);
          rgb = mixRgb([164, 118, 84], [234, 218, 194], b1);
          rgb = mixRgb(rgb, [132, 92, 68], b2 * 0.36);
          // Subtle polar slate haze
          if (lat > 0.72) {
            rgb = mixRgb(rgb, [118, 112, 108], Math.min(0.7, (lat - 0.72) * 2.4));
          }
          // Great Red Spot
          const du = (u - 0.32) / 0.078;
          const dv = (v - 0.635) / 0.052;
          const spotDist = du * du + dv * dv;
          if (spotDist < 1.0) {
            const swirl = 0.5 + 0.5 * Math.sin(Math.sqrt(spotDist) * 14);
            const strength = Math.pow(1 - spotDist, 0.7);
            const spotColor = mixRgb([182, 82, 52], [224, 134, 92], swirl * 0.5);
            rgb = mixRgb(rgb, spotColor, strength * 0.9);
          }
          bump = 122 + b1 * 18 + n2 * 16;
          rough = 178;
          break;
        }
        case 'saturn': {
          const band = 0.5 + 0.5 * Math.sin((v * 20 + warp * 0.42) * Math.PI);
          const sub = 0.5 + 0.5 * Math.sin((v * 7 + 0.4) * Math.PI);
          rgb = mixRgb([152, 126, 86], [216, 192, 146], band * 0.65 + sub * 0.35);
          rgb = mixRgb(rgb, [118, 96, 66], Math.max(0, 0.42 - Math.abs(v - 0.34)) * 0.55);
          if (lat > 0.72) {
            rgb = mixRgb(rgb, [112, 106, 88], Math.min(0.8, (lat - 0.72) * 2.6));
          }
          bump = 125 + band * 14;
          rough = 198;
          break;
        }
        case 'uranus': {
          const band = 0.5 + 0.5 * Math.sin((v * 7 + warp * 0.15) * Math.PI);
          rgb = mixRgb([108, 186, 200], [164, 224, 232], band * 0.55 + n1 * 0.3 + lat * 0.2);
          bump = 126 + band * 6;
          rough = 165;
          break;
        }
        case 'neptune': {
          const band = 0.5 + 0.5 * Math.sin((v * 11 + warp * 0.4) * Math.PI);
          rgb = mixRgb([36, 72, 184], [78, 134, 234], band * 0.6 + n1 * 0.3);
          const cirrus = Math.max(0, n2 - 0.72) * 3.1;
          rgb = mixRgb(rgb, [202, 224, 250], Math.min(0.65, cirrus));
          // Great Dark Spot
          const du = (u - 0.62) / 0.065;
          const dv = (v - 0.58) / 0.044;
          const sd = du * du + dv * dv;
          if (sd < 1.0) {
            rgb = mixRgb(rgb, [22, 42, 124], Math.pow(1 - sd, 0.8) * 0.75);
          }
          bump = 124 + band * 12;
          rough = 158;
          break;
        }
        default: {
          rgb = mixRgb([130, 126, 122], [190, 182, 174], n1 * 0.6 + n2 * 0.4);
          bump = 120 + n1 * 60 + n2 * 50;
          rough = 215;
          break;
        }
      }

      // Apply procedural impact craters
      if (craters.length > 0) {
        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          let du = Math.abs(u - cr.u);
          if (du > 0.5) du = 1 - du;
          du *= latCos;
          const dv = v - cr.v;
          const dist = Math.sqrt(du * du + dv * dv);
          if (dist < cr.r * 1.25) {
            const norm = dist / cr.r;
            if (norm < 0.85) {
              const bowl = (1 - (norm / 0.85) ** 2) * cr.d;
              bump -= bowl * 52;
              rgb = [rgb[0] * (1 - bowl * 0.16), rgb[1] * (1 - bowl * 0.16), rgb[2] * (1 - bowl * 0.16)];
            } else {
              const rim = Math.sin(((norm - 0.85) / 0.4) * Math.PI) * cr.d;
              bump += rim * 34;
              rgb = [rgb[0] + rim * 18, rgb[1] + rim * 18, rgb[2] + rim * 18];
            }
          }
        }
      }

      colorImg.data[idx] = clampByte(rgb[0]);
      colorImg.data[idx + 1] = clampByte(rgb[1]);
      colorImg.data[idx + 2] = clampByte(rgb[2]);
      colorImg.data[idx + 3] = 255;

      const bVal = clampByte(bump);
      bumpImg.data[idx] = bVal;
      bumpImg.data[idx + 1] = bVal;
      bumpImg.data[idx + 2] = bVal;
      bumpImg.data[idx + 3] = 255;

      const rVal = clampByte(rough);
      roughImg.data[idx] = rVal;
      roughImg.data[idx + 1] = rVal;
      roughImg.data[idx + 2] = rVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    bumpMap: finalizeTexture(bumpCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
  };
}

/**
 * Generates translucent swirling cloud deck CanvasTexture.
 */
export function createCloudTexture(seedKey: string, tintHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);

  const seed = styleSeed('earth', `cloud:${seedKey}`);
  const fbm = createNoise2D(seed);
  const fbm2 = createNoise2D(seed ^ 0x517cc1b7);
  const col = new THREE.Color(tintHex);
  const cr = clampByte(col.r * 255);
  const cg = clampByte(col.g * 255);
  const cb = clampByte(col.b * 255);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 4;
      const swirl = fbm(u + 0.11, v, 4, 5);
      const density = fbm2(u + swirl * 0.12, v, 5, 6);
      const alpha = Math.max(0, Math.min(1, (density - 0.5) * 3.1));
      img.data[idx] = cr;
      img.data[idx + 1] = cg;
      img.data[idx + 2] = cb;
      img.data[idx + 3] = clampByte(alpha * 220);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, maxAnisotropy);
}

/**
 * Generates radial planetary ring CanvasTexture (alpha & color variation across X = inner..outer).
 */
export function createRingTexture(spec: RingSpec, maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 8;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(42019);

  const c0 = new THREE.Color(spec.palette[0]);
  const c1 = new THREE.Color(spec.palette[1]);
  const c2 = new THREE.Color(spec.palette[2]);
  const c3 = new THREE.Color(spec.palette[3]);
  const tmp = new THREE.Color();

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    let density = Math.sin(t * Math.PI);
    // Fine concentric ringlets
    density *= 0.65 + 0.35 * Math.sin(t * 95) * Math.cos(t * 37);
    density *= 0.8 + 0.2 * rng();

    // Cassini-style major gap & Encke narrow gap
    if (t > 0.58 && t < 0.65) {
      density *= 0.08;
    } else if (t > 0.84 && t < 0.862) {
      density *= 0.18;
    } else if (t < 0.12) {
      density *= t / 0.12;
    } else if (t > 0.92) {
      density *= (1 - t) / 0.08;
    }

    if (t < 0.3) {
      tmp.copy(c3).lerp(c0, t / 0.3);
    } else if (t < 0.58) {
      tmp.copy(c0).lerp(c2, (t - 0.3) / 0.28);
    } else if (t < 0.82) {
      tmp.copy(c1).lerp(c0, (t - 0.58) / 0.24);
    } else {
      tmp.copy(c0).lerp(c3, (t - 0.82) / 0.18);
    }

    const r = clampByte(tmp.r * 255);
    const g = clampByte(tmp.g * 255);
    const b = clampByte(tmp.b * 255);
    const a = Math.max(0, Math.min(1, density * spec.opacity));
    ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, height);
  }

  return finalizeTexture(
    canvas,
    true,
    maxAnisotropy,
    THREE.ClampToEdgeWrapping,
    THREE.RepeatWrapping,
  );
}

/**
 * Generates a horological degree-graduated brass ecliptic ring texture.
 */
export function createEclipticDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 2048;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  // Subtle brushed dark bronze backing strip
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, 'rgba(30, 26, 20, 0.05)');
  grad.addColorStop(0.18, 'rgba(28, 24, 20, 0.72)');
  grad.addColorStop(0.5, 'rgba(42, 34, 24, 0.82)');
  grad.addColorStop(0.82, 'rgba(28, 24, 20, 0.72)');
  grad.addColorStop(1, 'rgba(30, 26, 20, 0.05)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Hairline inner & outer brass rules
  ctx.fillStyle = 'rgba(218, 174, 92, 0.72)';
  ctx.fillRect(0, 14, width, 2);
  ctx.fillRect(0, height - 16, width, 2);
  ctx.fillStyle = 'rgba(218, 174, 92, 0.28)';
  ctx.fillRect(0, 24, width, 1);
  ctx.fillRect(0, height - 25, width, 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let deg = 0; deg < 360; deg += 2) {
    const x = (deg / 360) * width;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 10 === 0;

    if (isMajor) {
      ctx.fillStyle = 'rgba(235, 195, 114, 0.92)';
      ctx.fillRect(x - 1, 14, 2, 26);
      ctx.fillRect(x - 1, height - 40, 2, 26);
      ctx.font = '600 22px "IBM Plex Mono", monospace';
      ctx.fillText(`${deg}°`, x, height * 0.5);
    } else if (isMid) {
      ctx.fillStyle = 'rgba(212, 170, 96, 0.65)';
      ctx.fillRect(x - 0.75, 16, 1.5, 16);
      ctx.fillRect(x - 0.75, height - 32, 1.5, 16);
    } else {
      ctx.fillStyle = 'rgba(188, 152, 88, 0.36)';
      ctx.fillRect(x - 0.5, 18, 1, 9);
      ctx.fillRect(x - 0.5, height - 27, 1, 9);
    }
  }

  return finalizeTexture(
    canvas,
    true,
    maxAnisotropy,
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );
}

/**
 * Generates a soft circular radial sprite texture for starfield points & coronas.
 */
export function createRadialGlowTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 246, 224, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 220, 160, 0.25)');
  grad.addColorStop(1.0, 'rgba(255, 180, 110, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft crisp circular dot for star points.
 */
export function createStarPointTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
