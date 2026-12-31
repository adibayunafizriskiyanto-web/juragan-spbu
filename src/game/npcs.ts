import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapAtmosphereMode } from './customMap';

export type NpcAnimState = 'idle' | 'walk' | 'wave' | 'fuel' | 'hold';

export interface CharacterRig {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  bodyGroup: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  updateWalk(speed: number, time: number, dt?: number): void;
  setAnimState?(state: NpcAnimState, dt?: number): void;
}

export interface NpcSpec {
  name: string;
  g: 'm' | 'f';
  h: number;
  top: number;
  bot: number;
  shoe: number;
  sole?: number;
  hair: 'curly' | 'long' | 'bun' | 'hijab';
  b: 'pants' | 'cargo' | 'shorts' | 'skirt' | 'long' | 'dress';
  bk?: 'cloth' | 'denim';
  t: 'tee' | 'uniform' | 'jersey' | 'hoodie' | 'stripes' | 'cardigan';
  sleeve?: 'short' | 'long' | 'puff';
  print?: string;
  ink?: string;
  stripe?: number;
  tie?: number;
  bow?: number;
  glasses?: number;
  backpack?: number;
  bag?: number;
  rabbit?: number;
  clip?: number;
  tier?: number;
  wide?: number;
  fat?: number;
  sock?: number;
  mouth?: 'smile' | 'pout';
  skin?: number;
  kid?: number;
  cap?: number;
  badge?: number;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------- Deterministic PRNG + Procedural noise & PBR textures ----------
let _seed = 7;
const rnd = () => {
  _seed = (_seed * 16807) % 2147483647;
  return _seed / 2147483647;
};
const resetSeed = (s = 7) => {
  _seed = s;
};

function makeVNoise(n: number) {
  const g = Array.from({ length: n * n }, () => rnd());
  const s = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = u * n;
    const y = v * n;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const a = s(x - i);
    const b = s(y - j);
    const at = (p: number, q: number) => g[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
      (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  };
}

function makeCanvasTex(
  size: number,
  fn: (u: number, v: number, i: number, j: number) => number,
  srgb = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = (j * size + i) * 4;
      const v = Math.max(0, Math.min(255, fn(i / size, j / size, i, j) * 255));
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface TextureSet {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
}

type TextureKind = 'cloth' | 'denim' | 'skin' | 'hair';

let _texBank: Record<TextureKind, TextureSet> | null = null;
function getTextures(): Record<TextureKind, TextureSet> {
  if (_texBank) return _texBank;
  resetSeed(13);
  const n1 = makeVNoise(8);
  const n2 = makeVNoise(48);
  const fbm = (u: number, v: number) => n1(u, v) * 0.65 + n2(u, v) * 0.35;
  _texBank = {
    cloth: {
      map: makeCanvasTex(128, (u, v, i, j) => 0.9 + 0.1 * fbm(u, v) - ((i + j) % 3 ? 0 : 0.03), true),
      bump: makeCanvasTex(128, (_u, _v, i, j) => (i % 3 ? 0.6 : 0.3) + (j % 3 ? 0.3 : 0)),
      rough: makeCanvasTex(128, (u, v) => 0.8 + 0.2 * n2(u, v)),
    },
    denim: {
      map: makeCanvasTex(128, (u, v, i, j) => 0.68 + 0.3 * fbm(u, v) + ((i + j * 2) % 5 ? 0 : 0.14), true),
      bump: makeCanvasTex(128, (_u, _v, i, j) => ((i + j * 2) % 5) / 5),
      rough: makeCanvasTex(128, (u, v) => 0.75 + 0.25 * n2(u, v)),
    },
    skin: {
      map: makeCanvasTex(128, (u, v) => 0.95 + 0.05 * n2(u, v), true),
      bump: makeCanvasTex(128, (u, v) => n2(u * 2, v * 2)),
      rough: makeCanvasTex(128, (u, v) => 0.85 + 0.15 * n1(u, v)),
    },
    hair: {
      map: makeCanvasTex(128, (u, v) => 0.75 + 0.25 * n2(u, v * 0.12), true),
      bump: makeCanvasTex(128, (u, v) => n2(u, v * 0.1)),
      rough: makeCanvasTex(128, (u, v) => 0.7 + 0.3 * n2(u, v * 0.2)),
    },
  };
  return _texBank;
}

// ---------- Fresnel rim + skin subsurface scattering shader patch ----------
const _rimColor = { value: new THREE.Color(0xbfd4ff) };
export function syncNpcAtmosphere(mode: MapAtmosphereMode): void {
  if (mode === 'Senja biru') {
    _rimColor.value.setHex(0x6d9eff);
  } else if (mode === 'Sore') {
    _rimColor.value.setHex(0xffcb96);
  } else if (mode === 'Mendung') {
    _rimColor.value.setHex(0xaec2da);
  } else {
    _rimColor.value.setHex(0xd6e8ff);
  }
}

function patchNpcMaterial<T extends THREE.MeshStandardMaterial>(m: T, rim: number, sss: boolean): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uRimC = _rimColor;
    s.fragmentShader =
      'uniform vec3 uRimC;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float ndvNpc = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight += uRimC * pow(1.0 - ndvNpc, 3.0) * ${rim.toFixed(3)};
        ${
          sss
            ? 'outgoingLight += diffuseColor.rgb * vec3(1.0, 0.32, 0.2) * (0.05 + 0.28 * pow(1.0 - ndvNpc, 2.0));'
            : ''
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `npc_${rim.toFixed(3)}_${sss ? 1 : 0}`;
  return m;
}

const _matCache = new Map<string, THREE.MeshStandardMaterial>();
function npcMat(
  color: number,
  kind: TextureKind | null = 'cloth',
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  const key = `${color}_${kind ?? 'none'}_${extra.roughness ?? ''}_${extra.metalness ?? ''}_${extra.side ?? ''}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const o: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: kind === 'hair' ? 0.62 : 0.9,
    metalness: 0,
    ...extra,
  };
  if (kind) {
    const t = getTextures()[kind];
    o.map = t.map;
    o.bumpMap = t.bump;
    o.bumpScale = kind === 'skin' ? 0.015 : 0.045;
    o.roughnessMap = t.rough;
  }
  const m = patchNpcMaterial(new THREE.MeshStandardMaterial(o), kind === 'skin' ? 0.08 : 0.14, kind === 'skin');
  _matCache.set(key, m);
  return m;
}

function stripedMat(a: number, b: number, vertical: boolean): THREE.MeshStandardMaterial {
  const key = `stripe_${a}_${b}_${vertical ? 1 : 0}`;
  const hit = _matCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
  ctx.fillStyle = hex(a);
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = hex(b);
  for (let i = 0; i < 256; i += vertical ? 32 : 40) {
    if (vertical) ctx.fillRect(i + 8, 0, 14, 256);
    else ctx.fillRect(0, i + 10, 256, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const t = getTextures().cloth;
  const m = patchNpcMaterial(
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      bumpMap: t.bump,
      bumpScale: 0.045,
      roughnessMap: t.rough,
    }),
    0.14,
    false,
  );
  _matCache.set(key, m);
  return m;
}

let _contactAoMat: THREE.MeshBasicMaterial | null = null;
function getNpcAoMat(): THREE.MeshBasicMaterial {
  if (_contactAoMat) return _contactAoMat;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.52)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  _contactAoMat = new THREE.MeshBasicMaterial({
    map: t,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });
  return _contactAoMat;
}

// ---------- Geometry builders for skinned NPC construction ----------
const _sharedSphere = new THREE.SphereGeometry(1, 14, 10);

interface BuildCtx {
  cur: string;
}

function addMesh(
  ctx: BuildCtx,
  g: THREE.BufferGeometry,
  m: THREE.Material,
  p: THREE.Vector3 | null,
  parent: THREE.Object3D,
): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.userData.bone = ctx.cur;
  o.castShadow = o.receiveShadow = true;
  if (p) o.position.copy(p);
  parent.add(o);
  return o;
}

function ball(
  ctx: BuildCtx,
  p: THREE.Vector3,
  r: number,
  m: THREE.Material,
  parent: THREE.Object3D,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const o = addMesh(ctx, _sharedSphere, m, p, parent);
  o.scale.set(r * sx, r * sy, r * sz);
  return o;
}

function limb(
  ctx: BuildCtx,
  a: THREE.Vector3,
  b: THREE.Vector3,
  r1: number,
  r2: number,
  m: THREE.Material,
  parent: THREE.Object3D,
): THREE.Mesh {
  const d = b.clone().sub(a);
  const o = addMesh(
    ctx,
    new THREE.CylinderGeometry(r2, r1, d.length(), 12, 1, true),
    m,
    a.clone().add(b).multiplyScalar(0.5),
    parent,
  );
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  ball(ctx, a, r1, m, parent);
  ball(ctx, b, r2, m, parent);
  return o;
}

function lathe(
  ctx: BuildCtx,
  profile: [number, number][],
  m: THREE.Material,
  parent: THREE.Object3D,
  sz: number,
): THREE.Mesh {
  const o = addMesh(
    ctx,
    new THREE.LatheGeometry(
      profile.map((p) => new THREE.Vector2(p[0], p[1])),
      20,
    ),
    m,
    null,
    parent,
  );
  o.scale.z = sz;
  return o;
}

function box(
  ctx: BuildCtx,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  p: THREE.Vector3,
  parent: THREE.Object3D,
): THREE.Mesh {
  return addMesh(ctx, new THREE.BoxGeometry(w, h, d), m, p, parent);
}

function tube(
  ctx: BuildCtx,
  pts: THREE.Vector3[],
  r: number,
  m: THREE.Material,
  parent: THREE.Object3D,
): THREE.Mesh {
  return addMesh(ctx, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r, 7), m, null, parent);
}

function decal(
  ctx: BuildCtx,
  text: string,
  w: number,
  h: number,
  fg: string,
  p: THREE.Vector3,
  parent: THREE.Object3D,
): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = Math.max(32, Math.round((256 * h) / w));
  const x = c.getContext('2d')!;
  x.fillStyle = fg;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = text === '★' ? `${c.height}px serif` : `900 ${c.height * 0.78}px system-ui, sans-serif`;
  x.fillText(text, 128, c.height / 2, 248);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return addMesh(
    ctx,
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, alphaTest: 0.3 }),
    p,
    parent,
  );
}

function instancedHair(
  ctx: BuildCtx,
  g: THREE.BufferGeometry,
  m: THREE.Material,
  list: { p: THREE.Vector3; s: number }[],
  parent: THREE.Object3D,
): THREE.InstancedMesh {
  const o = new THREE.InstancedMesh(g, m, list.length);
  const d = new THREE.Object3D();
  list.forEach((e, i) => {
    d.position.copy(e.p);
    d.scale.setScalar(e.s);
    d.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    d.updateMatrix();
    o.setMatrixAt(i, d.matrix);
  });
  o.castShadow = true;
  o.userData.bone = ctx.cur;
  parent.add(o);
  return o;
}

function hairCap(ctx: BuildCtx, hc: number, r: number, y: number, parent: THREE.Object3D): THREE.Mesh {
  const g = new THREE.SphereGeometry(r * 1.07, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const o = addMesh(ctx, g, npcMat(hc, 'hair'), V(0, y + r * 0.08, -r * 0.05), parent);
  o.rotation.x = -0.42;
  return o;
}

function buildHair(
  ctx: BuildCtx,
  style: NpcSpec['hair'],
  r: number,
  y: number,
  parent: THREE.Object3D,
): void {
  if (style === 'hijab') return;
  const m = npcMat(0x17130f, 'hair');
  hairCap(ctx, 0x17130f, r, y, parent);
  if (style === 'curly') {
    const list: { p: THREE.Vector3; s: number }[] = [];
    for (let i = 0; i < 64; i++) {
      const a = rnd() * Math.PI * 2;
      const t = rnd() * 1.25;
      const p = V(
        Math.sin(t) * Math.sin(a) * r * 1.02,
        y + Math.cos(t) * r * 1.1,
        Math.sin(t) * Math.cos(a) * r,
      );
      if (p.z > r * 0.5 && p.y < y + r * 0.62) continue;
      list.push({ p, s: r * (0.17 + rnd() * 0.11) });
    }
    instancedHair(ctx, new THREE.IcosahedronGeometry(1, 0), m, list, parent);
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * r * 0.3;
      tube(
        ctx,
        [V(x * 0.6, y + r * 1.02, r * 0.35), V(x, y + r * 0.82, r * 0.82), V(x * 1.1 + r * 0.06, y + r * 0.5, r * 0.96)],
        r * 0.095,
        m,
        parent,
      );
    }
  } else {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        tube(
          ctx,
          [
            V(s * 0.02 * r, y + r * (1.08 - k * 0.02), r * (0.3 - k * 0.25)),
            V(s * r * (0.62 + k * 0.12), y + r * (0.65 - k * 0.05), r * (0.72 - k * 0.25)),
            V(s * r * (0.96 + k * 0.05), y - r * 0.1, r * (0.4 - k * 0.25)),
          ],
          r * 0.14,
          m,
          parent,
        );
      }
    }
    if (style === 'long') {
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.5 + i / 8);
        const x = Math.sin(a) * r;
        const z = Math.cos(a) * r;
        tube(
          ctx,
          [
            V(x * 0.8, y + r * 0.5, z * 0.8),
            V(x * 1.04, y - r * 0.3, z * 0.98),
            V(x * 1.12, y - r * 1.4, z * 0.8 - r * 0.1),
            V(x * 1.0 + rnd() * 0.01, y - r * 2.4, z * 0.6 - r * 0.15),
          ],
          r * 0.22,
          m,
          parent,
        );
      }
    } else {
      ball(ctx, V(0, y + r * 0.35, -r * 1.15), r * 0.48, m, parent, 1.1, 1, 1);
      for (const s of [-1, 1]) {
        tube(
          ctx,
          [V(s * r * 0.9, y + r * 0.3, r * 0.4), V(s * r * 1.03, y - r * 0.4, r * 0.45), V(s * r * 0.9, y - r * 1.05, r * 0.55)],
          r * 0.05,
          m,
          parent,
        );
      }
    }
  }
}

function normalizeGeoForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const count = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Strip any stray attributes other than the standard 5 so mergeGeometries never fails
  for (const attr of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(attr)) {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

interface SkinnedNpcResult {
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  hipY: number;
  top: number;
  phase: number;
  clips: Record<NpcAnimState, THREE.AnimationClip>;
}

function buildClips(bones: Record<string, THREE.Bone>, hipY: number): Record<NpcAnimState, THREE.AnimationClip> {
  const make = (
    name: string,
    dur: number,
    pose: (boneName: string, p: number) => [number, number, number] | undefined,
    bob: (p: number) => number,
  ) => {
    const N = 20;
    const times = Array.from({ length: N + 1 }, (_, i) => (dur * i) / N);
    const tracks: THREE.KeyframeTrack[] = [];
    const q = new THREE.Quaternion();
    const eu = new THREE.Euler();
    for (const n of Object.keys(bones)) {
      const values: number[] = [];
      for (let i = 0; i <= N; i++) {
        const p = (i / N) * Math.PI * 2;
        const r = pose(n, p) || [0, 0, 0];
        q.setFromEuler(eu.set(r[0], r[1], r[2], 'ZXY'));
        values.push(q.x, q.y, q.z, q.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bones[n].uuid}.quaternion`, times, values));
    }
    const hipPos: number[] = [];
    for (let i = 0; i <= N; i++) {
      hipPos.push(0, hipY + bob((i / N) * Math.PI * 2), 0);
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${bones.Hips.uuid}.position`, times, hipPos));
    return new THREE.AnimationClip(name, dur, tracks);
  };

  const side = (n: string) => (n.startsWith('Left') ? 1 : -1);
  const down = (s: number) => -s * 0.62;

  const idle = (n: string, p: number): [number, number, number] | undefined => {
    const s = side(n);
    if (n === 'Spine') return [Math.sin(p) * 0.02, 0, 0];
    if (n === 'Head') return [0, Math.sin(p) * 0.12, 0];
    if (n.endsWith('UpperArm')) return [0, 0, down(s) + s * Math.sin(p) * 0.025];
    if (n.endsWith('LowerArm')) return [-0.1, 0, 0];
    return undefined;
  };

  const walk = (n: string, p: number): [number, number, number] | undefined => {
    const s = side(n);
    const a = Math.sin(p) * s;
    if (n.endsWith('UpperLeg')) return [-a * 0.5, 0, 0];
    if (n.endsWith('LowerLeg')) return [0.08 + Math.max(0, Math.cos(p) * s) * 0.85, 0, 0];
    if (n.endsWith('Foot')) return [a * 0.12, 0, 0];
    if (n.endsWith('UpperArm')) return [a * 0.45, 0, down(s)];
    if (n.endsWith('LowerArm')) return [-0.25 + a * 0.15, 0, 0];
    if (n === 'Spine') return [0.04, a * 0.07, 0];
    return undefined;
  };

  const wave = (n: string, p: number): [number, number, number] | undefined => {
    if (n === 'RightUpperArm') return [0, 0, -0.75];
    if (n === 'RightLowerArm') return [0, 0, -1.45 + Math.sin(p * 2) * 0.4];
    return idle(n, p);
  };

  const fuel = (n: string, p: number): [number, number, number] | undefined => {
    const s = side(n);
    if (n === 'RightUpperArm') return [-0.95 + Math.sin(p) * 0.08, 0.15, -0.45];
    if (n === 'RightLowerArm') return [-0.55 + Math.sin(p * 2) * 0.06, 0, 0];
    if (n === 'LeftUpperArm') return [-0.35, -0.1, down(1) * 0.85];
    if (n === 'LeftLowerArm') return [-0.5, 0, 0];
    if (n === 'Spine') return [0.08 + Math.sin(p) * 0.02, -0.1, 0];
    if (n === 'Head') return [0.08, 0.06 + Math.sin(p) * 0.06, 0];
    if (n.endsWith('UpperLeg')) return [s * 0.04, 0, 0];
    return undefined;
  };

  const hold = (n: string, p: number): [number, number, number] | undefined => {
    const s = side(n);
    if (n.endsWith('UpperArm')) return [-0.88, s * 0.14, down(s) * 0.72];
    if (n.endsWith('LowerArm')) return [-0.62 + Math.sin(p) * 0.04, 0, 0];
    if (n === 'Spine') return [-0.04, 0, 0];
    if (n.endsWith('UpperLeg')) return [Math.sin(p) * s * 0.18, 0, 0];
    return idle(n, p);
  };

  return {
    idle: make('Idle', 3.0, idle, (p) => Math.sin(p) * 0.004),
    walk: make('Jalan', 1.05, walk, (p) => Math.abs(Math.cos(p)) * 0.024 - 0.012),
    wave: make('Lambai', 2.0, wave, () => 0),
    fuel: make('IsiBBM', 1.8, fuel, (p) => Math.sin(p) * 0.005),
    hold: make('AngkatKotak', 1.6, hold, (p) => Math.sin(p * 2) * 0.008),
  };
}

function buildSkinnedNpc(c: NpcSpec): SkinnedNpcResult {
  const src = new THREE.Group();
  const up = new THREE.Group();
  src.add(up);
  src.name = c.name;

  const ctx: BuildCtx = { cur: 'Hips' };
  const kid = Boolean(c.kid);
  const H = c.h;
  const hr = kid ? 0.135 : 0.115;
  const fat = c.fat || 1;
  const fem = c.g === 'f';
  const hipY = H * (kid ? 0.47 : 0.51);
  const shY = H - hr * 2.35 - (kid ? 0.02 : 0.05);
  const headY = H - hr * 1.05;
  const sw = (kid ? 0.135 : fem ? 0.16 : 0.195) * fat;
  const ww = (kid ? 0.11 : fem ? 0.115 : 0.14) * fat;
  const hw = (kid ? 0.12 : fem ? 0.15 : 0.14) * fat;

  const skin = npcMat(c.skin ?? 0xc98d66, 'skin');
  const top = npcMat(c.top, 'cloth');
  const bot = npcMat(c.bot, c.bk ?? 'cloth');
  const skirtMat = npcMat(c.b === 'dress' ? c.top : c.bot, c.b === 'dress' ? 'cloth' : (c.bk ?? 'cloth'), {
    side: THREE.DoubleSide,
  });
  const shoe = npcMat(c.shoe, 'cloth', { roughness: 0.5 });
  const white = npcMat(0xf2f2f0, 'cloth');
  const dark = npcMat(0x14110f, null, { roughness: 0.35 });
  const hood = c.t === 'hoodie';
  const ex = hood ? 1.14 : 1;

  const J: Record<string, [string | null, THREE.Vector3]> = {
    Hips: [null, V(0, hipY, 0)],
    Spine: ['Hips', V(0, hipY + H * 0.1, 0)],
    Neck: ['Spine', V(0, shY + 0.02, 0)],
    Head: ['Neck', V(0, headY - hr * 0.6, 0)],
  };

  // Legs
  const isSkirt = ['skirt', 'long', 'dress'].includes(c.b);
  const isShorts = c.b === 'shorts';
  for (const s of [-1, 1]) {
    const hip = V(s * hw * 0.52, hipY, 0);
    const foot = V(s * hw * 0.55, 0.085, 0);
    const S = s > 0 ? 'Left' : 'Right';
    const knee = hip.clone().lerp(foot, 0.52);
    const tr = kid ? 0.064 : 0.082 * (fem ? 0.95 : 1) * fat;
    J[S + 'UpperLeg'] = ['Hips', hip];
    J[S + 'LowerLeg'] = [S + 'UpperLeg', knee];
    J[S + 'Foot'] = [S + 'LowerLeg', foot];
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, m: THREE.Material, bone: string) => {
      ctx.cur = S + bone;
      limb(ctx, a, b, r1, r2, m, src);
    };
    if (isSkirt || isShorts) {
      seg(hip, knee, tr * 0.88, tr * 0.62, skin, 'UpperLeg');
      seg(knee, foot, tr * 0.62, tr * 0.4, skin, 'LowerLeg');
      if (isShorts) seg(hip, hip.clone().lerp(knee, 0.92), tr * 1.18, tr * 0.95, bot, 'UpperLeg');
      seg(foot.clone().setY(0.085), foot.clone().setY(c.sock || 0.19), tr * 0.47, tr * 0.54, white, 'LowerLeg');
    } else {
      const wide = c.wide ? 1.3 : 1;
      seg(hip, knee, tr * 1.08, tr * 0.86 * wide, bot, 'UpperLeg');
      seg(knee, foot.clone().setY(0.1), tr * 0.86 * wide, tr * 0.72 * wide, bot, 'LowerLeg');
      if (c.b === 'cargo') {
        ctx.cur = S + 'UpperLeg';
        const p = hip.clone().lerp(knee, 0.78);
        box(ctx, 0.035, H * 0.11, 0.09, bot, p.clone().add(V(s * tr * 0.95, 0, 0)), src);
        box(ctx, 0.045, 0.02, 0.098, bot, p.clone().add(V(s * tr * 0.95, H * 0.052, 0)), src);
      }
    }
    ctx.cur = S + 'Foot';
    ball(ctx, foot.clone().add(V(0, -0.028, 0.04)), 1, shoe, src, kid ? 0.058 : 0.07, 0.05, kid ? 0.105 : 0.135);
    ball(
      ctx,
      foot.clone().add(V(0, -0.063, 0.04)),
      1,
      c.sole != null ? npcMat(c.sole, 'cloth') : white,
      src,
      kid ? 0.062 : 0.074,
      0.022,
      kid ? 0.11 : 0.142,
    );
    for (let i = 0; i < 3; i++) {
      box(
        ctx,
        0.05,
        0.006,
        0.008,
        c.shoe < 0x333333 ? white : dark,
        foot.clone().add(V(0, 0.02 - i * 0.006, 0.07 + i * 0.022)),
        src,
      );
    }
  }

  // Pelvis / Skirt
  ctx.cur = 'Hips';
  lathe(
    ctx,
    [
      [0, hipY - 0.07],
      [hw * 0.98, hipY - 0.04],
      [hw * 1.02, hipY + 0.02],
      [ww * 1.02, hipY + H * 0.07],
    ],
    bot,
    src,
    0.68,
  );
  const skirtEnd = c.b === 'long' ? H * 0.12 : c.b === 'dress' ? hipY * 0.62 : hipY * 0.68;
  if (isSkirt) {
    ctx.cur = 'Skirt';
    lathe(
      ctx,
      [
        [hw * 1.5, skirtEnd],
        [hw * 1.22, (skirtEnd + hipY) / 2],
        [hw * 1.04, hipY + 0.03],
        [ww * 1.05, hipY + H * 0.075],
      ],
      skirtMat,
      src,
      0.78,
    );
    if (c.tier) {
      lathe(
        ctx,
        [
          [hw * 1.58, skirtEnd - 0.01],
          [hw * 1.38, skirtEnd + H * 0.06],
        ],
        skirtMat,
        src,
        0.78,
      );
    }
  }

  // Torso
  ctx.cur = 'Torso';
  const low = hood ? hipY - 0.02 : hipY + H * 0.055;
  const torsoMat =
    c.stripe != null ? stripedMat(c.top, c.stripe, true) : c.t === 'stripes' ? stripedMat(c.top, 0x1d2450, false) : top;
  lathe(
    ctx,
    [
      [ww * ex * 1.06, low],
      [ww * ex * 1.02, hipY + H * 0.1],
      [sw * 0.93 * ex * (fat > 1.1 ? 0.95 : 1), shY - 0.09],
      [sw * ex, shY - 0.02],
      [sw * 0.72, shY + 0.035],
      [hr * 0.5, shY + 0.06],
    ],
    torsoMat,
    up,
    fat > 1.1 ? 0.82 : 0.66,
  );
  const fz = sw * 0.66 * ex + 0.008;
  const chest = shY - H * 0.08;

  // Neck & Head
  ctx.cur = 'Neck';
  limb(ctx, V(0, shY + 0.02, 0), V(0, headY - hr * 0.6, 0), hr * 0.42, hr * 0.4, skin, up);
  const head = new THREE.Group();
  up.add(head);
  head.position.set(0, headY, 0);
  ctx.cur = 'Head';
  ball(ctx, V(0, 0, 0), hr, skin, head, 0.93 * (fat > 1.1 ? 1.1 : 1), 1.08, 0.95);
  ball(ctx, V(0, -hr * 0.45, hr * 0.12), hr * 0.68, skin, head, 1.05 * (fat > 1.1 ? 1.15 : 1), 0.8, 1);
  for (const s of [-1, 1]) {
    const ex_ = s * hr * 0.34;
    const ey = hr * 0.04;
    const ez = hr * 0.9;
    ball(ctx, V(ex_, ey, ez - 0.004), hr * 0.13, white, head, 1.15, 0.75, 0.45);
    ball(ctx, V(ex_, ey, ez + 0.004), hr * 0.078, dark, head, 1, 1, 0.45);
    ball(ctx, V(ex_ + hr * 0.025, ey + hr * 0.025, ez + 0.009), hr * 0.018, white, head);
    tube(ctx, [V(ex_ - hr * 0.17, ey + hr * 0.19, ez), V(ex_, ey + hr * 0.25, ez + 0.012), V(ex_ + hr * 0.17, ey + hr * 0.2, ez)], hr * 0.028, dark, head);
    ball(ctx, V(s * hr * 0.92, -hr * 0.04, 0), hr * 0.2, skin, head, 0.5, 1, 0.7);
  }
  ball(ctx, V(0, -hr * 0.22, hr * 0.96), hr * 0.11, skin, head, 1, 1.1, 0.9);
  const lip = npcMat(fem ? 0xc25f62 : 0xa86558, null, { roughness: 0.45 });
  if (c.mouth === 'smile') {
    tube(ctx, [V(-hr * 0.28, -hr * 0.47, hr * 0.9), V(0, -hr * 0.62, hr * 0.98), V(hr * 0.28, -hr * 0.47, hr * 0.9)], hr * 0.04, lip, head);
  } else {
    ball(ctx, V(0, -hr * 0.54, hr * 0.9), hr * 0.1, lip, head, c.mouth === 'pout' ? 1 : 1.7, c.mouth === 'pout' ? 0.8 : 0.42, 0.6);
  }

  if (c.glasses) {
    const gm = npcMat(0x222222, null, { metalness: 0.7, roughness: 0.3 });
    for (const s of [-1, 1]) {
      addMesh(ctx, new THREE.TorusGeometry(hr * 0.25, hr * 0.025, 8, 24), gm, V(s * hr * 0.34, hr * 0.04, hr * 1.04), head);
      tube(ctx, [V(s * hr * 0.58, hr * 0.08, hr * 1.02), V(s * hr * 0.95, hr * 0.06, hr * 0.55), V(s * hr * 0.95, 0, 0)], hr * 0.02, gm, head);
    }
    box(ctx, hr * 0.19, hr * 0.03, hr * 0.03, gm, V(0, hr * 0.08, hr * 1.05), head);
  }

  if (c.cap != null) {
    // SPBU visor cap for staff / player
    const cm = npcMat(c.cap, 'cloth', { roughness: 0.5 });
    const dome = addMesh(ctx, new THREE.SphereGeometry(hr * 1.08, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), cm, V(0, hr * 0.16, 0), head);
    dome.rotation.x = -0.08;
    const brim = addMesh(ctx, new THREE.CylinderGeometry(hr * 1.12, hr * 1.16, 0.018, 16, 1, false, -Math.PI * 0.42, Math.PI * 0.84), cm, V(0, hr * 0.22, hr * 0.45), head);
    brim.scale.set(0.9, 1, 1.25);
    brim.rotation.x = 0.12;
  } else {
    buildHair(ctx, c.hair, hr, 0, head);
  }

  if (c.hair === 'hijab') {
    const hm = npcMat(0x15151a, 'cloth', { side: THREE.DoubleSide });
    addMesh(ctx, new THREE.SphereGeometry(hr * 1.17, 24, 16, Math.PI * 0.5 + 0.88, Math.PI * 2 - 1.76), hm, V(0, 0, -hr * 0.02), head);
    addMesh(ctx, new THREE.TorusGeometry(hr * 0.9, hr * 0.13, 8, 28), hm, V(0, -hr * 0.04, hr * 0.7), head).scale.set(0.94, 1.12, 1);
    ctx.cur = 'Drape';
    lathe(
      ctx,
      [
        [sw * 1.05, shY - H * 0.09],
        [sw * 0.8, shY + 0.02],
        [hr * 0.72, headY - hr * 0.95],
        [hr * 0.66, headY - hr * 0.55],
      ],
      hm,
      up,
      0.74,
    );
    ctx.cur = 'Head';
  }
  if (c.clip) ball(ctx, V(hr * 0.8, hr * 0.55, hr * 0.62), hr * 0.13, npcMat(0xf08ab8, 'cloth'), head, 1.6, 1, 1);

  // Arms (A-pose 45 deg)
  const armL = H * 0.17;
  for (const s of [-1, 1]) {
    const S = s > 0 ? 'Left' : 'Right';
    const dir = V(s * 0.707, -0.707, 0);
    const a = V(s * sw * ex * 0.86, shY - 0.05, 0);
    const e = a.clone().addScaledVector(dir, armL);
    const h = e.clone().addScaledVector(dir, armL * 0.95);
    J[S + 'UpperArm'] = ['Spine', a];
    J[S + 'LowerArm'] = [S + 'UpperArm', e];
    J[S + 'Hand'] = [S + 'LowerArm', h];
    const r = (kid ? 0.042 : fem ? 0.042 : 0.054) * fat;
    const isLong = c.sleeve === 'long';
    ctx.cur = S + 'UpperArm';
    limb(ctx, a, e, r * 1.1 * ex, r * ex, isLong ? top : skin, up);
    if (!isLong) {
      limb(ctx, a, a.clone().lerp(e, c.sleeve === 'puff' ? 0.45 : 0.66), r * (c.sleeve === 'puff' ? 1.65 : 1.25), r * 1.12, top, up);
      if (c.t === 'jersey') {
        for (let i = -1; i < 2; i++) {
          const o = V(s * r * 0.9, r * 0.9, i * 0.012);
          tube(ctx, [a.clone().add(o), a.clone().lerp(e, 0.62).add(o)], 0.0035, white, up);
        }
      }
    }
    ctx.cur = S + 'LowerArm';
    limb(ctx, e, h, r * 0.95 * (isLong ? ex : 1), r * (isLong ? 0.82 * ex : 0.6), isLong ? top : skin, up);
    const hs = kid ? 0.032 : 0.041;
    ctx.cur = S + 'Hand';
    ball(ctx, h.clone().addScaledVector(dir, hs * 0.7), hs, skin, up, 0.8, 1.15, 0.6);
    limb(ctx, h.clone().add(V(0, 0, hs * 0.4)), h.clone().addScaledVector(dir, hs).add(V(0, 0, hs * 1.1)), hs * 0.25, hs * 0.2, skin, up);
  }

  // Clothing details
  ctx.cur = 'Spine';
  if (hood) {
    const hm = npcMat(c.top, 'cloth');
    addMesh(ctx, new THREE.TorusGeometry(hr * 0.78, hr * 0.3, 8, 22), hm, V(0, shY + 0.025, -0.02), up).rotation.x = Math.PI / 2 - 0.25;
    box(ctx, sw * 1.25, H * 0.085, 0.035, hm, V(0, hipY + H * 0.1, ww * 0.72), up);
    for (const s of [-1, 1]) tube(ctx, [V(s * 0.035, shY + 0.02, fz), V(s * 0.045, shY - H * 0.1, fz + 0.012)], 0.004, white, up);
    decal(ctx, c.print || 'URBAN', 0.15, 0.055, '#fff', V(0.05, chest, fz + 0.014), up);
  }
  if (c.t === 'jersey') {
    decal(ctx, c.print || '10', 0.14, 0.09, '#fff', V(0, chest - 0.03, fz + 0.022), up);
    decal(ctx, '★', 0.05, 0.05, '#e8b63a', V(sw * 0.45, chest + 0.04, fz + 0.02), up);
    addMesh(ctx, new THREE.TorusGeometry(hr * 0.46, 0.008, 7, 22), white, V(0, shY + 0.055, 0), up).rotation.x = Math.PI / 2;
  }
  if (c.t === 'uniform') {
    for (const s of [-1, 1]) {
      const k = box(ctx, 0.06, 0.025, 0.01, white, V(s * 0.04, shY + 0.015, hr * 0.55 + 0.02), up);
      k.rotation.z = s * 0.5;
    }
    if (c.tie != null) {
      const tie = npcMat(c.tie, 'cloth');
      box(ctx, 0.028, 0.03, 0.014, tie, V(0, shY - 0.01, fz - 0.005), up);
      box(ctx, 0.045, H * 0.17, 0.008, tie, V(0, shY - H * 0.1, fz + 0.008), up);
    }
    decal(ctx, '★', 0.06, 0.06, '#facc15', V(sw * 0.48, chest, fz + 0.012), up);
  }
  if (c.badge != null) {
    // Reflective safety band for SPBU staff uniform
    const sm = npcMat(0xfef08a, null, { roughness: 0.35, metalness: 0.2, emissive: 0xfacc15, emissiveIntensity: 0.14 });
    const band = addMesh(ctx, new THREE.TorusGeometry(ww * 1.08, 0.015, 7, 20), sm, V(0, hipY + H * 0.12, 0), up);
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.06, 0.72, 1);
  }
  if (c.print && c.t === 'tee') {
    decal(ctx, c.print, c.print === '★' ? 0.13 : 0.19, c.print === '★' ? 0.13 : 0.09, c.ink || '#e8e8ee', V(0, chest, fz + 0.012), up);
  }
  if (c.bow != null) {
    for (const s of [-1, 1]) ball(ctx, V(s * 0.025, chest + 0.02, fz + 0.008), 0.022, npcMat(c.bow, 'cloth'), up, 1.2, 0.65, 0.4);
    ball(ctx, V(0, chest + 0.02, fz + 0.012), 0.01, npcMat(c.bow, 'cloth'), up);
  }
  if (c.t === 'cardigan') {
    box(ctx, sw * 0.55, shY - low - 0.06, 0.008, white, V(0, (shY + low) / 2 - 0.02, fz - 0.004), up);
    for (let i = 0; i < 4; i++) ball(ctx, V(sw * 0.33, low + 0.04 + i * 0.07, fz + 0.005), 0.008, dark, up);
  }
  if (c.backpack) {
    const bm = npcMat(0x1b1b1f, 'cloth');
    box(ctx, sw * 1.5, H * 0.22, 0.12, bm, V(0, shY - H * 0.13, -sw * 0.66 - 0.05), up);
    tube(ctx, [V(-sw * 0.6, shY - H * 0.2, fz - 0.02), V(-sw * 0.66, shY - 0.03, fz), V(-sw * 0.62, shY + 0.045, 0), V(-sw * 0.6, shY - 0.02, -fz)], 0.017, bm, up);
  }
  if (c.bag) {
    const bm = npcMat(0xe9e4da, 'cloth', { roughness: 0.45 });
    ball(ctx, V(sw * 1.45, hipY + H * 0.13, 0.03), 0.11, bm, up, 0.8, 0.95, 0.6);
    tube(ctx, [V(sw * 1.45, hipY + H * 0.18, 0.05), V(sw * 1.02, shY + 0.04, 0.05), V(sw * 0.7, shY + 0.03, -0.03)], 0.011, bm, up);
  }
  if (c.rabbit) {
    ctx.cur = 'LeftUpperLeg';
    const p = V(hw * 0.68, hipY * 0.62, 0.095);
    ball(ctx, p, 0.035, white, src, 1, 1, 0.3);
    for (const s of [-1, 1]) ball(ctx, p.clone().add(V(s * 0.017, 0.045, 0)), 0.013, white, src, 1, 2.3, 0.4);
    for (const s of [-1, 1]) ball(ctx, p.clone().add(V(s * 0.012, 0.004, 0.012)), 0.004, dark, src);
  }

  // ---------- Bind skeleton + merge geometries into SkinnedMeshes ----------
  src.updateMatrixWorld(true);
  const root = new THREE.Group();
  root.name = c.name;
  const bones: Record<string, THREE.Bone> = {};
  const list: THREE.Bone[] = [];
  const names = Object.keys(J);
  for (const n of names) {
    const [p, pos] = J[n];
    const b = new THREE.Bone();
    b.name = n;
    b.position.copy(pos);
    if (p) {
      b.position.sub(J[p][1]);
      bones[p].add(b);
    } else {
      root.add(b);
    }
    bones[n] = b;
    list.push(b);
  }
  const id = (n: string) => Math.max(0, names.indexOf(n));
  const cl = THREE.MathUtils.clamp;
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();

  src.traverse((o) => {
    const meshObj = o as THREE.Mesh;
    if (!meshObj.isMesh) return;
    let g: THREE.BufferGeometry;
    const im = o as THREE.InstancedMesh;
    if (im.isInstancedMesh) {
      const m4 = new THREE.Matrix4();
      const arr: THREE.BufferGeometry[] = [];
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m4);
        const clone = normalizeGeoForMerge(im.geometry);
        clone.applyMatrix4(m4);
        arr.push(clone);
      }
      const merged = mergeGeometries(arr, false);
      if (!merged) return;
      g = merged;
    } else {
      g = normalizeGeoForMerge(meshObj.geometry);
    }
    g.applyMatrix4(meshObj.matrixWorld);
    const P = g.attributes.position;
    const si = new Uint16Array(P.count * 4);
    const swArr = new Float32Array(P.count * 4);
    const boneKey = String(o.userData.bone || 'Hips');
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i);
      const y = P.getY(i);
      let w: [string, number][] = [[boneKey, 1]];
      if (boneKey === 'Skirt') {
        const t = 0.85 * cl((hipY - y) / Math.max(0.05, hipY - skirtEnd), 0, 1);
        const l = cl(0.5 + x / Math.max(0.05, hw * 1.4), 0, 1);
        w = [
          ['Hips', 1 - t],
          ['LeftUpperLeg', t * l],
          ['RightUpperLeg', t * (1 - l)],
        ];
      } else if (boneKey === 'Torso') {
        const t = cl((y - (hipY + H * 0.06)) / 0.14, 0, 1);
        w = [
          ['Spine', t],
          ['Hips', 1 - t],
        ];
      } else if (boneKey === 'Drape') {
        const t = cl((y - shY) / 0.09, 0, 1);
        w = [
          ['Head', t],
          ['Spine', 1 - t],
        ];
      }
      for (let j = 0; j < 4; j++) {
        si[i * 4 + j] = w[j] ? id(w[j][0]) : 0;
        swArr[i * 4 + j] = w[j] ? w[j][1] : 0;
      }
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(swArr, 4));
    const mat = Array.isArray(meshObj.material) ? meshObj.material[0] : meshObj.material;
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat)!.push(g);
  });

  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(list);
  for (const [m, arr] of groups) {
    const merged = mergeGeometries(arr, false);
    if (!merged) continue;
    const welded = mergeVertices(merged);
    const sm = new THREE.SkinnedMesh(welded, m);
    sm.castShadow = sm.receiveShadow = true;
    sm.frustumCulled = false;
    root.add(sm);
    sm.bind(skel);
  }

  // Ground contact AO decal (skipped by AO pass via userData.fx)
  const aoDisc = new THREE.Mesh(new THREE.PlaneGeometry(kid ? 0.65 : 0.85, kid ? 0.65 : 0.85), getNpcAoMat());
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.y = 0.01;
  aoDisc.userData.fx = true;
  root.add(aoDisc);

  const clips = buildClips(bones, hipY);
  return { root, bones, hipY, top: headY + hr * 1.2, phase: rnd() * 6, clips };
}

// ---------- Exact 20 NPC Presets from NPC_3D_Juragan_Bensin.html ----------
const BOY_BASE = { g: 'm' as const, hair: 'curly' as const, shoe: 0xe8e6df, bot: 0x17171a, b: 'pants' as const };
const GIRL_BASE = { g: 'f' as const, hair: 'long' as const, shoe: 0xf4f4f2, b: 'pants' as const, bot: 0x17171a };
const SKIN_TONES = [0xc78a63, 0xdca57e, 0xb97d55, 0xd59c74, 0xc18358];

export const NPC_PRESETS: NpcSpec[] = [
  // 10 Remaja
  { ...BOY_BASE, name: 'Remaja 1 - Cargo', h: 1.74, top: 0x151518, t: 'tee', print: 'RIDE', b: 'cargo', bk: 'denim', bot: 0x35363b, wide: 1 },
  { ...BOY_BASE, name: 'Remaja 2 - Seragam', h: 1.71, top: 0xf1f2f5, t: 'uniform', tie: 0x1c2444, glasses: 1, backpack: 1, shoe: 0x121214, sole: 0x0c0c0e },
  { ...BOY_BASE, name: 'Remaja 3 - Jersey 10', h: 1.69, fat: 1.2, top: 0x141f48, t: 'jersey', b: 'shorts', shoe: 0x8d95a6, sock: 0.27, mouth: 'smile' },
  { ...BOY_BASE, name: 'Remaja 4 - Hoodie', h: 1.82, top: 0x141416, t: 'hoodie', sleeve: 'long', bk: 'denim', bot: 0x59636b, wide: 1, shoe: 0x1b1b1d },
  { ...BOY_BASE, name: 'Remaja 5 - Jersey Garis', h: 1.73, top: 0xb3121f, stripe: 0x131013, t: 'jersey', print: 'BENSIN', b: 'cargo', wide: 1 },
  { ...GIRL_BASE, name: 'Remaja 6 - Kaos Putih', h: 1.63, top: 0xf5f4f2, t: 'tee', b: 'skirt', bk: 'denim', bot: 0x46628a, sock: 0.21, mouth: 'smile' },
  { ...GIRL_BASE, name: 'Remaja 7 - Kacamata', h: 1.63, top: 0x151517, t: 'tee', bot: 0xa9aaad, wide: 1, glasses: 1, mouth: 'pout' },
  { ...GIRL_BASE, name: 'Remaja 8 - Cepol', h: 1.62, top: 0xeca5bb, t: 'tee', bow: 0xf7d3df, hair: 'bun', bk: 'denim', bot: 0x8ea6c2, wide: 1, mouth: 'smile' },
  { ...GIRL_BASE, name: 'Remaja 9 - Hijab', h: 1.62, top: 0xf0eee9, t: 'stripes', sleeve: 'long', hair: 'hijab', b: 'long', bot: 0x171a30, bag: 1, mouth: 'smile' },
  { ...GIRL_BASE, name: 'Remaja 10 - Cardigan', h: 1.62, top: 0x141416, t: 'cardigan', sleeve: 'long', b: 'skirt', bot: 0xefeae0, shoe: 0x111113, sock: 0.23 },
  // 10 Anak
  { ...BOY_BASE, kid: 1, name: 'Anak 1 - Kaos Grafis', h: 1.25, top: 0x151518, t: 'tee', print: 'ROCK', b: 'cargo', bk: 'denim', bot: 0x3a3b40, wide: 1, shoe: 0x18181a },
  { ...BOY_BASE, kid: 1, name: 'Anak 2 - Seragam SD', h: 1.23, top: 0xf3f3f5, t: 'uniform', tie: 0x93141d, b: 'shorts', bot: 0x8c151d, glasses: 1, backpack: 1, shoe: 0x141416, sole: 0x0c0c0e },
  { ...BOY_BASE, kid: 1, name: 'Anak 3 - Jersey 10', h: 1.21, fat: 1.22, top: 0x1738a8, t: 'jersey', b: 'shorts', bot: 0x1738a8, shoe: 0x9aa0ab, mouth: 'smile' },
  { ...BOY_BASE, kid: 1, name: 'Anak 4 - Hoodie Hijau', h: 1.29, top: 0x123a2b, t: 'hoodie', sleeve: 'long', bot: 0xb59f7e, wide: 1, shoe: 0x18181a },
  { ...BOY_BASE, kid: 1, name: 'Anak 5 - Jersey Merah', h: 1.27, top: 0xc4141c, t: 'jersey', print: '7', b: 'shorts', bot: 0xf2f2f2, shoe: 0xc4141c, mouth: 'smile' },
  { ...GIRL_BASE, kid: 1, name: 'Anak 6 - Gaun Bunga', h: 1.2, top: 0xf3d9dc, t: 'tee', b: 'dress', sleeve: 'puff', bow: 0xf2b8c8, shoe: 0x131315, mouth: 'smile' },
  { ...GIRL_BASE, kid: 1, name: 'Anak 7 - Bintang', h: 1.21, top: 0x151517, t: 'tee', print: '★', ink: '#f29ac4', b: 'skirt', tier: 1, bk: 'denim', bot: 0x52759e, shoe: 0xf0b6cc, mouth: 'pout' },
  { ...GIRL_BASE, kid: 1, name: 'Anak 8 - Kelinci', h: 1.2, top: 0xef9fc0, t: 'tee', bow: 0xffffff, bk: 'denim', bot: 0x8aa9cb, wide: 1, rabbit: 1, mouth: 'smile' },
  { ...GIRL_BASE, kid: 1, name: 'Anak 9 - Hijab', h: 1.21, top: 0xeee6d5, t: 'tee', sleeve: 'long', hair: 'hijab', b: 'long', bot: 0x121214, bow: 0x5a2436, shoe: 0x131315, mouth: 'smile' },
  { ...GIRL_BASE, kid: 1, name: 'Anak 10 - Gaun Ungu', h: 1.24, top: 0xb49ad8, t: 'tee', b: 'dress', tier: 1, sleeve: 'puff', bow: 0x9a7cc8, clip: 1, shoe: 0xb9a5dd, mouth: 'pout' },
];

export const NPC_COUNT = NPC_PRESETS.length;

function wrapRigWithMixer(built: SkinnedNpcResult): CharacterRig {
  const mixer = new THREE.AnimationMixer(built.root);
  const actions: Record<NpcAnimState, THREE.AnimationAction> = {
    idle: mixer.clipAction(built.clips.idle),
    walk: mixer.clipAction(built.clips.walk),
    wave: mixer.clipAction(built.clips.wave),
    fuel: mixer.clipAction(built.clips.fuel),
    hold: mixer.clipAction(built.clips.hold),
  };

  let activeState: NpcAnimState = 'idle';
  let lastTime = -1;
  actions.idle.play();
  actions.idle.time = built.phase % built.clips.idle.duration;

  const setAnimState = (next: NpcAnimState, _dt?: number) => {
    if (next === activeState) return;
    const prevAction = actions[activeState];
    const nextAction = actions[next];
    nextAction.reset().setEffectiveWeight(1).fadeIn(0.22).play();
    prevAction.fadeOut(0.22);
    activeState = next;
  };

  const updateWalk = (speed: number, time: number, dt?: number) => {
    const stepDt = dt != null ? dt : lastTime < 0 ? 0.016 : Math.min(0.05, Math.max(0.001, time - lastTime));
    lastTime = time;
    if (activeState !== 'wave' && activeState !== 'fuel' && activeState !== 'hold') {
      const desired: NpcAnimState = speed > 0.2 ? 'walk' : 'idle';
      if (desired !== activeState) setAnimState(desired);
    }
    if (activeState === 'walk') {
      actions.walk.timeScale = THREE.MathUtils.clamp(speed / 3.8, 0.7, 1.5);
    } else if (activeState === 'hold' && speed > 0.2) {
      actions.hold.timeScale = THREE.MathUtils.clamp(speed / 3.2, 0.8, 1.4);
    } else {
      actions[activeState].timeScale = 1.0;
    }
    mixer.update(stepDt);
  };

  return {
    group: built.root,
    leftLeg: built.bones.LeftUpperLeg || built.root,
    rightLeg: built.bones.RightUpperLeg || built.root,
    leftArm: built.bones.LeftUpperArm || built.root,
    rightArm: built.bones.RightUpperArm || built.root,
    bodyGroup: built.bones.Hips || built.root,
    mixer,
    updateWalk,
    setAnimState,
  };
}

let _npcSeq = 0;
export function createRandomNpc(presetIndex?: number): CharacterRig {
  const idx = presetIndex != null ? Math.abs(presetIndex) % NPC_PRESETS.length : _npcSeq++ % NPC_PRESETS.length;
  const spec = NPC_PRESETS[idx];
  const built = buildSkinnedNpc({
    ...spec,
    skin: SKIN_TONES[idx % SKIN_TONES.length],
  });
  return wrapRigWithMixer(built);
}

export function createNpcCharacterRig(
  vestColor: number,
  pantsColor = 0x1e293b,
  variantIndex?: number,
): CharacterRig {
  const idx = variantIndex != null ? Math.abs(variantIndex) % 5 : _npcSeq++ % 5;
  const isFemale = idx === 2 || idx === 4;
  const capColor = vestColor === 0xf8fafc ? 0x0f172a : vestColor === 0xea580c ? 0xc2410c : 0x0f4c9c;
  const spec: NpcSpec = {
    name: `Petugas_SPBU_${idx}`,
    g: isFemale ? 'f' : 'm',
    h: isFemale ? 1.65 : 1.74,
    top: vestColor,
    bot: pantsColor,
    shoe: 0x14161a,
    sole: 0xe2e8f0,
    hair: isFemale ? 'hijab' : 'curly',
    b: 'pants',
    t: 'uniform',
    sleeve: isFemale ? 'long' : 'short',
    cap: isFemale ? undefined : capColor,
    badge: 1,
    mouth: 'smile',
    skin: SKIN_TONES[idx % SKIN_TONES.length],
  };
  const built = buildSkinnedNpc(spec);
  return wrapRigWithMixer(built);
}
