import * as THREE from 'three';
import { FUEL_SPECS } from './storage';
import { FuelType } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, aniso);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function finalizeLinearTexture(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, aniso);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

// Fast deterministic pseudo-random for crisp repeatable PBR maps
function hash2(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const _texCache = new Map<string, THREE.CanvasTexture>();

export function createAsphaltTexture(aniso: number, repeatX = 12, repeatY = 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#2a2e36';
  ctx.fillRect(0, 0, 512, 512);

  // Fine mineral aggregate stones & dark bitumen binder
  for (let i = 0; i < 22000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2.4;
    const r = Math.random();
    const v = r > 0.92 ? 78 + Math.floor(Math.random() * 38) : 28 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, s, s);
  }

  // Faint asphalt patch repairs
  for (let p = 0; p < 3; p++) {
    const px = 40 + hash2(p * 11.3) * 380;
    const py = 40 + hash2(p * 27.1) * 380;
    const pw = 65 + hash2(p * 5.7) * 85;
    const ph = 42 + hash2(p * 9.3) * 58;
    ctx.fillStyle = 'rgba(20, 23, 28, 0.24)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
  }

  // Subtle longitudinal tire wear bands & oil sheen
  const wear = ctx.createLinearGradient(0, 0, 0, 512);
  wear.addColorStop(0, 'rgba(14,16,20,0.28)');
  wear.addColorStop(0.22, 'rgba(55,60,68,0.12)');
  wear.addColorStop(0.32, 'rgba(0,0,0,0)');
  wear.addColorStop(0.5, 'rgba(12,14,18,0.24)');
  wear.addColorStop(0.68, 'rgba(0,0,0,0)');
  wear.addColorStop(0.78, 'rgba(55,60,68,0.12)');
  wear.addColorStop(1, 'rgba(14,16,20,0.28)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, 512, 512);

  // Thin weathered tar cracks
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.42)';
  ctx.lineWidth = 1.6;
  for (let k = 0; k < 4; k++) {
    let cx = hash2(k * 19.2) * 512;
    let cy = hash2(k * 7.4) * 512;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (Math.random() - 0.5) * 34;
      cy += (Math.random() - 0.3) * 28;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  return finalizeTexture(c, aniso, repeatX, repeatY);
}

export function createAsphaltBumpTexture(aniso: number, repeatX = 12, repeatY = 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2.2;
    const v = 50 + Math.floor(Math.random() * 165);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, s, s);
  }
  return finalizeLinearTexture(c, aniso, repeatX, repeatY);
}

export function createForecourtConcreteTexture(aniso: number, repeatX = 7, repeatY = 5): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#8c929a';
  ctx.fillRect(0, 0, 512, 512);

  // Per-slab slight tone variation (4 slabs per tile)
  const slabTones = ['#8f959d', '#868c94', '#899097', '#92979e'];
  for (let sy = 0; sy < 2; sy++) {
    for (let sx = 0; sx < 2; sx++) {
      ctx.fillStyle = slabTones[sy * 2 + sx];
      ctx.fillRect(sx * 256, sy * 256, 256, 256);
    }
  }

  // Brushed trowel texture & concrete aggregate grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 108 + Math.floor(Math.random() * 56);
    ctx.fillStyle = `rgba(${v},${v},${v - 2},0.42)`;
    ctx.fillRect(x, y, 2, 1.5);
  }

  // Subtle horizontal broom lines
  for (let y = 0; y < 512; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(0, y, 512, 1);
  }

  // Expansion joint grid with chamfered dark groove & bright lip
  ctx.strokeStyle = 'rgba(42, 46, 54, 0.62)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, 507, 507);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(220, 224, 228, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(259, 0);
  ctx.lineTo(259, 512);
  ctx.moveTo(0, 259);
  ctx.lineTo(512, 259);
  ctx.stroke();

  // Oil / fuel drip stains
  const stains = [
    [130, 310, 56, 0.16],
    [388, 138, 42, 0.12],
    [296, 398, 48, 0.1],
  ];
  for (const [gx, gy, r, a] of stains) {
    const g = ctx.createRadialGradient(gx, gy, 5, gx, gy, r);
    g.addColorStop(0, `rgba(42, 38, 34, ${a})`);
    g.addColorStop(0.55, `rgba(55, 52, 46, ${a * 0.45})`);
    g.addColorStop(1, 'rgba(55, 52, 48, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }

  // Hairline concrete crack
  ctx.strokeStyle = 'rgba(48, 52, 58, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(46, 80);
  ctx.lineTo(84, 118);
  ctx.lineTo(106, 132);
  ctx.lineTo(148, 174);
  ctx.stroke();

  return finalizeTexture(c, aniso, repeatX, repeatY);
}

export function createConcreteBumpTexture(aniso: number, repeatX = 7, repeatY = 5): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 90 + Math.floor(Math.random() * 90);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Deep expansion joint grooves
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 506);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  return finalizeLinearTexture(c, aniso, repeatX, repeatY);
}

export function createPavingBlockTexture(aniso: number, repeatX = 12, repeatY = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#5f6368';
  ctx.fillRect(0, 0, 512, 512);

  const brickW = 64;
  const brickH = 32;
  for (let row = 0; row < 512 / brickH; row++) {
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let col = -1; col < 512 / brickW + 1; col++) {
      const x = col * brickW + offset;
      const y = row * brickH;
      const shade = 140 + Math.floor(hash2(row * 31.7 + col * 17.3) * 38);
      const warm = Math.floor(hash2(row * 9.1 + col * 43.2) * 14);
      ctx.fillStyle = `rgb(${shade + warm},${shade + 2},${shade - warm * 0.4})`;
      ctx.fillRect(x + 2, y + 2, brickW - 4, brickH - 4);
      // Top bevel highlight
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 2, y + 2, brickW - 4, 3);
      // Bottom shade lip
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(x + 2, y + brickH - 5, brickW - 4, 3);
    }
  }
  // Fine sand grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 90 + Math.floor(Math.random() * 90);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.fillRect(x, y, 2, 2);
  }
  return finalizeTexture(c, aniso, repeatX, repeatY);
}

export function createPavingBlockBumpTexture(aniso: number, repeatX = 12, repeatY = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1f1f1f';
  ctx.fillRect(0, 0, 512, 512);
  const brickW = 64;
  const brickH = 32;
  for (let row = 0; row < 512 / brickH; row++) {
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let col = -1; col < 512 / brickW + 1; col++) {
      const x = col * brickW + offset;
      const y = row * brickH;
      const h = 195 + Math.floor(hash2(row * 13.7 + col * 29.1) * 40);
      ctx.fillStyle = `rgb(${h},${h},${h})`;
      ctx.fillRect(x + 2.5, y + 2.5, brickW - 5, brickH - 5);
    }
  }
  return finalizeLinearTexture(c, aniso, repeatX, repeatY);
}

export function createGrassTexture(aniso: number, repeatX = 18, repeatY = 18): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#4a7a3a';
  ctx.fillRect(0, 0, 512, 512);

  // Broad organic soil/sunlight tonal patches
  for (let p = 0; p < 22; p++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const pr = 28 + Math.random() * 58;
    const warm = Math.random() > 0.45;
    const g = ctx.createRadialGradient(px, py, 6, px, py, pr);
    g.addColorStop(0, warm ? 'rgba(110, 140, 58, 0.28)' : 'rgba(42, 74, 34, 0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // Dense individual grass blades
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const h = 3 + Math.random() * 8;
    const g = 92 + Math.floor(Math.random() * 68);
    const r = 52 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgb(${r},${g},${34 + Math.floor(Math.random() * 30)})`;
    ctx.fillRect(x, y, 1.8, h);
  }

  // Tiny tropical wildflowers / dry twigs flecks
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(234,179,8,0.38)' : 'rgba(120,96,64,0.4)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(c, aniso, repeatX, repeatY);
}

export function createGrassBumpTexture(aniso: number, repeatX = 18, repeatY = 18): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 50 + Math.floor(Math.random() * 195);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 4 + Math.random() * 5);
  }
  return finalizeLinearTexture(c, aniso, repeatX, repeatY);
}

export function createStuccoWallTexture(hexColor: number, aniso: number, repeatX = 2, repeatY = 1.5): THREE.CanvasTexture {
  const key = `stucco_${hexColor}_${repeatX}_${repeatY}`;
  const hit = _texCache.get(key);
  if (hit) return hit;

  const [c, ctx] = makeCanvas(256, 256);
  const col = new THREE.Color(hexColor);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);
  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle plaster troweling mottles
  for (let i = 0; i < 24; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    const pr = 18 + Math.random() * 34;
    const dark = Math.random() > 0.5;
    const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // Fine sand plaster grit
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const delta = Math.floor((Math.random() - 0.5) * 24);
    ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, r0 + delta))},${Math.min(255, Math.max(0, g0 + delta))},${Math.min(255, Math.max(0, b0 + delta))},0.55)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Tropical rain dampening near the bottom edge
  const damp = ctx.createLinearGradient(0, 195, 0, 256);
  damp.addColorStop(0, 'rgba(0,0,0,0)');
  damp.addColorStop(1, 'rgba(28, 30, 24, 0.16)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, 195, 256, 61);

  const tex = finalizeTexture(c, aniso, repeatX, repeatY);
  _texCache.set(key, tex);
  return tex;
}

export function createStuccoBumpTexture(aniso: number, repeatX = 2, repeatY = 1.5): THREE.CanvasTexture {
  const key = `stucco_bump_${repeatX}_${repeatY}`;
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 78 + Math.floor(Math.random() * 110);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = finalizeLinearTexture(c, aniso, repeatX, repeatY);
  _texCache.set(key, tex);
  return tex;
}

export function createCeramicTileTexture(hexColor: number, aniso: number, repeatX = 3, repeatY = 2): THREE.CanvasTexture {
  const key = `tile_${hexColor}_${repeatX}_${repeatY}`;
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  const col = new THREE.Color(hexColor);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);
  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, 256, 256);

  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const d = Math.floor((hash2(x * 0.3 + y * 1.7) - 0.5) * 14);
      ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r0 + d))},${Math.min(255, Math.max(0, g0 + d))},${Math.min(255, Math.max(0, b0 + d))})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y + 1.5, step - 3, step - 3);
    }
  }
  const tex = finalizeTexture(c, aniso, repeatX, repeatY);
  _texCache.set(key, tex);
  return tex;
}

export function createCeramicTileBumpTexture(aniso: number, repeatX = 3, repeatY = 2): THREE.CanvasTexture {
  const key = `tile_bump_${repeatX}_${repeatY}`;
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e5e5e5';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#303030';
  ctx.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      ctx.strokeRect(x + 1, y + 1, 62, 62);
    }
  }
  const tex = finalizeLinearTexture(c, aniso, repeatX, repeatY);
  _texCache.set(key, tex);
  return tex;
}

export function createWoodPlankTexture(hexColor: number, aniso: number): THREE.CanvasTexture {
  const key = `wood_${hexColor}`;
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  const col = new THREE.Color(hexColor);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);
  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.25) * 8 + (Math.random() - 0.5) * 16;
    ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, r0 + wave))},${Math.min(255, Math.max(0, g0 + wave))},${Math.min(255, Math.max(0, b0 + wave * 0.7))},0.55)`;
    ctx.fillRect(0, y, 256, 2);
  }
  // Plank seams
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 3, 256);

  const tex = finalizeTexture(c, aniso);
  _texCache.set(key, tex);
  return tex;
}

export function createWoodBumpTexture(aniso: number): THREE.CanvasTexture {
  const key = 'wood_bump';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 110 + Math.floor(Math.sin(y * 0.35) * 28 + Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.fillStyle = '#202020';
  for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 3, 256);
  const tex = finalizeLinearTexture(c, aniso);
  _texCache.set(key, tex);
  return tex;
}

export function createPalmBarkTexture(aniso: number): THREE.CanvasTexture {
  const key = 'palm_bark';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#6f5236';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 14) {
    ctx.fillStyle = '#4a3520';
    ctx.fillRect(0, y, 128, 4);
    ctx.fillStyle = '#8b6a48';
    ctx.fillRect(0, y + 4, 128, 3);
  }
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 2, 5);
  }
  const tex = finalizeTexture(c, aniso, 1, 2);
  _texCache.set(key, tex);
  return tex;
}

export function createPalmBarkBumpTexture(aniso: number): THREE.CanvasTexture {
  const key = 'palm_bark_bump';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 14) {
    ctx.fillStyle = '#252525';
    ctx.fillRect(0, y, 128, 5);
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, y + 5, 128, 5);
  }
  const tex = finalizeLinearTexture(c, aniso, 1, 2);
  _texCache.set(key, tex);
  return tex;
}

export function createBrushedMetalBumpTexture(aniso: number): THREE.CanvasTexture {
  const key = 'metal_brushed_bump';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 108 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = finalizeLinearTexture(c, aniso, 2, 2);
  _texCache.set(key, tex);
  return tex;
}

export function createPertaminoFasciaTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  ctx.fillStyle = '#e11d2a';
  ctx.fillRect(0, 0, 1024, 256);

  // Subtle brushed aluminum vertical panel seams for realism
  for (let x = 0; x < 1024; x += 128) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 0, 2, 256);
  }

  ctx.fillStyle = '#0f4c9c';
  ctx.fillRect(0, 198, 1024, 34);
  ctx.fillStyle = '#6db33f';
  ctx.fillRect(0, 232, 1024, 24);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.lineTo(1024, 44);
  ctx.lineTo(1024, 184);
  ctx.lineTo(0, 184);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.translate(145, 114);
  ctx.fillStyle = '#0f4c9c';
  ctx.beginPath();
  ctx.moveTo(-48, 36);
  ctx.lineTo(-18, -36);
  ctx.lineTo(10, -36);
  ctx.lineTo(-20, 36);
  ctx.fill();
  ctx.fillStyle = '#6db33f';
  ctx.beginPath();
  ctx.moveTo(-12, 36);
  ctx.lineTo(18, -36);
  ctx.lineTo(44, -36);
  ctx.lineTo(14, 36);
  ctx.fill();
  ctx.fillStyle = '#e11d2a';
  ctx.beginPath();
  ctx.moveTo(22, 36);
  ctx.lineTo(42, -12);
  ctx.lineTo(68, -12);
  ctx.lineTo(48, 36);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#0f2b5c';
  ctx.font = '800 84px Outfit, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('PERTAMINO', 240, 118);

  ctx.fillStyle = '#e11d2a';
  ctx.font = '700 28px Plus Jakarta Sans, sans-serif';
  ctx.fillText('PASTI PAS!', 790, 118);

  return finalizeTexture(c, aniso);
}

export function createSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
  aniso: number,
  w = 512,
  h = 192,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, h - 24, w, 24);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 10);

  // Subtle metallic vignette sheen
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = fg;
  ctx.font = `800 ${Math.floor(h * 0.34)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, h * 0.42);

  if (subtitle) {
    ctx.globalAlpha = 0.88;
    ctx.font = `600 ${Math.floor(h * 0.14)}px Plus Jakarta Sans, sans-serif`;
    ctx.fillText(subtitle, w / 2, h * 0.72);
    ctx.globalAlpha = 1;
  }

  return finalizeTexture(c, aniso);
}

export function createAlfaminoFasciaTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 220);
  ctx.fillStyle = '#d92128';
  ctx.fillRect(0, 0, 1024, 130);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 130, 1024, 28);
  ctx.fillStyle = '#0f4c9c';
  ctx.fillRect(0, 158, 1024, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 94px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Alfamino', 512, 72);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px Plus Jakarta Sans, sans-serif';
  ctx.fillText('MINIMARKET · MINUMAN DINGIN · ATM · KOPI', 512, 190);
  return finalizeTexture(c, aniso);
}

export function createTankPadTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#737982';
  ctx.fillRect(0, 0, 512, 256);

  // Gritty concrete base grain
  for (let i = 0; i < 6000; i++) {
    const v = 90 + Math.floor(Math.random() * 65);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 512, 256);
  ctx.rect(20, 20, 472, 216);
  ctx.clip('evenodd');
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#1f2937';
  for (let i = -256; i < 768; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 22, 0);
    ctx.lineTo(i + 150, 256);
    ctx.lineTo(i + 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '700 24px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AREA BONGKAR BBM', 256, 56);
  ctx.fillStyle = '#fde047';
  ctx.font = '600 18px Plus Jakarta Sans, sans-serif';
  ctx.fillText('DILARANG MEROKOK · MATIKAN MESIN', 256, 214);

  return finalizeTexture(c, aniso);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.52)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCurbStripeTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(128, 0, 128, 64);
  // Paint chip & tire scuff texture
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 2, 2);
  }
  return finalizeTexture(c, aniso, 4, 1);
}

export function createBuildingFacadeTexture(
  baseHex: string,
  litHex: string,
  cols: number,
  rows: number,
  aniso: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical curtain-wall sheen gradient
  const sheen = ctx.createLinearGradient(0, 0, 512, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.1)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  const cellW = 512 / cols;
  const cellH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const lit = Math.random() < 0.42;
      const gx = col * cellW + cellW * 0.14;
      const gy = r * cellH + cellH * 0.18;
      const gw = cellW * 0.72;
      const gh = cellH * 0.64;
      ctx.fillStyle = lit ? litHex : '#141e30';
      ctx.globalAlpha = lit ? 0.68 + Math.random() * 0.26 : 0.82;
      ctx.fillRect(gx, gy, gw, gh);
      // Diagonal sky reflection stripe inside unlit window glass
      if (!lit) {
        ctx.fillStyle = 'rgba(148, 197, 255, 0.18)';
        ctx.fillRect(gx + 2, gy + 2, gw * 0.35, gh - 4);
      }
    }
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, r * cellH, 512, 5);
  }
  ctx.globalAlpha = 1;
  return finalizeTexture(c, aniso);
}

export function createBuildingFacadeBumpTexture(cols: number, rows: number, aniso: number): THREE.CanvasTexture {
  const key = `facade_bump_${cols}_${rows}`;
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, 512, 512);
  const cellW = 512 / cols;
  const cellH = 512 / rows;
  ctx.fillStyle = '#2a2a2a';
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillRect(col * cellW + cellW * 0.14, r * cellH + cellH * 0.18, cellW * 0.72, cellH * 0.64);
    }
  }
  const tex = finalizeLinearTexture(c, aniso);
  _texCache.set(key, tex);
  return tex;
}

export function createGentengRoofTexture(baseHex: string, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 22) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y, 256, 4);
    for (let x = y % 44 === 0 ? 0 : 12; x < 256; x += 24) {
      // Subtle warm/weathered tile variance
      const dark = hash2(x * 1.9 + y * 3.1) > 0.5;
      ctx.fillStyle = dark ? 'rgba(0,0,0,0.1)' : 'rgba(255,235,200,0.09)';
      ctx.fillRect(x, y + 4, 20, 17);
      // Curved highlight ridge
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 4, y + 5, 10, 13);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(x + 19, y + 4, 4, 18);
    }
  }
  return finalizeTexture(c, aniso, 3, 2);
}

export function createGentengRoofBumpTexture(aniso: number): THREE.CanvasTexture {
  const key = 'genteng_bump';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 22) {
    for (let x = y % 44 === 0 ? 0 : 12; x < 256; x += 24) {
      const grad = ctx.createLinearGradient(x, 0, x + 22, 0);
      grad.addColorStop(0, '#202020');
      grad.addColorStop(0.5, '#f0f0f0');
      grad.addColorStop(1, '#202020');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y + 3, 22, 18);
    }
  }
  const tex = finalizeLinearTexture(c, aniso, 3, 2);
  _texCache.set(key, tex);
  return tex;
}

export class LiveDispenserDisplay {
  public readonly texture: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor(aniso: number) {
    [this.canvas, this.ctx] = makeCanvas(256, 192);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.max(1, aniso);
    this.update('pertalight', 0, 0, 11000, 'SIAP');
  }

  public update(
    fuel: FuelType,
    liters: number,
    rupiah: number,
    pricePerLiter: number,
    statusText: string,
  ): void {
    const key = `${fuel}|${liters.toFixed(1)}|${Math.round(rupiah)}|${pricePerLiter}|${statusText}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#09121e';
    ctx.fillRect(0, 0, 256, 192);

    if (statusText === 'RUSAK') {
      ctx.fillStyle = '#240b0e';
      ctx.fillRect(0, 0, 256, 192);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(8, 8, 240, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('MESIN RUSAK', 18, 25);
      ctx.textAlign = 'right';
      ctx.font = '700 14px JetBrains Mono, monospace';
      ctx.fillText('ERR', 238, 25);

      ctx.fillStyle = '#f87171';
      ctx.font = '700 34px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('-- . --', 128, 92);

      ctx.fillStyle = '#fde68a';
      ctx.font = '700 15px Plus Jakarta Sans, sans-serif';
      ctx.fillText('PERLU PERBAIKAN', 128, 134);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px Plus Jakarta Sans, sans-serif';
      ctx.fillText('INTERAKSI UNTUK SERVIS', 128, 168);

      this.texture.needsUpdate = true;
      return;
    }

    const spec = FUEL_SPECS[fuel];
    ctx.fillStyle = spec.color;
    ctx.fillRect(8, 8, 240, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px Outfit, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.label.toUpperCase(), 18, 24);
    ctx.textAlign = 'right';
    ctx.font = '700 14px JetBrains Mono, monospace';
    ctx.fillText(statusText, 238, 24);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TOTAL (Rp)', 16, 58);
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 32px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(rupiah).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'), 240, 86);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('VOLUME (L)', 16, 118);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 28px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(liters.toFixed(2), 240, 140);

    ctx.fillStyle = '#334155';
    ctx.fillRect(10, 158, 236, 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('Rp/L', 16, 175);
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(pricePerLiter).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'), 240, 175);

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export class LivePriceTotem {
  public readonly texture: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lastKey = '';

  constructor(aniso: number) {
    [this.canvas, this.ctx] = makeCanvas(384, 512);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.max(1, aniso);
    this.update({ pertalight: 11000, pertamaxx: 13400, dex: 14200 }, 1, 3.0);
  }

  public update(prices: Record<FuelType, number>, level: number, reputation: number): void {
    const key = `${prices.pertalight}|${prices.pertamaxx}|${prices.dex}|${level}|${reputation.toFixed(1)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.fillStyle = '#0f2b5c';
    ctx.fillRect(0, 0, 384, 512);

    ctx.fillStyle = '#e11d2a';
    ctx.fillRect(0, 0, 384, 118);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 50px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PERTAMINO', 192, 54);
    ctx.fillStyle = '#fde047';
    ctx.font = '700 22px Plus Jakarta Sans, sans-serif';
    ctx.fillText(`SPBU ${level} · ★ ${reputation.toFixed(1)}`, 192, 94);

    const rows: { id: FuelType; name: string; color: string; led: string; y: number }[] = [
      { id: 'pertalight', name: 'PERTALIGHT', color: '#16a34a', led: '#86efac', y: 148 },
      { id: 'pertamaxx', name: 'PERTAMAXX', color: '#2563eb', led: '#93c5fd', y: 266 },
      { id: 'dex', name: 'PERTA. DEX', color: '#ca8a04', led: '#fde047', y: 384 },
    ];
    for (const r of rows) {
      ctx.fillStyle = r.color;
      ctx.fillRect(20, r.y, 344, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 21px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.name, 34, r.y + 18);

      ctx.fillStyle = '#090f1a';
      ctx.fillRect(20, r.y + 34, 344, 62);
      ctx.fillStyle = r.led;
      ctx.font = '700 40px JetBrains Mono, monospace';
      ctx.textAlign = 'right';
      const p = Math.round(prices[r.id]).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      ctx.fillText(`Rp${p}`, 348, r.y + 66);
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export function createCloudTexture(): THREE.CanvasTexture {
  const key = 'cloud_soft';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);

  const puffs = [
    [68, 74, 42],
    [106, 56, 52],
    [152, 62, 48],
    [192, 78, 36],
    [128, 76, 44],
  ];
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x, y - 6, r * 0.15, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.55, 'rgba(241,245,249,0.58)');
    g.addColorStop(1, 'rgba(226,232,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _texCache.set(key, tex);
  return tex;
}

export function createLeafBladeTexture(aniso: number): THREE.CanvasTexture {
  const key = 'palm_leaf_blade';
  const hit = _texCache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);

  // Central woody midrib
  ctx.strokeStyle = '#5c7c2c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(64, 254);
  ctx.lineTo(64, 14);
  ctx.stroke();

  // Individual feathery pinnate leaflets fanning outward
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const y = 242 - t * 222;
    const spread = Math.sin(t * Math.PI * 0.92) * 56 + 6;
    const shade = 92 + Math.floor(t * 42);
    ctx.fillStyle = `rgb(${44 + Math.floor(t * 22)}, ${shade}, 34)`;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.quadraticCurveTo(64 + s * spread * 0.55, y - 6, 64 + s * spread, y - 15);
      ctx.quadraticCurveTo(64 + s * spread * 0.5, y - 1, 64, y + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = finalizeTexture(c, aniso);
  _texCache.set(key, tex);
  return tex;
}

export function createCardboardTexture(aniso: number, variant = 0): THREE.CanvasTexture {
  const key = `cardboard_${variant}`;
  const hit = _texCache.get(key);
  if (hit) return hit;

  const [c, ctx] = makeCanvas(256, 256);
  const tones = ['#b68952', '#a87d4a', '#be9562'];
  ctx.fillStyle = tones[variant % tones.length];
  ctx.fillRect(0, 0, 256, 256);

  // Subtle corrugated horizontal fiber grain
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(84, 52, 22, 0.08)' : 'rgba(255, 232, 198, 0.05)';
    ctx.fillRect(0, y, 256, 2);
  }
  // Light weathered speckling & dirt edge shading
  const seedBase = 710 + variant * 37;
  for (let i = 0; i < 420; i++) {
    const x = hash2(seedBase + i * 3.1) * 256;
    const y = hash2(seedBase + i * 3.1 + 1.7) * 256;
    const sz = 1 + hash2(seedBase + i * 3.1 + 2.9) * 3;
    ctx.fillStyle = hash2(seedBase + i * 4.3) > 0.5 ? 'rgba(72,44,18,0.09)' : 'rgba(235,204,158,0.08)';
    ctx.fillRect(x, y, sz, sz);
  }
  // Subtle box crease shadows at edges
  ctx.strokeStyle = 'rgba(60, 35, 12, 0.32)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 250);

  // Packing tape strip down center
  ctx.fillStyle = 'rgba(218, 190, 134, 0.72)';
  ctx.fillRect(108, 0, 40, 256);
  ctx.strokeStyle = 'rgba(130, 96, 48, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(108, 0, 40, 256);

  // Shipping label & parody stamp
  const labels = ['OLI MESIN', 'KARDUS', 'LOGISTIK', 'SPAREPART'];
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(22, 54, 72, 46);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(28, 66, 60, 4);
  ctx.fillRect(28, 76, 44, 3);
  ctx.fillRect(28, 84, 52, 6);

  ctx.strokeStyle = 'rgba(127, 29, 29, 0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(160, 166, 78, 34);
  ctx.fillStyle = 'rgba(127, 29, 29, 0.72)';
  ctx.font = '800 12px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labels[variant % labels.length], 199, 183);

  const tex = finalizeTexture(c, aniso);
  _texCache.set(key, tex);
  return tex;
}
