import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { MapAtmosphereMode } from './customMap';
import type { VehicleKind } from './types';

export interface VehicleRig {
  group: THREE.Group;
  kind: VehicleKind | 'tanker';
  label: string;
  wheels: THREE.Object3D[];
  fuelCapLocal: THREE.Vector3;
  headlightMat: THREE.MeshStandardMaterial;
  sirenRed?: THREE.MeshStandardMaterial;
  sirenBlue?: THREE.MeshStandardMaterial;
  length: number;
  updateAnimation(speed: number, dt: number, elapsed: number, turnRate?: number): void;
}

// ---------- Procedural noise + PBR texture (color, roughness, bump) ----------
function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function vnoise(x: number, y: number, p: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const f = x - xi;
  const g = y - yi;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  const h = (a: number, b: number) => hash(((a % p) + p) % p, ((b % p) + p) % p);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(h(xi, yi), h(xi + 1, yi), u),
    THREE.MathUtils.lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u),
    v,
  );
}

function fbm(u: number, v: number, f: number): number {
  let a = 0;
  let w = 0.5;
  for (let o = 0; o < 4; o++) {
    const k = f << o;
    a += w * vnoise(u * k, v * k, k);
    w *= 0.5;
  }
  return a;
}

function noiseTex(freq: number, lo: number, hi: number, repeat = 1): THREE.CanvasTexture {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const d = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const t = lo + (hi - lo) * fbm(x / n, y / n, freq);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = t;
      d.data[i + 3] = 255;
    }
  }
  ctx.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

interface SharedMaterials {
  flake: THREE.CanvasTexture;
  grain: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
  glass: THREE.MeshPhysicalMaterial;
  rubber: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  lampR: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  volMat: THREE.ShaderMaterial;
  aoMat: THREE.MeshBasicMaterial;
  taxiMat: THREE.MeshStandardMaterial;
  crossMat: THREE.MeshStandardMaterial;
  riderJacketCache: Map<number, THREE.MeshStandardMaterial>;
  riderSkin: THREE.MeshStandardMaterial;
  riderJeans: THREE.MeshStandardMaterial;
  paintCache: Map<number, THREE.MeshPhysicalMaterial>;
  tarpCache: Map<number, THREE.MeshStandardMaterial>;
}

const _uSun = new THREE.Vector3(0.45, 0.78, 0.42).normalize();
const _uRim = { value: new THREE.Color(0x8aa4c0) };
const _uTime = { value: 0 };
const _uVolPower = { value: 0.16 };
let _activeMode: MapAtmosphereMode = 'Cerah';
const _allVolumes: THREE.Object3D[] = [];
const _allHeadlights: THREE.MeshStandardMaterial[] = [];

function patchMat<T extends THREE.MeshStandardMaterial>(m: T, rim = 0.3, sss = 0): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = _uRim;
    s.uniforms.uSun = { value: _uSun };
    s.fragmentShader =
      'uniform vec3 uRim;uniform vec3 uSun;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 vDir = normalize(vViewPosition);
        float frV = pow(1.0 - clamp(abs(dot(normal, vDir)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += uRim * frV * ${rim.toFixed(2)};
        vec3 lDir = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        float backV = pow(clamp(dot(vDir, -normalize(lDir + normal * 0.4)), 0.0, 1.0), 3.0) + 0.25 * clamp(dot(-normal, lDir) * 0.5 + 0.5, 0.0, 1.0);
        totalEmissiveRadiance += diffuseColor.rgb * backV * ${sss.toFixed(2)};`,
      );
  };
  m.customProgramCacheKey = () => `veh_${rim.toFixed(2)}_${sss.toFixed(2)}`;
  return m;
}

let _shared: SharedMaterials | null = null;
function getShared(): SharedMaterials {
  if (_shared) return _shared;
  const flake = noiseTex(32, 170, 255, 2);
  const grain = noiseTex(24, 60, 255, 3);
  const rough = noiseTex(6, 150, 255, 1);

  const volMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: _uTime, uPower: _uVolPower },
    vertexShader: `varying vec2 vUv;varying vec3 vN,vV,vW;
      void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;
      vec4 mv=viewMatrix*w;vV=-mv.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uTime,uPower;varying vec2 vUv;varying vec3 vN,vV,vW;
      float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
        mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
      void main(){float edge=pow(abs(dot(normalize(vN),normalize(vV))),2.);
        float a=edge*pow(vUv.y,2.)*(.6+.8*n(vW*2.+vec3(uTime*.4)))*uPower;
        gl_FragColor=vec4(1.,.9,.68,a);}`,
  });

  const aoC = document.createElement('canvas');
  aoC.width = aoC.height = 128;
  const ctx = aoC.getContext('2d')!;
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = '#000';
  ctx.fillRect(26, 26, 76, 76);
  const aoMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(aoC),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });

  const taxiC = document.createElement('canvas');
  taxiC.width = 128;
  taxiC.height = 64;
  const tctx = taxiC.getContext('2d')!;
  tctx.fillStyle = '#facc15';
  tctx.fillRect(0, 0, 128, 64);
  tctx.fillStyle = '#0f172a';
  tctx.font = 'bold 34px system-ui,sans-serif';
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';
  tctx.fillText('TAXI', 64, 34);
  const taxiTex = new THREE.CanvasTexture(taxiC);
  taxiTex.colorSpace = THREE.SRGBColorSpace;

  const crossC = document.createElement('canvas');
  crossC.width = 128;
  crossC.height = 128;
  const cctx = crossC.getContext('2d')!;
  cctx.fillStyle = '#ffffff';
  cctx.fillRect(0, 0, 128, 128);
  cctx.fillStyle = '#dc2626';
  cctx.fillRect(48, 20, 32, 88);
  cctx.fillRect(20, 48, 88, 32);
  const crossTex = new THREE.CanvasTexture(crossC);
  crossTex.colorSpace = THREE.SRGBColorSpace;

  _shared = {
    flake,
    grain,
    rough,
    glass: patchMat(new THREE.MeshPhysicalMaterial({ color: 0x0a121c, metalness: 0.6, roughness: 0.04, clearcoat: 1 }), 0.6),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.95, roughnessMap: rough, bumpMap: grain, bumpScale: 0.04 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.55, bumpMap: grain, bumpScale: 0.018 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.18, roughnessMap: rough }),
    lampR: new THREE.MeshStandardMaterial({ color: 0xff1c12, emissive: 0xff1c12, emissiveIntensity: 2.2, roughness: 0.3 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xff9a12, emissive: 0xff9a12, emissiveIntensity: 1.6, roughness: 0.3 }),
    volMat,
    aoMat,
    taxiMat: new THREE.MeshStandardMaterial({ map: taxiTex, emissive: 0xfacc15, emissiveIntensity: 0.9, roughness: 0.3 }),
    crossMat: new THREE.MeshStandardMaterial({ map: crossTex, roughness: 0.4 }),
    riderJacketCache: new Map(),
    riderSkin: patchMat(new THREE.MeshStandardMaterial({ color: 0xc98d66, roughness: 0.8 }), 0.1, 0.18),
    riderJeans: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, bumpMap: grain, bumpScale: 0.02 }),
    paintCache: new Map(),
    tarpCache: new Map(),
  };
  return _shared;
}

function paintMat(hex: number): THREE.MeshPhysicalMaterial {
  const sh = getShared();
  const hit = sh.paintCache.get(hex);
  if (hit) return hit;
  const m = patchMat(
    new THREE.MeshPhysicalMaterial({
      color: hex,
      metalness: 0.35,
      roughness: 0.36,
      roughnessMap: sh.rough,
      bumpMap: sh.flake,
      bumpScale: 0.012,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    }),
    0.45,
  );
  sh.paintCache.set(hex, m);
  return m;
}

function tarpMat(hex: number): THREE.MeshStandardMaterial {
  const sh = getShared();
  const hit = sh.tarpCache.get(hex);
  if (hit) return hit;
  const m = patchMat(
    new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.75,
      roughnessMap: sh.rough,
      bumpMap: sh.grain,
      bumpScale: 0.035,
    }),
    0.2,
    0.22,
  );
  sh.tarpCache.set(hex, m);
  return m;
}

export function syncVehicleAtmosphere(mode: MapAtmosphereMode): void {
  _activeMode = mode;
  const isNight = mode === 'Senja biru';
  const isDusk = mode === 'Sore' || mode === 'Mendung';
  const showBeams = isNight || isDusk;

  if (isNight) {
    _uRim.value.setHex(0x4f7fd0);
    _uVolPower.value = 0.17;
    _uSun.set(-0.35, 0.55, -0.5).normalize();
  } else if (mode === 'Sore') {
    _uRim.value.setHex(0xffbe80);
    _uVolPower.value = 0.085;
    _uSun.set(-0.7, 0.25, 0.35).normalize();
  } else if (mode === 'Mendung') {
    _uRim.value.setHex(0x98aec8);
    _uVolPower.value = 0.095;
    _uSun.set(0.2, 0.85, 0.3).normalize();
  } else {
    _uRim.value.setHex(0x8aa4c0);
    _uVolPower.value = 0.04;
    _uSun.set(0.55, 0.72, 0.4).normalize();
  }

  for (const v of _allVolumes) v.visible = showBeams;
  const hlIntensity = isNight ? 3.6 : isDusk ? 2.4 : 0.7;
  for (const m of _allHeadlights) m.emissiveIntensity = hlIntensity;
}

export function updateVehicleShaders(dt: number): void {
  _uTime.value += dt;
}

// ---------- Geometry helpers (local forward = +X, wrapped into +Z for game) ----------
const _tmpO = new THREE.Object3D();

function add(g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

function rbox(g: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, r = 0.04): THREE.Mesh {
  return add(g, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat, x, y, z);
}

function poly(pts: [number, number][]): THREE.Shape {
  return new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
}

function extrude(g: THREE.Object3D, shape: THREE.Shape, width: number, mat: THREE.Material, bevel = 0.07): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, width - bevel * 2),
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  return add(g, geo, mat);
}

function tube(g: THREE.Object3D, a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material): THREE.Mesh {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const m = add(g, new THREE.CylinderGeometry(r, r, d.length(), 10), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

function instanced(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  list: { p: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] }[],
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((t, i) => {
    _tmpO.position.set(...t.p);
    _tmpO.rotation.set(...(t.r || [0, 0, 0]));
    _tmpO.scale.set(...(t.s || [1, 1, 1]));
    _tmpO.updateMatrix();
    im.setMatrixAt(i, _tmpO.matrix);
  });
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  g.add(im);
  return im;
}

function createBeam(len: number, r: number): THREE.Mesh {
  const sh = getShared();
  const geo = new THREE.ConeGeometry(r, len, 20, 1, true);
  geo.translate(0, -len / 2, 0);
  const m = new THREE.Mesh(geo, sh.volMat);
  m.userData.fx = true;
  m.visible = _activeMode !== 'Cerah';
  _allVolumes.push(m);
  return m;
}

function addHeadBeams(g: THREE.Object3D, x: number, y: number, zs: number[], len = 4.5, r = 0.8): void {
  for (const z of zs) {
    const b = createBeam(len, r);
    b.position.set(x, y, z);
    b.rotation.z = Math.PI / 2 - 0.07;
    g.add(b);
  }
}

// Spinning-pivot wheel builder with InstancedMesh alloy spokes
function buildSpinningWheels(
  g: THREE.Object3D,
  pos: [number, number, number][],
  r: number,
  w: number,
  spokes = 6,
): THREE.Object3D[] {
  const sh = getShared();
  const tireGeo = new THREE.LatheGeometry(
    [
      [r * 0.62, -w / 2],
      [r * 0.9, -w / 2],
      [r, -w * 0.32],
      [r, w * 0.32],
      [r * 0.9, w / 2],
      [r * 0.62, w / 2],
    ].map((p) => new THREE.Vector2(p[0], p[1])),
    24,
  );
  tireGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 0.9, 14);
  hubGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.TorusGeometry(r * 0.61, r * 0.045, 7, 24);
  const spGeo = new THREE.BoxGeometry(r * 0.11, r * 0.56, w * 0.08);
  spGeo.translate(0, r * 0.34, 0);

  const pivots: THREE.Object3D[] = [];
  for (const p of pos) {
    const pivot = new THREE.Group();
    pivot.position.set(p[0], p[1], p[2]);
    pivot.userData.radius = r;
    pivot.userData.isFront = p[0] > 0;

    add(pivot, tireGeo, sh.rubber);
    add(pivot, hubGeo, sh.chrome);
    for (const s of [-1, 1]) {
      const rim = add(pivot, rimGeo, sh.chrome, 0, 0, s * w * 0.42);
      rim.castShadow = false;
    }
    // Instanced spokes per wheel so they spin cleanly with the pivot!
    const spokeList: { p: [number, number, number]; r: [number, number, number] }[] = [];
    for (const s of [-1, 1]) {
      for (let i = 0; i < spokes; i++) {
        spokeList.push({ p: [0, 0, s * w * 0.38], r: [0, 0, (i / spokes) * Math.PI * 2] });
      }
    }
    instanced(pivot, spGeo, sh.chrome, spokeList);
    g.add(pivot);
    pivots.push(pivot);
  }
  return pivots;
}

// Compact PBR motorcycle rider seated on the bike so moving motorbikes look alive
function addMotoRider(bodyGroup: THREE.Object3D, sc: boolean, helmetHex: number): void {
  const sh = getShared();
  const jacketHex = helmetHex === 0xc0151b ? 0x1e293b : helmetHex === 0x15161a ? 0x991b1b : 0x0f4c9c;
  let jacket = sh.riderJacketCache.get(jacketHex);
  if (!jacket) {
    jacket = patchMat(new THREE.MeshStandardMaterial({ color: jacketHex, roughness: 0.72, bumpMap: sh.grain, bumpScale: 0.02 }), 0.22);
    sh.riderJacketCache.set(jacketHex, jacket);
  }
  const helmetMat = paintMat(helmetHex);
  const hipY = sc ? 0.94 : 0.92;
  const hipX = sc ? -0.34 : -0.32;
  // Legs straddling seat
  for (const s of [-1, 1]) {
    tube(bodyGroup, [hipX, hipY, s * 0.13], [0.02, 0.7, s * 0.2], 0.075, sh.riderJeans);
    tube(bodyGroup, [0.02, 0.7, s * 0.2], [sc ? 0.18 : -0.08, 0.38, s * 0.19], 0.062, sh.riderJeans);
    rbox(bodyGroup, 0.16, 0.07, 0.09, sh.plastic, sc ? 0.22 : -0.04, 0.35, s * 0.19, 0.03);
  }
  // Slightly forward-leaning torso
  const lean = sc ? 0.15 : 0.38;
  const torso = rbox(bodyGroup, 0.24, 0.48, 0.34, jacket, hipX + (sc ? 0.06 : 0.14), hipY + 0.28, 0, 0.09);
  torso.rotation.z = -lean;
  // Arms reaching handlebars
  for (const s of [-1, 1]) {
    tube(bodyGroup, [hipX + (sc ? 0.12 : 0.24), hipY + 0.44, s * 0.18], [0.31, 1.12, s * 0.3], 0.046, jacket);
    add(bodyGroup, new THREE.SphereGeometry(0.04, 8, 8), sh.riderSkin, 0.31, 1.12, s * 0.3);
  }
  // Helmet + visor
  const headX = hipX + (sc ? 0.12 : 0.28);
  const headY = hipY + 0.65;
  add(bodyGroup, new THREE.SphereGeometry(0.145, 16, 12), helmetMat, headX, headY, 0);
  const visor = add(bodyGroup, new THREE.SphereGeometry(0.132, 12, 8, -0.7, 1.4, 1.1, 0.55), sh.glass, headX + 0.035, headY + 0.01, 0);
  visor.rotation.y = Math.PI / 2;
}

// ---------- Builders (exact geometry from kendaraan-juragan-bensin_63e0f5c5.html) ----------
interface CarCfg {
  L: number;
  W: number;
  r: number;
  wb: number;
  hood: number;
  belt: number;
  roof: number;
  ws: number;
  rear: number;
  rt: number;
  ft: number;
  deck?: number;
  color: number;
  roofColor?: number;
  rails?: boolean;
  grille?: number;
  grilleH?: number;
  bed?: boolean;
  spoiler?: boolean;
  spokes?: number;
}

function buildCar(o: CarCfg, lampF: THREE.MeshStandardMaterial): { body: THREE.Group; wheels: THREE.Object3D[]; fuelCap: [number, number, number] } {
  const sh = getShared();
  const body = new THREE.Group();
  const { L, W, r, wb, hood, belt, roof, color } = o;
  const h = L / 2;
  const y0 = r * 0.75;
  const bm = paintMat(color);
  const ax = wb / 2;
  const ar = r * 1.17;

  const s = new THREE.Shape();
  s.moveTo(-h, y0);
  for (const x of [-ax, ax]) {
    const dx = Math.sqrt(Math.max(0.001, ar * ar - (r - y0) ** 2));
    const a = Math.asin(THREE.MathUtils.clamp((y0 - r) / ar, -1, 1));
    s.lineTo(x - dx, y0);
    s.absarc(x, r, ar, Math.PI - a, a, true);
  }
  s.lineTo(h - 0.08, y0);
  s.quadraticCurveTo(h, y0 + 0.05, h, y0 + 0.25);
  s.lineTo(h - 0.03, hood - 0.14);
  s.quadraticCurveTo(h - 0.08, hood, h - 0.35, hood + 0.02);
  s.lineTo(o.ws, belt);
  s.lineTo(o.rear, belt);
  if (o.deck != null) s.lineTo(-h + 0.08, o.deck);
  s.quadraticCurveTo(-h, (o.deck ?? belt) - 0.04, -h, (o.deck ?? belt) - 0.22);
  s.closePath();
  extrude(body, s, W, bm, 0.1);

  const [rb, rt, ft] = [o.rear + 0.04, o.rt, o.ft];
  extrude(body, poly([[rb, belt - 0.02], [o.ws - 0.04, belt - 0.02], [ft, roof - 0.05], [rt, roof - 0.05]]), W * 0.87, sh.glass, 0.06);
  extrude(
    body,
    poly([[rt - 0.06, roof - 0.08], [ft + 0.05, roof - 0.08], [ft - 0.08, roof + 0.02], [rt + 0.08, roof + 0.02]]),
    W * 0.89,
    o.roofColor != null ? paintMat(o.roofColor) : bm,
    0.04,
  );

  for (const sd of [-1, 1]) {
    const z = sd * W * 0.438;
    tube(body, [o.ws - 0.05, belt, z], [ft, roof - 0.06, z], 0.035, bm);
    tube(body, [rb, belt, z], [rt, roof - 0.06, z], 0.06, bm);
    const bx = (ft + rt) / 2 + 0.1;
    tube(body, [bx, belt, z], [bx, roof - 0.06, z], 0.045, sh.plastic);
    rbox(body, 0.16, 0.11, 0.2, bm, o.ws - 0.12, belt + 0.06, sd * (W / 2 + 0.08), 0.05);
    for (const x of [bx - 0.15, bx + 0.65]) rbox(body, 0.16, 0.035, 0.03, sh.chrome, x, belt - 0.12, sd * (W / 2 + 0.005));
    rbox(body, Math.max(0.2, wb - ar * 2), 0.11, 0.06, sh.plastic, 0, y0 + 0.04, sd * (W / 2 - 0.02));
    for (const x of [-ax, ax]) {
      const t = add(body, new THREE.TorusGeometry(ar, 0.035, 7, 20, Math.PI), sh.plastic, x, r, sd * (W / 2 - 0.02));
      t.scale.z = 1.4;
    }
    rbox(body, 0.09, 0.11, W * 0.24, lampF, h - 0.02, hood - 0.19, sd * W * 0.32);
    rbox(body, 0.07, 0.13, W * 0.22, sh.lampR, -h + 0.01, (o.deck ?? belt) - 0.18, sd * W * 0.34);
    rbox(body, 0.07, 0.06, 0.1, sh.amber, h - 0.02, hood - 0.3, sd * W * 0.4);
  }
  const gw = W * (o.grille || 0.36);
  const gh = o.grilleH || 0.2;
  const gy = hood - 0.22 - gh / 2 + 0.08;
  rbox(body, 0.06, gh, gw, sh.plastic, h, gy, 0);
  instanced(
    body,
    new THREE.BoxGeometry(0.03, 0.014, gw * 0.92),
    sh.chrome,
    Array.from({ length: 4 }, (_, i) => ({ p: [h + 0.035, gy - gh / 2 + (gh * (i + 0.6)) / 4.2, 0] as [number, number, number] })),
  );
  rbox(body, 0.1, 0.16, W * 0.8, sh.plastic, h - 0.04, y0 + 0.08, 0);
  rbox(body, 0.1, 0.18, W * 0.86, sh.plastic, -h + 0.04, y0 + 0.08, 0);
  rbox(body, 0.03, 0.1, 0.34, sh.chrome, h + 0.03, y0 + 0.18, 0);
  rbox(body, 0.03, 0.1, 0.34, sh.chrome, -h - 0.015, y0 + 0.28, 0);

  if (o.bed) {
    const bl = o.rear + h - 0.1;
    const cx = -h + 0.05 + bl / 2;
    rbox(body, bl, 0.06, W * 0.86, sh.plastic, cx, belt + 0.01, 0);
    for (const sd of [-1, 1]) rbox(body, bl, 0.2, 0.08, bm, cx, belt + 0.1, sd * (W / 2 - 0.08));
    rbox(body, 0.08, 0.2, W - 0.1, bm, -h + 0.09, belt + 0.1, 0);
  }
  if (o.rails) {
    for (const sd of [-1, 1]) tube(body, [rt + 0.2, roof + 0.09, sd * W * 0.36], [ft - 0.2, roof + 0.09, sd * W * 0.36], 0.03, sh.chrome);
  }
  if (o.spoiler && o.deck != null) {
    rbox(body, 0.28, 0.05, W * 0.75, bm, -h + 0.2, o.deck + 0.14, 0);
  }

  addHeadBeams(body, h + 0.05, hood - 0.19, [W * 0.32, -W * 0.32]);
  const tw = W / 2 - 0.12;
  const wheels = buildSpinningWheels(
    body,
    [
      [ax, r, tw],
      [ax, r, -tw],
      [-ax, r, tw],
      [-ax, r, -tw],
    ],
    r,
    0.24,
    o.spokes || 6,
  );
  return { body, wheels, fuelCap: [-ax + 0.35, belt - 0.15, W / 2 + 0.04] };
}

interface TruckCfg {
  color: number;
  tarp?: number;
  semi?: boolean;
  tanker?: boolean;
}

function buildTruck(o: TruckCfg, lampF: THREE.MeshStandardMaterial): { body: THREE.Group; wheels: THREE.Object3D[]; fuelCap: [number, number, number] } {
  const sh = getShared();
  const body = new THREE.Group();
  const bm = paintMat(o.color);
  const r = 0.54;
  const W = 2.45;
  const F = o.semi ? 4.3 : 3.9;
  const B = F - 2.25;

  const cab = new THREE.Shape();
  cab.moveTo(B, 1.05);
  cab.lineTo(F - 1.32, 1.05);
  cab.absarc(F - 0.65, r, 0.68, 2.3, 0.84, true);
  cab.lineTo(F, 1.02);
  cab.lineTo(F, 2.15);
  cab.lineTo(F - 0.22, 3.2);
  cab.quadraticCurveTo(F - 0.4, 3.62, F - 0.9, 3.66);
  cab.lineTo(B, 3.66);
  cab.closePath();
  extrude(body, cab, W, bm, 0.14);

  const wind = add(body, new THREE.PlaneGeometry(W * 0.84, 0.9), sh.glass, F - 0.09, 2.68, 0);
  wind.rotation.order = 'YXZ';
  wind.rotation.y = Math.PI / 2;
  wind.rotation.x = -0.207;
  rbox(body, 0.5, 0.1, W * 0.97, sh.plastic, F - 0.16, 3.22, 0);

  for (const s of [-1, 1]) {
    const z = s * (W / 2 + 0.004);
    extrude(body, poly([[F - 1.15, 2.2], [F - 0.22, 2.2], [F - 0.42, 3.05], [F - 1.15, 3.05]]), 0.04, sh.glass, 0.01).position.z = z;
    rbox(body, 0.02, 1.95, 0.02, sh.plastic, F - 1.22, 2.1, z);
    rbox(body, 0.2, 0.05, 0.04, sh.plastic, F - 1.05, 1.95, z);
    rbox(body, 0.1, 0.72, 0.26, sh.plastic, F - 0.06, 2.55, s * (W / 2 + 0.28));
    tube(body, [F - 0.25, 2.9, s * (W / 2)], [F - 0.06, 2.9, s * (W / 2 + 0.28)], 0.025, sh.plastic);
    rbox(body, 0.1, 0.26, 0.42, lampF, F + 0.02, 1.06, s * 0.86);
    rbox(body, 0.06, 0.07, 0.3, sh.amber, F + 0.04, 0.82, s * 0.86);
    tube(body, [F - 1, 3.6, s * 0.8], [F - 1.05, 4.2, s * 0.85], 0.012, sh.plastic);
    for (let i = 0; i < 3; i++) rbox(body, 0.08, 0.05, 0.1, sh.amber, F - 0.55, 3.69, s * (0.3 + i * 0.3));
  }
  rbox(body, 0.12, 0.95, W * 0.66, sh.plastic, F + 0.01, 1.55, 0);
  instanced(
    body,
    new THREE.BoxGeometry(0.05, 0.045, W * 0.62),
    sh.chrome,
    Array.from({ length: 5 }, (_, i) => ({ p: [F + 0.08, 1.18 + i * 0.18, 0] as [number, number, number] })),
  );
  rbox(body, 0.35, 0.4, W, o.semi ? bm : sh.plastic, F - 0.12, 0.8, 0, 0.1);
  rbox(body, 0.03, 0.13, 0.5, sh.chrome, F + 0.07, 0.72, 0);

  const rear = o.semi ? -7 : -4.6;
  const front = B - 0.22;
  const len = front - rear;
  const cx = (front + rear) / 2;
  const floor = 1.42;
  const hh = 2.3;

  if (o.tanker) {
    const tankGeo = new THREE.CylinderGeometry(1.12, 1.12, len, 28);
    tankGeo.rotateZ(Math.PI / 2);
    const tankMesh = add(body, tankGeo, paintMat(0xf8fafc), cx, floor + 1.18, 0);
    tankMesh.scale.set(1, 0.9, 1.04);
    for (const endX of [rear, front]) {
      const cap = add(body, new THREE.SphereGeometry(1.12, 20, 14), paintMat(0xdc2626), endX, floor + 1.18, 0);
      cap.scale.set(0.32, 0.9, 1.04);
    }
    const bandGeo = new THREE.TorusGeometry(1.13, 0.055, 8, 24);
    bandGeo.rotateY(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const bx = rear + 0.6 + (i / 3) * (len - 1.2);
      const b = add(body, bandGeo, paintMat(i % 2 === 0 ? 0x0f4c9c : 0xdc2626), bx, floor + 1.18, 0);
      b.scale.set(1, 0.9, 1.04);
    }
  } else {
    const cargo = o.tarp != null ? tarpMat(o.tarp) : paintMat(0xe9ebee);
    rbox(body, len, hh, W, cargo, cx, floor + hh / 2, 0, 0.06);
    for (const s of [-1, 1]) {
      const z = s * (W / 2 + 0.012);
      rbox(body, len, 0.09, 0.03, sh.chrome, cx, floor + 0.05, z);
      rbox(body, len, 0.08, 0.03, sh.chrome, cx, floor + hh - 0.05, z);
      for (const x of [rear + 0.04, front - 0.04]) rbox(body, 0.08, hh, 0.04, sh.chrome, x, floor + hh / 2, z);
      if (o.tarp != null) {
        const n = Math.floor(len / 0.45);
        instanced(
          body,
          new THREE.BoxGeometry(0.05, 0.34, 0.035),
          sh.plastic,
          Array.from({ length: n }, (_, i) => ({ p: [rear + 0.25 + i * 0.45, floor + 0.26, z] as [number, number, number] })),
        );
        instanced(
          body,
          new THREE.BoxGeometry(0.018, hh - 0.5, 0.012),
          cargo,
          Array.from({ length: n }, (_, i) => ({ p: [rear + 0.47 + i * 0.45, floor + 1.3, z] as [number, number, number] })),
        );
      }
    }
  }

  for (const s of [-1, 1]) {
    rbox(body, 0.05, 0.2, 0.34, sh.lampR, rear - 0.02, floor - 0.3, s * 0.9);
    rbox(body, o.semi ? 2.2 : 1.7, 0.07, 0.04, sh.chrome, o.semi ? -1.1 : -0.2, 0.75, s * 1.12);
    rbox(body, o.semi ? 2.2 : 1.7, 0.07, 0.04, sh.chrome, o.semi ? -1.1 : -0.2, 0.98, s * 1.12);
    const tank = add(body, new THREE.CylinderGeometry(0.34, 0.34, 0.9, 18), sh.chrome, o.semi ? 1.1 : 1.05, 0.72, s * 0.9);
    tank.rotation.z = Math.PI / 2;
  }
  rbox(body, F - rear - 0.6, 0.24, 1, sh.plastic, (F + rear) / 2 - 0.3, 0.94, 0);
  rbox(body, len, 0.1, W * 0.96, sh.plastic, cx, floor - 0.05, 0);

  const xs = o.semi ? [F - 0.65, 0.1, -4, -5.05, -6.1] : [F - 0.65, -2.1, -3.3];
  const wheels = buildSpinningWheels(
    body,
    xs.flatMap((x) => [
      [x, r, 1.02] as [number, number, number],
      [x, r, -1.02] as [number, number, number],
    ]),
    r,
    0.38,
    8,
  );
  for (const x of xs.slice(1)) {
    for (const s of [-1, 1]) {
      const t = add(body, new THREE.TorusGeometry(0.62, 0.05, 7, 18, Math.PI), sh.plastic, x, r, s * 1.04);
      t.scale.z = 3;
    }
  }
  addHeadBeams(body, F + 0.08, 1.06, [0.86, -0.86], 7);
  return { body, wheels, fuelCap: [1.05, 0.88, W / 2 + 0.04] };
}

function buildBus(color: number, lampF: THREE.MeshStandardMaterial): { body: THREE.Group; wheels: THREE.Object3D[]; fuelCap: [number, number, number] } {
  const sh = getShared();
  const body = new THREE.Group();
  const bm = paintMat(color);
  const cream = paintMat(0xf1f5f9);
  const r = 0.48;
  const L = 9.4;
  const W = 2.42;
  rbox(body, L, 2.35, W, bm, 0, 1.62, 0, 0.14);
  rbox(body, L - 0.1, 0.62, W + 0.02, cream, 0, 0.92, 0, 0.08);
  rbox(body, L - 0.4, 0.96, W + 0.04, sh.glass, 0.05, 1.98, 0, 0.05);
  rbox(body, 0.12, 1.12, W * 0.9, sh.glass, L / 2 - 0.04, 1.95, 0, 0.04);
  rbox(body, 0.18, 0.18, W * 0.72, sh.amber, L / 2 - 0.01, 2.66, 0, 0.03);
  for (const s of [-1, 1]) {
    rbox(body, 0.1, 0.2, 0.36, lampF, L / 2, 0.88, s * 0.86);
    rbox(body, 0.06, 0.24, 0.26, sh.lampR, -L / 2, 1.0, s * 0.9);
  }
  rbox(body, 2.4, 0.24, 1.35, sh.plastic, 0.8, 2.9, 0, 0.06);
  const xs = [2.8, -2.5];
  const wheels = buildSpinningWheels(
    body,
    xs.flatMap((x) => [
      [x, r, 1.02] as [number, number, number],
      [x, r, -1.02] as [number, number, number],
    ]),
    r,
    0.34,
    8,
  );
  addHeadBeams(body, L / 2 + 0.06, 0.88, [0.86, -0.86], 6.5);
  return { body, wheels, fuelCap: [-1.4, 1.05, W / 2 + 0.04] };
}

interface MotoCfg {
  type: 'sport' | 'naked' | 'scooter' | 'trail' | 'cub';
  color: number;
}

function buildMoto(o: MotoCfg, lampF: THREE.MeshStandardMaterial): { body: THREE.Group; wheels: THREE.Object3D[]; fuelCap: [number, number, number] } {
  const sh = getShared();
  const body = new THREE.Group();
  const bm = paintMat(o.color);
  const sc = o.type === 'scooter' || o.type === 'cub';
  const r = sc ? 0.27 : 0.31;
  const fx = 0.67;
  const rx = -0.64;

  const wheels = buildSpinningWheels(
    body,
    [
      [fx, r, 0],
      [rx, r, 0],
    ],
    r,
    0.11,
    o.type === 'trail' || o.type === 'cub' ? 14 : 6,
  );
  for (const s of [-1, 1]) {
    tube(body, [fx, r, s * 0.09], [0.4, 1, s * 0.09], 0.028, sh.chrome);
    tube(body, [rx, r, s * 0.09], [-0.12, 0.45, s * 0.09], 0.035, sh.plastic);
    tube(body, [0.36, 1.08, 0], [0.32, 1.12, s * 0.34], 0.018, sh.plastic);
    tube(body, [0.32, 1.12, s * 0.25], [0.31, 1.12, s * 0.38], 0.032, sh.rubber);
    tube(body, [0.34, 1.13, s * 0.2], [0.3, 1.27, s * 0.35], 0.009, sh.chrome);
    rbox(body, 0.04, 0.07, 0.11, sh.plastic, 0.3, 1.29, s * 0.37);
  }
  const part = (pts: [number, number][], w: number, m: THREE.Material = bm, b = 0.05) => extrude(body, poly(pts), w, m, b);
  rbox(body, 0.38, 0.3, 0.24, sh.plastic, -0.04, 0.43, 0, 0.09);
  const ex = add(body, new THREE.CylinderGeometry(0.045, 0.065, 0.6, 14), sh.chrome, -0.52, 0.38, 0.17);
  ex.rotation.z = Math.PI / 2 - 0.14;
  if (sc) {
    part([[0.2, 0.3], [0.44, 0.5], [0.54, 0.86], [0.44, 1.02], [0.3, 0.94], [0.3, 0.55], [0.1, 0.38], [-0.2, 0.38], [-0.2, 0.28]], o.type === 'cub' ? 0.24 : 0.34);
    part([[-0.18, 0.36], [-0.22, 0.73], [-0.82, 0.83], [-0.95, 0.72], [-0.62, 0.5]], 0.32);
    rbox(body, 0.68, 0.09, 0.25, sh.rubber, -0.46, 0.82, 0, 0.045);
    if (o.type === 'cub') {
      part([[0.44, 0.86], [0.3, 0.45], [0.14, 0.5], [0.28, 0.9]], 0.3, paintMat(0xe9e6da));
      rbox(body, 0.3, 0.04, 0.22, sh.chrome, -0.9, 0.86, 0);
    }
  } else {
    part([[-0.18, 0.68], [-0.1, 0.94], [0.14, 1.02], [0.36, 0.9], [0.3, 0.66]], 0.3, bm, 0.09);
    part([[-0.18, 0.66], [-0.18, 0.76], [-0.84, o.type === 'trail' ? 0.98 : 0.96], [-0.9, 0.9], [-0.45, 0.64]], 0.2);
    part([[-0.62, 0.86], [-0.55, 0.9], [-0.14, 0.8], [0.0, 0.82], [-0.02, 0.74], [-0.5, 0.76]], 0.2, sh.rubber, 0.04);
    tube(body, [0.34, 0.86, 0], [-0.04, 0.45, 0], 0.05, sh.plastic);
    if (o.type === 'sport') {
      part([[0.62, 0.78], [0.56, 0.98], [0.3, 0.92], [0.0, 0.72], [-0.14, 0.4], [0.22, 0.28], [0.46, 0.5]], 0.36, bm, 0.07);
      part([[0.55, 0.96], [0.42, 1.16], [0.34, 0.98]], 0.2, sh.glass, 0.03);
    }
  }
  if (o.type === 'trail') {
    part([[0.4, 0.66], [0.98, 0.72], [0.95, 0.77], [0.4, 0.76]], 0.18, bm, 0.02);
    part([[0.42, 0.8], [0.5, 1.08], [0.37, 1.08]], 0.24, bm, 0.04);
  } else {
    part([[fx - 0.3, r + 0.24], [fx, r + 0.38], [fx + 0.29, r + 0.19], [fx, r + 0.32]], 0.15, bm, 0.02);
  }
  const hy = sc ? 0.99 : 1;
  add(body, new THREE.SphereGeometry(0.085, 14, 10), lampF, sc ? 0.5 : o.type === 'sport' ? 0.57 : 0.44, hy, 0).scale.x = 0.7;
  if (!sc && o.type !== 'sport') rbox(body, 0.1, 0.2, 0.2, bm, 0.4, hy, 0, 0.05);
  rbox(body, 0.05, 0.06, 0.12, sh.lampR, o.type === 'sport' ? -0.88 : -0.93, sc ? 0.74 : 0.92, 0);
  addHeadBeams(body, sc ? 0.56 : 0.62, hy, [0], 2.8, 0.55);

  // Add seated rider figure for realistic station gameplay
  addMotoRider(body, sc, o.color);
  return { body, wheels, fuelCap: sc ? [-0.36, 0.82, 0.18] : [0.05, 0.95, 0.16] };
}

// ---------- Exact Catalog Presets from kendaraan-juragan-bensin_63e0f5c5.html ----------
const SEDAN_BASE = { L: 4.7, W: 1.82, r: 0.34, wb: 2.75, hood: 0.86, belt: 1.02, roof: 1.45, ws: 1, rear: -1.35, rt: -0.72, ft: 0.25, deck: 1.04 };
const SUV_BASE = { L: 4.6, W: 1.9, r: 0.41, wb: 2.75, hood: 1.1, belt: 1.24, roof: 1.86, ws: 1.05, rear: -2.22, rt: -2.05, ft: 0.55, rails: true, grille: 0.5, grilleH: 0.3 };
const MPV_BASE = { L: 4.9, W: 1.9, r: 0.37, wb: 3, hood: 1.02, belt: 1.18, roof: 1.94, ws: 1.6, rear: -2.38, rt: -2.25, ft: 0.85, grille: 0.62, grilleH: 0.45 };
const HATCH_BASE = { L: 3.9, W: 1.7, r: 0.31, wb: 2.45, hood: 0.86, belt: 1.03, roof: 1.52, ws: 0.95, rear: -1.88, rt: -1.6, ft: 0.25 };

const CAR_VARIANTS: { label: string; cfg: Omit<CarCfg, 'color'>; color: number }[] = [
  { label: 'Sedan', cfg: SEDAN_BASE, color: 0x56687c },
  { label: 'Hatchback Merah', cfg: HATCH_BASE, color: 0xc4161c },
  { label: 'Hatchback Lime', cfg: { ...HATCH_BASE, roofColor: 0x101114 }, color: 0xb6c914 },
  { label: 'City Car', cfg: { ...HATCH_BASE, L: 3.6, W: 1.62, wb: 2.35, ws: 0.8, rear: -1.72, rt: -1.55, hood: 0.9 }, color: 0x222428 },
  { label: 'Pikap Kabin Ganda', cfg: { ...SUV_BASE, L: 5.25, wb: 3.2, rear: -0.85, rt: -0.75, ft: 0.62, ws: 1.25, roof: 1.82, rails: false, bed: true }, color: 0x545a62 },
  { label: 'Coupe Sport', cfg: { ...SEDAN_BASE, L: 4.35, r: 0.33, wb: 2.55, hood: 0.78, belt: 0.93, roof: 1.27, ws: 0.6, rear: -1.45, rt: -0.8, ft: -0.05, deck: 0.94, spoiler: true, spokes: 10 }, color: 0xf4f5f6 },
];

const FAMILY_VARIANTS: { label: string; cfg: Omit<CarCfg, 'color'>; color: number }[] = [
  { label: 'SUV', cfg: { ...SUV_BASE, roofColor: 0x111214 }, color: 0xf0f1f3 },
  { label: 'SUV Besar', cfg: { ...SUV_BASE, L: 4.9, W: 1.98 }, color: 0x8f1418 },
  { label: 'MPV Mewah', cfg: MPV_BASE, color: 0xeceef0 },
  { label: 'MPV Keluarga', cfg: { ...MPV_BASE, L: 4.4, W: 1.75, r: 0.33, wb: 2.75, hood: 0.94, belt: 1.1, roof: 1.7, ws: 1.4, rear: -2.13, rt: -2, ft: 0.7, grille: 0.45, grilleH: 0.26 }, color: 0x14161a },
];

const TRUCK_VARIANTS: { label: string; cfg: TruckCfg }[] = [
  { label: 'Truk Boks Merah', cfg: { color: 0xc81f1a } },
  { label: 'Trailer Hitam', cfg: { color: 0x0d0e11, tarp: 0x1d2026, semi: true } },
  { label: 'Trailer Putih', cfg: { color: 0xeef0f2, tarp: 0xe4e6e8, semi: true } },
];

const MOTO_VARIANTS: { label: string; cfg: MotoCfg }[] = [
  { label: 'Motor Sport', cfg: { type: 'sport', color: 0xc0151b } },
  { label: 'Motor Naked', cfg: { type: 'naked', color: 0x15161a } },
  { label: 'Skutik Merah', cfg: { type: 'scooter', color: 0xb9121a } },
  { label: 'Skutik Biru', cfg: { type: 'scooter', color: 0x1c2b4a } },
  { label: 'Motor Trail', cfg: { type: 'trail', color: 0xd21f1f } },
  { label: 'Motor Bebek Klasik', cfg: { type: 'cub', color: 0x23497a } },
];

const _pickIdx: Record<string, number> = {};
function nextIdx(key: string, len: number): number {
  const n = (_pickIdx[key] ?? 0) % len;
  _pickIdx[key] = (n + 1) % len;
  return n;
}

export function createDetailedVehicleModel(
  kind: VehicleKind | 'tanker',
  bodyColor?: number,
): VehicleRig {
  const sh = getShared();
  const group = new THREE.Group();
  // Wrap geometry so vehicle forward (+X in user file) maps cleanly to game forward (+Z)
  const inner = new THREE.Group();
  inner.rotation.y = -Math.PI / 2;
  group.add(inner);

  const isNight = _activeMode === 'Senja biru';
  const isDusk = _activeMode === 'Sore' || _activeMode === 'Mendung';
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: 0xfff3d6,
    emissiveIntensity: isNight ? 3.6 : isDusk ? 2.4 : 0.7,
    roughness: 0.3,
  });
  _allHeadlights.push(headlightMat);

  let built: { body: THREE.Group; wheels: THREE.Object3D[]; fuelCap: [number, number, number] };
  let label = 'Kendaraan';
  let sirenRed: THREE.MeshStandardMaterial | undefined;
  let sirenBlue: THREE.MeshStandardMaterial | undefined;
  let length = 4.6;

  if (kind === 'tanker') {
    label = 'Truk Tangki BBM';
    built = buildTruck({ color: 0xdc2626, tanker: true }, headlightMat);
    length = 8.4;
  } else if (kind === 'truk') {
    const v = TRUCK_VARIANTS[nextIdx('truk', TRUCK_VARIANTS.length)];
    label = v.label;
    built = buildTruck(v.cfg, headlightMat);
    length = v.cfg.semi ? 10.6 : 8.2;
  } else if (kind === 'bus') {
    label = 'Bus Kota';
    built = buildBus(bodyColor ?? 0x0ea5e9, headlightMat);
    length = 9.4;
  } else if (kind === 'motor') {
    const v = MOTO_VARIANTS[nextIdx('motor', MOTO_VARIANTS.length)];
    label = v.label;
    built = buildMoto(v.cfg, headlightMat);
    length = 2.1;
  } else if (kind === 'keluarga') {
    const v = FAMILY_VARIANTS[nextIdx('keluarga', FAMILY_VARIANTS.length)];
    label = v.label;
    built = buildCar({ ...v.cfg, color: v.color }, headlightMat);
    length = v.cfg.L;
  } else if (kind === 'taksi') {
    label = 'Taksi';
    built = buildCar({ ...SEDAN_BASE, color: bodyColor ?? 0x0284c7 }, headlightMat);
    rbox(built.body, 0.28, 0.14, 0.56, sh.taxiMat, -0.2, 1.54, 0, 0.03);
    length = SEDAN_BASE.L;
  } else if (kind === 'polisi') {
    label = 'Mobil Polisi';
    built = buildCar({ ...SEDAN_BASE, color: 0xf8fafc, roofColor: 0x0f172a }, headlightMat);
    sirenRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2, roughness: 0.2 });
    sirenBlue = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 2.2, roughness: 0.2 });
    rbox(built.body, 0.22, 0.12, 0.44, sirenRed, -0.22, 1.54, 0.26, 0.03);
    rbox(built.body, 0.22, 0.12, 0.44, sirenBlue, -0.22, 1.54, -0.26, 0.03);
    length = SEDAN_BASE.L;
  } else if (kind === 'ambulans') {
    label = 'Ambulans';
    built = buildCar({ ...MPV_BASE, color: 0xf8fafc }, headlightMat);
    sirenRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2, roughness: 0.2 });
    sirenBlue = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 2.2, roughness: 0.2 });
    rbox(built.body, 0.24, 0.14, 0.42, sirenRed, 0.4, 2.02, 0.28, 0.03);
    rbox(built.body, 0.24, 0.14, 0.42, sirenBlue, 0.4, 2.02, -0.28, 0.03);
    for (const s of [-1, 1]) {
      const cross = add(built.body, new THREE.PlaneGeometry(0.68, 0.68), sh.crossMat, -0.9, 1.15, s * (MPV_BASE.W / 2 + 0.015));
      cross.rotation.y = s > 0 ? 0 : Math.PI;
    }
    length = MPV_BASE.L;
  } else {
    const v = CAR_VARIANTS[nextIdx('mobil', CAR_VARIANTS.length)];
    label = v.label;
    built = buildCar({ ...v.cfg, color: bodyColor != null && Math.random() < 0.25 ? bodyColor : v.color }, headlightMat);
    length = v.cfg.L;
  }

  inner.add(built.body);

  // Compute radial blurred contact AO decal beneath vehicle (skipped by AO pass via userData.fx)
  inner.updateMatrixWorld(true);
  const b = new THREE.Box3();
  built.body.traverse((m) => {
    const meshObj = m as THREE.Mesh;
    if (meshObj.isMesh && !meshObj.userData.fx) b.expandByObject(meshObj);
  });
  const s = b.getSize(new THREE.Vector3());
  const c = b.getCenter(new THREE.Vector3());
  const aoPlane = new THREE.Mesh(new THREE.PlaneGeometry(s.x * 1.28, s.z * 1.42), sh.aoMat);
  aoPlane.rotation.x = -Math.PI / 2;
  aoPlane.position.set(c.x, 0.012, c.z);
  aoPlane.userData.fx = true;
  inner.add(aoPlane);

  // Convert local fuel cap from inner (+X forward) space to outer (+Z forward) space: (x, y, z) -> (-z, y, x)
  const fuelCapLocal = new THREE.Vector3(-built.fuelCap[2], built.fuelCap[1], built.fuelCap[0]);

  const idlePhase = Math.random() * Math.PI * 2;
  const updateAnimation = (speed: number, dt: number, elapsed: number, turnRate = 0) => {
    // 1. Spin wheels around local Z axis (matches inner +X forward axis!)
    const absSpeed = Math.abs(speed);
    if (absSpeed > 0.02) {
      for (const w of built.wheels) {
        const radius = (w.userData.radius as number) || 0.34;
        w.rotation.z -= (speed * dt) / radius;
        if (w.userData.isFront && kind !== 'motor') {
          w.rotation.y = THREE.MathUtils.lerp(w.rotation.y, THREE.MathUtils.clamp(turnRate * 0.35, -0.38, 0.38), Math.min(1, dt * 8));
        }
      }
    } else {
      for (const w of built.wheels) {
        if (w.userData.isFront && kind !== 'motor') {
          w.rotation.y = THREE.MathUtils.lerp(w.rotation.y, 0, Math.min(1, dt * 6));
        }
      }
    }

    // 2. Engine idle vibration & suspension bob
    if (absSpeed > 0.15) {
      const roadBob = Math.sin(elapsed * 11 + idlePhase) * (kind === 'motor' ? 0.014 : 0.01);
      built.body.position.y = roadBob;
      built.body.rotation.z = Math.sin(elapsed * 7 + idlePhase) * 0.004;
      // Gentle lean on motorcycles when turning or moving
      if (kind === 'motor') {
        const targetLean = THREE.MathUtils.clamp(turnRate * 0.18, -0.22, 0.22);
        built.body.rotation.x = THREE.MathUtils.lerp(built.body.rotation.x, targetLean, Math.min(1, dt * 8));
      } else {
        built.body.rotation.x = THREE.MathUtils.lerp(
          built.body.rotation.x,
          THREE.MathUtils.clamp(turnRate * 0.035, -0.04, 0.04),
          Math.min(1, dt * 6),
        );
      }
    } else {
      const engineVib = Math.sin(elapsed * (kind === 'truk' || kind === 'tanker' || kind === 'bus' ? 28 : 22) + idlePhase);
      built.body.position.y = engineVib * (kind === 'motor' ? 0.003 : 0.0018);
      built.body.rotation.z = 0;
      built.body.rotation.x = THREE.MathUtils.lerp(built.body.rotation.x, 0, Math.min(1, dt * 6));
    }
  };

  return {
    group,
    kind,
    label,
    wheels: built.wheels,
    fuelCapLocal,
    headlightMat,
    sirenRed,
    sirenBlue,
    length,
    updateAnimation,
  };
}
