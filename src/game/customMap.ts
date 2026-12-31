import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type MapAtmosphereMode = 'Cerah' | 'Senja biru' | 'Mendung' | 'Sore';

export interface CustomMapResult {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  colliders: [THREE.Vector3, number][];
  setMode(mode: MapAtmosphereMode): void;
  setPomLevel(tier: 1 | 2 | 3): void;
  getPomLevel(): 1 | 2 | 3;
  update(dt: number, focus: THREE.Vector3, cameraPos: THREE.Vector3): void;
  render(): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

/**
 * Exact 3D map, 3-tier upgradeable POM Bensin (Pom Mini, Pom Bensin Biasa, Pom Bensin Besar),
 * PBR material library, shaders (Fresnel rim, SSS, wind sway), planar reflectors with noise
 * ripples & puddles, volumetric light shafts, contact AO decals + real-time WebGL2 SSAO pass,
 * procedural instancing (foliage & Jakarta skyline), sky FBM cloud shader, Cerah/Senja biru/
 * Mendung/Sore lighting modes, and ACES UnrealBloom post-processing pipeline ported faithfully
 * from the user's index__1__6079a2e0.html.
 */
export function buildCustomMap(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean,
  mobile: boolean,
): CustomMapResult {
  const group = new THREE.Group();
  group.name = 'CustomMap_JuraganBensin';
  scene.add(group);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  /* ---------- procedural noise ---------- */
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = (a: number, b: number) => a + rnd() * (b - a);
  function hash(x: number, y: number): number {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function vnoise(x: number, y: number, p: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const h = (i: number, j: number) => hash(((i % p) + p) % p, ((j % p) + p) % p);
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
  }
  function fbm(x: number, y: number, f: number): number {
    let s = 0;
    let a = 0.5;
    let p = f;
    for (let o = 0; o < 4; o++) {
      s += a * vnoise(x * p, y * p, p);
      p *= 2;
      a *= 0.5;
    }
    return s / 0.94;
  }

  /* ---------- PBR textures: albedo, bump, roughness ---------- */
  const maxAniso = Math.min(8, Math.max(1, renderer.capabilities.getMaxAnisotropy() || 1));
  function canvasTex(
    n: number,
    fn: (u: number, v: number) => number[],
    srgb = false,
  ): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d')!;
    const d = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = fn(x / n, y / n);
        const i = (y * n + x) * 4;
        d.data[i] = v[0];
        d.data[i + 1] = v[1];
        d.data[i + 2] = v[2];
        d.data[i + 3] = 255;
      }
    }
    g.putImageData(d, 0, 0);
    const t = track(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const gray = (v: number) => {
    const k = Math.max(0, Math.min(255, v * 255));
    return [k, k, k];
  };

  interface PbrOpts {
    kind?: string;
    rough?: number;
    metal?: number;
    bump?: number;
    vary?: number;
    size?: number;
    emissive?: number;
    ei?: number;
    n?: number;
  }
  function pbr(color: number, o: PbrOpts = {}): THREE.MeshStandardMaterial {
    const {
      kind = 'noise',
      rough = 0.8,
      metal = 0,
      bump = 1,
      vary = 0.12,
      size = 4,
      emissive,
      ei = 1,
      n = 256,
    } = o;
    const c = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    const height = (u: number, v: number) => {
      if (kind === 'tile') {
        const a = (u * 4) % 1;
        const b = (v * 4) % 1;
        return a < 0.02 || b < 0.02 ? 0 : 0.7 + 0.3 * fbm(u, v, 8);
      }
      if (kind === 'paver') {
        const row = Math.floor(v * 8);
        const a = (u * 4 + (row % 2) * 0.5) % 1;
        const b = (v * 8) % 1;
        return a < 0.04 || b < 0.07 ? 0 : 0.6 + 0.4 * fbm(u, v, 16);
      }
      if (kind === 'wood') {
        const a = (u * 8) % 1;
        return a < 0.07 ? 0 : 0.6 + 0.4 * fbm(u * 8, v, 4);
      }
      if (kind === 'stone') {
        const row = Math.floor(v * 10);
        const a = (u * 3 + hash(row, 1)) % 1;
        const b = (v * 10) % 1;
        return a < 0.03 || b < 0.12 ? 0 : 0.2 + 0.8 * hash(row, Math.floor(u * 3 + hash(row, 1))) * 0.7 + 0.3 * fbm(u, v, 16);
      }
      if (kind === 'roof') {
        const a = (u * 10) % 1;
        const b = (v * 10) % 1;
        return b * 0.8 + (a < 0.08 ? 0 : 0.2);
      }
      if (kind === 'asphalt') return fbm(u, v, 64) * 0.6 + hash(u * 997, v * 991) * 0.4;
      return fbm(u, v, 8) * 0.7 + fbm(u, v, 48) * 0.3;
    };
    const hBuf = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        hBuf[y * n + x] = height(x / n, y / n);
      }
    }

    const albedo = canvasTex(
      n,
      (u, v) => {
        const ix = Math.min(n - 1, Math.floor(u * n));
        const iy = Math.min(n - 1, Math.floor(v * n));
        const h = hBuf[iy * n + ix];
        let k = 1 + (fbm(u + 0.37, v + 0.11, 6) - 0.5) * vary * 2;
        if (['tile', 'paver', 'wood', 'stone', 'roof'].includes(kind)) k *= h < 0.05 ? 0.52 : 0.84 + h * 0.28;
        if (kind === 'asphalt') k *= 0.78 + h * 0.42;
        return c.map((x) => Math.min(255, x * k));
      },
      true,
    );
    const bumpT = canvasTex(n, (u, v) => {
      const ix = Math.min(n - 1, Math.floor(u * n));
      const iy = Math.min(n - 1, Math.floor(v * n));
      return gray(hBuf[iy * n + ix]);
    });
    const roughT = canvasTex(n, (u, v) =>
      gray(
        kind === 'asphalt'
          ? 0.8 + (fbm(u + 0.5, v + 0.5, 8) - 0.5) * 0.32
          : 0.75 + (fbm(u + 0.5, v + 0.5, 5) - 0.5) * 0.85,
      ),
    );
    const m = track(
      new THREE.MeshStandardMaterial({
        map: albedo,
        bumpMap: bumpT,
        bumpScale: bump * 0.04,
        roughnessMap: roughT,
        roughness: Math.min(1, rough * (kind === 'asphalt' ? 1.15 : 1.25)),
        metalness: metal,
      }),
    );
    if (emissive !== undefined) {
      m.emissive = new THREE.Color(emissive);
      m.emissiveIntensity = ei;
    }
    m.userData.size = size;
    return m;
  }

  /* fresnel rim (dan subsurface scattering untuk daun) */
  const sunDir = new THREE.Vector3(0.45, 0.55, 0.6).normalize();
  const uni = {
    uRim: { value: new THREE.Color(0x5f86d8) },
    uRimK: { value: 0.35 },
    uSun: { value: sunDir },
    uTime: { value: 0 },
  };
  function enhance<T extends THREE.MeshStandardMaterial>(
    m: T,
    { rim = 1, sss = false, sway = false } = {},
  ): T {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.fragmentShader =
        'uniform vec3 uRim,uSun;uniform float uRimK;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
      float fr=pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),4.0);
      outgoingLight+=uRim*fr*uRimK*${rim.toFixed(2)};
      ${
        sss
          ? `vec3 L=normalize((viewMatrix*vec4(uSun,0.0)).xyz);
      float back=pow(clamp(dot(normalize(vViewPosition),L*-1.0+normal*0.3),0.0,1.0),3.0);
      outgoingLight+=diffuseColor.rgb*vec3(1.3,1.5,0.5)*(back*0.9+0.12*max(dot(-normal,L),0.0));`
          : ''
      }
      #include <opaque_fragment>`,
        );
      if (sway) {
        s.vertexShader =
          'uniform float uTime;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph=instanceMatrix[3].x+instanceMatrix[3].z;
      #else
      float ph=0.0;
      #endif
      transformed.x+=sin(uTime*1.4+ph+position.y*2.0)*0.04*(position.y+0.5);`,
          );
      }
    };
    m.customProgramCacheKey = () => 'e' + rim + sss + sway;
    return m;
  }

  const M = {
    white: pbr(0xe9e6df, { rough: 0.75, bump: 0.6, vary: 0.05 }),
    grey: pbr(0x6d727a, { rough: 0.7, bump: 0.8, vary: 0.07 }),
    dark: pbr(0x34363a, { rough: 0.55, bump: 0.5 }),
    wood: pbr(0x9a6236, { kind: 'wood', rough: 0.5, size: 2, bump: 1.2, vary: 0.2 }),
    travertine: pbr(0xcbbba2, { rough: 0.6, vary: 0.22, size: 5 }),
    stone: pbr(0x74695c, { kind: 'stone', rough: 0.85, size: 3, bump: 4 }),
    marble: pbr(0xd9dbdc, { kind: 'tile', rough: 0.28, size: 6 }),
    concrete: pbr(0x9a988f, { rough: 0.85, vary: 0.22, size: 7 }),
    paver: pbr(0x8d8a84, { kind: 'paver', rough: 0.84, size: 3, bump: 2 }),
    asphalt: pbr(0x3a3e44, { kind: 'asphalt', rough: 0.86, size: 8, bump: 1.8 }),
    grass: pbr(0x527229, { rough: 0.98, vary: 0.34, size: 9, bump: 0.9 }),
    soil: pbr(0x3a2d22, { rough: 1, vary: 0.3 }),
    roof: pbr(0x30343d, { kind: 'roof', rough: 0.45, size: 3, bump: 4 }),
    pool: pbr(0x2a67b0, { kind: 'tile', rough: 0.2, size: 1.6, emissive: 0x0a3f8c, ei: 0.8 }),
    red: pbr(0xc3241f, { rough: 0.35, vary: 0.03 }),
    orange: pbr(0xe8872b, { rough: 0.4, vary: 0.03 }),
    black: pbr(0x121316, { rough: 0.3, vary: 0.02 }),
    trunk: pbr(0x5b4a35, { rough: 1, vary: 0.4, bump: 4, size: 1.5 }),
    chrome: track(new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 1, roughness: 0.22 })),
    glass: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x8fb4d8,
        metalness: 0.1,
        roughness: 0.04,
        transparent: true,
        opacity: 0.24,
        clearcoat: 1,
        depthWrite: false,
      }),
    ),
    paintW: track(new THREE.MeshPhysicalMaterial({ color: 0xd8dde2, metalness: 0.55, roughness: 0.3, clearcoat: 1 })),
    paintK: track(new THREE.MeshPhysicalMaterial({ color: 0x0b0d12, metalness: 0.6, roughness: 0.22, clearcoat: 1 })),
    /* emisif (ditangkap bloom) */
    warm: pbr(0xc99a62, { emissive: 0xffb45a, ei: 0.95, vary: 0.2 }),
    interior: pbr(0xd9b88a, { emissive: 0xffc57a, ei: 0.55, vary: 0.12 }),
    lamp: track(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd9a0, emissiveIntensity: 4 })),
    cool: track(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x9fd8ff, emissiveIntensity: 4 })),
    tail: track(new THREE.MeshStandardMaterial({ color: 0x200000, emissive: 0xff2010, emissiveIntensity: 2.5 })),
    line: track(new THREE.MeshStandardMaterial({ color: 0xe6e4da, roughness: 0.6 })),
    yellow: track(new THREE.MeshStandardMaterial({ color: 0xe7b521, roughness: 0.6 })),
  };
  Object.values(M).forEach((m) =>
    enhance(m, { rim: m === M.paintK || m === M.paintW || m === M.glass ? 2 : 0.6 }),
  );

  /* ---------- builder: geometri statis digabung per material ---------- */
  const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  let T = new THREE.Matrix4();
  let targetParent: THREE.Group = group;
  function add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    g.applyMatrix4(T);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    const s = (mat as THREE.MeshStandardMaterial).userData.size;
    if (s && uv && n) {
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i));
        const ay = Math.abs(n.getY(i));
        const az = Math.abs(n.getZ(i));
        if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
        else if (ax >= az) uv.setXY(i, p.getZ(i) / s, p.getY(i) / s);
        else uv.setXY(i, p.getX(i) / s, p.getY(i) / s);
      }
    }
    for (const k of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    }
    g.morphAttributes = {};
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat)!.push(g);
  }
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) =>
    add(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z, 0, ry, 0);
  const cyl = (m: THREE.Material, x: number, y: number, z: number, r: number, h: number, r2 = r, s = 12) =>
    add(new THREE.CylinderGeometry(r2, r, h, s), m, x, y + h / 2, z);
  function site(x: number, z: number, ry: number, fn: (t: THREE.Matrix4) => void) {
    T = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
    fn(T.clone());
    T = new THREE.Matrix4();
  }
  const wp = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(T);

  /* cahaya palsu, AO kontak, dan cahaya volumetrik */
  function radial(inner: string, outer: string) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, inner);
    gr.addColorStop(1, outer);
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return track(new THREE.CanvasTexture(c));
  }
  const glowMat = track(
    new THREE.MeshBasicMaterial({
      map: radial('rgba(255,190,110,.75)', 'rgba(255,190,110,0)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }),
  );
  const aoMat = track(
    new THREE.MeshBasicMaterial({
      map: radial('rgba(0,0,0,.52)', 'rgba(0,0,0,0)'),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const decalMeshes: THREE.Mesh[] = [];
  function decal(mat: THREE.Material, x: number, y: number, z: number, w: number, d: number, rx = -Math.PI / 2) {
    const geo = track(new THREE.PlaneGeometry(w, d));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(wp(x, y, z));
    m.quaternion.setFromRotationMatrix(T).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)));
    m.renderOrder = 2;
    decalMeshes.push(m);
    targetParent.add(m);
    return m;
  }
  const volU = { uI: { value: 1 } };
  const canopyVolU = { uI: { value: 0.24 } };
  const volVert = `varying vec2 v;varying vec3 n,e;void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);e=-p.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*p;}`;
  const volFrag = `uniform float uI;varying vec2 v;varying vec3 n,e;void main(){float f=pow(abs(dot(normalize(n),normalize(e))),2.2);gl_FragColor=vec4(vec3(1.,.82,.55),f*pow(v.y,1.5)*.22*uI);}`;
  const volMat = track(
    new THREE.ShaderMaterial({
      uniforms: volU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: volVert,
      fragmentShader: volFrag,
    }),
  );
  const canopyVolMat = track(
    new THREE.ShaderMaterial({
      uniforms: canopyVolU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: volVert,
      fragmentShader: volFrag,
    }),
  );
  const volMeshes: THREE.Mesh[] = [];
  function shaft(x: number, y: number, z: number, h: number, r: number, mat: THREE.ShaderMaterial = volMat) {
    const geo = track(new THREE.CylinderGeometry(0.14, r, h, 20, 1, true));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(wp(x, y - h / 2, z));
    m.userData.fx = true;
    volMeshes.push(m);
    targetParent.add(m);
  }
  function downlight(x: number, y: number, z: number, vol = false) {
    cyl(M.lamp, x, y - 0.05, z, 0.12, 0.05);
    if (vol) {
      shaft(x, y, z, y, 1.5);
      decal(glowMat, x, 0.2, z, 4, 4);
    }
  }

  /* planar reflection + noise ripple + fresnel */
  const reflectors: Reflector[] = [];
  const mirrorFallbacks: THREE.Mesh[] = [];
  function mirror(
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    {
      tint,
      strength,
      puddle = 0,
      ripple = 0.006,
      res = mobile ? 384 : 768,
    }: { tint: number; strength: number; puddle?: number; ripple?: number; res?: number },
  ): THREE.Object3D {
    if (isSoftwareGl) {
      // Glossy fallback surface on software WebGL so headless screenshots stay fast & accurate
      const geo = track(new THREE.PlaneGeometry(w, d));
      const fallbackMat = track(
        new THREE.MeshStandardMaterial({
          color: tint,
          roughness: 0.08,
          metalness: 0.65,
          transparent: true,
          opacity: puddle > 0 ? 0.28 : 0.72,
          depthWrite: false,
        }),
      );
      const fm = new THREE.Mesh(geo, fallbackMat);
      fm.rotation.x = -Math.PI / 2;
      fm.position.copy(wp(x, y, z));
      fm.rotation.z = new THREE.Euler().setFromRotationMatrix(T, 'YXZ').y;
      fm.renderOrder = 1;
      targetParent.add(fm);
      mirrorFallbacks.push(fm);
      return fm;
    }

    const shader = {
      name: 'water',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(tint) },
        uS: { value: strength },
        uP: { value: puddle },
        uR: { value: ripple },
      },
      vertexShader: `uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 w;void main(){vUv=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 color,uTint;uniform float uTime,uS,uP,uR;varying vec4 vUv;varying vec3 w;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){
    vec2 q=w.xz*1.2;
    vec2 o=vec2(n(q+uTime*.6)-n(q*1.7-uTime*.4),n(q.yx-uTime*.5))-.5;
    vec4 uv=vUv;uv.xy+=o*uR*4.*uv.w;
    vec3 r=texture2DProj(tDiffuse,uv).rgb;
    float fr=.25+.75*pow(1.-clamp(dot(vec3(0,1,0),normalize(cameraPosition-w)),0.,1.),3.);
    float pm=mix(1.,smoothstep(.35,.68,n(w.xz*.2)*.7+n(w.xz*.7)*.3),uP);
    gl_FragColor=vec4(mix(uTint,r,uS*fr*1.4),mix(.55,.9,fr)*pm);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
    };
    const geo = track(new THREE.PlaneGeometry(w, d));
    const m = new Reflector(geo, { textureWidth: res, textureHeight: res, shader, clipBias: 0.003 });
    m.rotation.x = -Math.PI / 2;
    m.position.copy(wp(x, y, z));
    m.rotation.z = new THREE.Euler().setFromRotationMatrix(T, 'YXZ').y;
    const mat = m.material as THREE.ShaderMaterial;
    mat.transparent = true;
    mat.depthWrite = false;
    m.renderOrder = 1;
    targetParent.add(m);
    reflectors.push(m);
    track(m.getRenderTarget());
    track(mat);
    return m;
  }

  /* ---------- kendaraan statis map ---------- */
  function car(paint: THREE.Material) {
    const prof = (pts: number[][], w: number) => {
      const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 3 });
      g.translate(0, 0, -w / 2);
      g.rotateY(-Math.PI / 2);
      return g;
    };
    add(prof([[-2.1, 0.4], [2.1, 0.4], [2.2, 0.75], [1.9, 0.95], [0.9, 1.08], [-1.6, 1.12], [-2.15, 1]], 1.7), paint);
    add(prof([[-1.5, 1.1], [-0.95, 1.6], [0.2, 1.62], [1.05, 1.08]], 1.5), M.black);
    box(paint, 0, 1.6, -0.4, 1.45, 0.09, 1.2);
    for (const x of [-0.86, 0.86]) {
      for (const z of [-1.35, 1.35]) {
        add(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20), M.black, x, 0.38, z, 0, 0, Math.PI / 2);
        add(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8), M.chrome, x, 0.38, z, 0, 0, Math.PI / 2);
      }
    }
    for (const x of [-0.6, 0.6]) {
      box(M.lamp, x, 0.72, 2.26, 0.4, 0.12, 0.05);
      box(M.tail, x, 0.82, -2.24, 0.4, 0.12, 0.05);
    }
    box(M.black, 0, 0.5, 2.27, 0.9, 0.22, 0.04);
  }
  function motor() {
    for (const z of [-0.65, 0.65]) {
      add(new THREE.TorusGeometry(0.28, 0.09, 8, 20), M.black, 0, 0.37, z, 0, Math.PI / 2, 0);
    }
    box(M.black, 0, 0.45, -0.1, 0.3, 0.35, 1.1);
    box(M.paintW, 0, 0.7, -0.45, 0.34, 0.28, 0.6);
    box(M.black, 0, 0.98, -0.3, 0.3, 0.12, 0.75);
    add(new THREE.BoxGeometry(0.3, 0.75, 0.2), M.paintW, 0, 0.8, 0.5, -0.3);
    cyl(M.black, 0, 1.15, 0.4, 0.04, 0.15);
    box(M.chrome, 0, 1.26, 0.36, 0.75, 0.05, 0.05);
    box(M.lamp, 0, 1.1, 0.55, 0.18, 0.12, 0.08);
    box(M.tail, 0, 0.8, -0.78, 0.2, 0.08, 0.04);
  }

  /* ---------- tanaman (procedural instancing) ---------- */
  const leafTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 170; i++) {
      const a = rnd() * 6.28;
      const r = Math.sqrt(rnd()) * 108;
      g.save();
      g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      g.rotate(rnd() * 6.28);
      const l = (150 + rnd() * 105) | 0;
      g.fillStyle = `rgb(${l},${l},${l})`;
      g.beginPath();
      g.ellipse(0, 0, 19, 8, 0, 0, 7);
      g.fill();
      g.restore();
    }
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const leafGeo = (() => {
    const a: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const p = new THREE.PlaneGeometry(1.25, 1.25);
      p.rotateX(R(-1.2, 1.2));
      p.rotateY(i * 0.7);
      p.translate(R(-0.3, 0.3), R(-0.3, 0.3), R(-0.3, 0.3));
      const n = p.attributes.normal;
      const q = p.attributes.position;
      for (let j = 0; j < n.count; j++) {
        const v = new THREE.Vector3().fromBufferAttribute(q, j).add(new THREE.Vector3(0, 0.4, 0)).normalize();
        n.setXYZ(j, v.x, v.y, v.z);
      }
      a.push(p);
    }
    const merged = track(mergeGeometries(a)!);
    a.forEach((g) => g.dispose());
    return merged;
  })();
  const leafMat = track(
    enhance(
      new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }),
      { rim: 0.4, sss: true, sway: true },
    ),
  );
  const frondGeo = (() => {
    const g = track(new THREE.PlaneGeometry(0.9, 3.2, 1, 8));
    g.translate(0, 1.6, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / 3.2;
      p.setX(i, p.getX(i) * Math.sin(Math.min(1, t * 0.95 + 0.05) * Math.PI) * 1.1);
      p.setZ(i, t * 2.6);
      p.setY(i, t * 2.4 - t * t * 2.3);
    }
    g.computeVertexNormals();
    return g;
  })();
  const frondTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 512;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#ddd';
    g.lineWidth = 9;
    g.lineCap = 'round';
    for (let y = 10; y < 500; y += 17) {
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(64, y + 26);
        g.lineTo(64 + s * 62, y);
        g.stroke();
      }
    }
    g.fillStyle = '#bbb';
    g.fillRect(61, 0, 6, 512);
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const frondMat = track(
    enhance(
      new THREE.MeshStandardMaterial({
        color: 0x5b9238,
        map: frondTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.7,
      }),
      { rim: 0.4, sss: true },
    ),
  );

  const leaves: [THREE.Matrix4, THREE.Color][] = [];
  const fronds: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  function leaf(x: number, y: number, z: number, s: number, color: number) {
    dummy.position.copy(wp(x, y, z));
    dummy.scale.setScalar(s);
    dummy.rotation.set(R(-0.3, 0.3), R(0, 6.3), R(-0.3, 0.3));
    dummy.updateMatrix();
    leaves.push([dummy.matrix.clone(), new THREE.Color(color).offsetHSL(R(-0.02, 0.02), 0, R(-0.05, 0.05))]);
  }
  const greens = [0x2f5d2a, 0x3f7030, 0x274d26, 0x4c7a2e];
  const pick = <A,>(a: A[]): A => a[(rnd() * a.length) | 0];
  function tree(x: number, z: number, h = 5, r = 2) {
    cyl(M.trunk, x, 0, z, 0.22, h * 0.7, 0.1, 7);
    const c = pick(greens);
    for (let i = 0; i < 11; i++) leaf(x + R(-r, r) * 0.7, h * R(0.65, 1.15), z + R(-r, r) * 0.7, R(1.2, 2), c);
  }
  function bush(x: number, z: number, s = 1, c = pick(greens), y = 0) {
    leaf(x, y + s * 0.45, z, s, c);
    leaf(x + R(-0.3, 0.3), y + s * 0.75, z + R(-0.3, 0.3), s * 0.7, c);
  }
  function pine(x: number, z: number, h: number) {
    cyl(M.trunk, x, 0, z, 0.25, h * 0.5, 0.1, 6);
    for (let i = 0; i < 9; i++) leaf(x, h * 0.25 + i * h * 0.085, z, (9 - i) * 0.3 + 0.5, 0x1f4028);
  }
  function palm(x: number, z: number, h: number) {
    cyl(M.trunk, x, 0, z, 0.24, h, 0.13, 9);
    const n = 11;
    for (let i = 0; i < n; i++) {
      dummy.position.copy(wp(x, h - 0.1, z));
      dummy.rotation.set(R(-0.35, 0.15), (i / n) * 6.28, 0, 'YXZ');
      dummy.scale.setScalar(R(0.8, 1.1) * Math.min(1, h / 5));
      dummy.updateMatrix();
      fronds.push(dummy.matrix.clone());
    }
  }

  function meshBins(parent: THREE.Group) {
    for (const [m, l] of bins) {
      if (l.length === 0) continue;
      const merged = mergeGeometries(l, false);
      l.forEach((g) => g.dispose());
      if (!merged) continue;
      track(merged);
      const me = new THREE.Mesh(merged, m);
      const flat = m === M.glass || m === M.lamp || m === M.cool || m === M.line || m === M.yellow;
      me.castShadow = !isSoftwareGl && !flat && m !== M.grass;
      me.receiveShadow = true;
      if (m === M.glass) me.renderOrder = 3;
      parent.add(me);
    }
  }
  function plants(parent: THREE.Group, lv: [THREE.Matrix4, THREE.Color][], fr: THREE.Matrix4[]) {
    if (lv.length > 0) {
      const im = new THREE.InstancedMesh(leafGeo, leafMat, lv.length);
      lv.forEach(([mat4, col], i) => {
        im.setMatrixAt(i, mat4);
        im.setColorAt(i, col);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = !isSoftwareGl;
      im.receiveShadow = true;
      im.customDepthMaterial = track(
        new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.45 }),
      );
      parent.add(im);
    }
    if (fr.length > 0) {
      const f = new THREE.InstancedMesh(frondGeo, frondMat, fr.length);
      fr.forEach((mat4, i) => f.setMatrixAt(i, mat4));
      f.instanceMatrix.needsUpdate = true;
      f.computeBoundingSphere();
      f.castShadow = !isSoftwareGl;
      f.customDepthMaterial = track(
        new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frondTex, alphaTest: 0.4 }),
      );
      parent.add(f);
    }
  }

  /* ---------- dunia ---------- */
  box(M.grass, 0, -1.0, -110, 700, 1, 720);
  box(M.asphalt, 0, -0.2, -80, 14, 0.25, 440);
  for (const s of [-1, 1]) {
    box(M.yellow, s * 6.1, 0.052, -80, 0.2, 0.004, 440);
    box(M.line, s * 6.55, 0.052, -80, 0.08, 0.004, 440);
    box(M.concrete, s * 7.15, -0.2, -80, 0.3, 0.45, 440);
    box(M.paver, s * 8.6, -0.2, -80, 2.6, 0.38, 440);
  }
  for (let z = 136; z > -295; z -= 7) box(M.line, 0, 0.052, z, 0.18, 0.004, 3);
  // genangan reflektif di jalan basah
  const roadMirror = mirror(12, 90, 0, 0.062, 5, {
    tint: 0x20262e,
    strength: 0.7,
    puddle: 1,
    ripple: 0.002,
    res: mobile ? 384 : 768,
  });
  roadMirror.userData.wet = true;
  // lampu jalan
  for (let z = 110, i = 0; z > -270; z -= 32, i++) {
    const s = i % 2 ? 1 : -1;
    site(s * 7.7, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      cyl(M.paintW, 0, 0, 0, 0.14, 8, 0.09, 8);
      add(new THREE.TorusGeometry(1.2, 0.07, 6, 12, Math.PI / 2), M.paintW, 0, 8, 1.2, 0, Math.PI / 2, 0);
      box(M.paintW, 0, 9.14, 1.7, 0.35, 0.14, 1);
      box(M.lamp, 0, 9.1, 1.9, 0.25, 0.04, 0.6);
      shaft(0, 9.1, 1.9, 9, 2.6);
      decal(glowMat, 0, 0.09, 2.4, 6, 6);
    });
  }

  /* 1. Vila mewah + kolam renang (gambar 1) */
  site(-30, 45, Math.PI / 2, () => {
    box(M.marble, 0, 0, 7, 36, 0.3, 10);
    box(M.marble, -13, 0, 17, 10, 0.3, 10);
    box(M.marble, 13.5, 0, 17, 9, 0.3, 10);
    box(M.marble, 0, 0, 21.2, 17, 0.3, 1.6);
    box(M.marble, 0, 0, -3, 36, 0.3, 10);
    box(M.pool, 0.5, -0.18, 16.2, 17, 0.2, 8.4);
    mirror(17, 8.4, 0.5, 0.16, 16.2, { tint: 0x0b3c78, strength: 0.75, ripple: 0.01 });
    for (let x = -7; x <= 8; x += 3) box(M.cool, x, 0.17, 11.95, 0.3, 0.07, 0.06);
    for (let i = 0; i < 3; i++) box(M.marble, -6.5, 0.1 - i * 0.02, 12.4 + i * 0.6, 4, 0.07, 0.55);
    box(M.white, -14, 0, 3, 2, 13, 2.4);
    box(M.white, -9.4, 0, 0, 1.4, 13, 3);
    box(M.white, -11.5, 11.6, 1.4, 7, 1.6, 6);
    box(M.warm, -11.7, 0.3, -1.4, 3, 11.2, 0.2);
    box(M.glass, -11.7, 0.3, -1, 3.2, 11.2, 0.05);
    box(M.white, -7, 0, -4, 3.6, 12, 8);
    box(M.white, 2, 0, -8.6, 15, 11, 1);
    box(M.white, 9.7, 0, -4, 0.8, 11, 8);
    box(M.white, 1.5, 11, -2, 17.4, 1.9, 13);
    box(M.white, -6, 10.4, -2, 6, 2, 10);
    box(M.interior, 2, 0.3, -7.9, 14.4, 4.6, 0.3);
    box(M.wood, 2, 0.3, -3.8, 14.4, 0.08, 8);
    box(M.white, 1.8, 5, -1, 16, 0.7, 10);
    box(M.interior, 2, 5.7, -7.9, 14.4, 5.2, 0.3);
    for (let x = -4.8; x <= -2.2; x += 0.35) {
      box(M.white, x, 5.8, 0.3, 0.12, 5, 0.35);
      box(M.warm, x + 0.17, 5.8, 0, 0.1, 5, 0.05);
    }
    for (let x = -1.8; x <= 9.4; x += 2.8) {
      box(M.black, x, 5.7, 0, 0.1, 5.3, 0.12);
      box(M.black, x, 0.3, 1, 0.08, 4.7, 0.1);
    }
    box(M.glass, 3.8, 5.7, 0, 11.2, 5.3, 0.04);
    box(M.glass, 3.8, 0.3, 1, 11.2, 4.7, 0.04);
    box(M.glass, 1.8, 5.7, 3.9, 16, 1.15, 0.05);
    box(M.black, 1.8, 6.85, 3.9, 16, 0.08, 0.08);
    for (let x = -6.2; x <= 9.9; x += 2.68) box(M.black, x, 5.7, 3.9, 0.07, 1.2, 0.07);
    box(M.orange, 2, 0.4, -4, 4, 0.55, 1.3);
    box(M.orange, 2, 0.9, -4.6, 4, 0.8, 0.3);
    box(M.wood, 2, 0.4, -2.2, 2, 0.4, 1);
    for (let i = 0; i < 14; i++) box(M.red, -0.5 + R(-0.7, 0.7), 3.6 + R(-0.4, 0.7), -2 + R(-0.5, 0.5), 0.42, 0.42, 0.42);
    box(M.white, 14.5, 0, -5, 9, 9, 7);
    box(M.warm, 14.5, 0.3, -1.4, 8, 3.6, 0.1);
    box(M.glass, 14.5, 0.3, -1.2, 8, 3.6, 0.04);
    box(M.warm, 14, 5, -1.4, 6, 3.2, 0.1);
    box(M.glass, 14, 5, -1.2, 6, 3.2, 0.04);
    box(M.white, 14.5, 4.2, -2, 9.4, 0.5, 4);
    box(M.glass, 14.5, 4.7, 0, 9.4, 1, 0.05);
    for (let x = 10.5; x < 19; x += 2) {
      box(M.black, x, 0.3, -1.15, 0.09, 3.7, 0.08);
      box(M.black, x, 5, -1.15, 0.09, 3.2, 0.08);
    }
    for (const x of [-5, -1, 3, 7]) {
      downlight(x, 11, 2.8);
      downlight(x, 5, 3.2, x === 3);
    }
    for (const x of [-14, -13, -7.5]) decal(glowMat, x, 2, x < -10 ? 4.23 : 1.55, 1.6, 5, 0);
    palm(11.5, 2.5, 3.4);
    for (let x = 10; x < 15; x += 0.8) bush(x, 2.3 + R(-0.4, 0.4), R(0.6, 1.2));
    for (let x = -13; x < -10; x += 0.7) bush(x, 3, 0.8);
    for (let x = -18; x <= 19; x += 3.2) tree(x, -13 + R(-2, 2), R(6, 9), 2.4);
  });

  /* 2. Rumah mewah 3 lantai tropis (gambar 4) */
  site(-24, -10, Math.PI / 2, () => {
    box(M.paver, 0, 0, 5, 28, 0.14, 12);
    box(M.dark, -1, 0, -7, 22, 0.4, 10);
    for (let f = 0; f < 3; f++) {
      const y = f * 4.2 + 0.4;
      box(M.interior, -1, y, -9, 21, 3.6, 0.3);
      box(M.dark, -1, y + 3.6, -6.5, 22, 0.6, 8);
      box(M.wood, -1, y + 3.55, -2.2, 21.4, 0.06, 1.8);
      for (const [x, w] of [
        [-7.5, 6],
        [0, 5],
        [6, 4],
      ] as [number, number][]) {
        box(M.glass, x, y, -3 + (f === 2 ? -0.3 : 0), w, 3.5, 0.05);
        for (let k = -w / 2; k <= w / 2 + 0.01; k += w / 4) box(M.black, x + k, y, -2.95, 0.09, 3.55, 0.1);
        box(M.warm, x, y + 3.15, -5.5, w * 0.7, 0.08, 0.3);
        box(M.wood, x + R(-1, 1), y, -7, 2, 1, 1);
        downlight(x, y + 3.55, -1.8, f === 0 && x === 0);
      }
      if (f) {
        box(M.glass, -6, y, -1.2, 7.5, 1.1, 0.05);
        box(M.black, -6, y + 1.1, -1.2, 7.5, 0.07, 0.07);
      }
    }
    box(M.travertine, -3.2, 4.4, -2, 1, 9.2, 3);
    box(M.travertine, 8.4, 8.6, -2, 1, 5, 3);
    box(M.travertine, 2.6, 13.2, -3, 12.6, 0.9, 4.4);
    box(M.travertine, 2.6, 8.4, -2, 12.6, 0.45, 2.4);
    box(M.grey, -12, 0, -5, 0.8, 13.6, 7);
    box(M.grey, -7.6, 12.6, -3, 9.6, 1, 4);
    box(M.grey, 3.6, 4.2, -1.6, 0.6, 4.4, 2.4);
    box(M.grey, 6.6, 4, -1.4, 6, 0.5, 2.6);
    for (let x = -11.4; x < -8.6; x += 0.3) box(M.wood, x, 9, -2, 0.14, 3.6, 0.3);
    for (let x = 5.3; x < 7.9; x += 0.3) box(M.wood, x, 8.9, -2.4, 0.14, 4.3, 0.3);
    box(M.stone, 10.6, 0, -3, 1.4, 15, 2.4);
    for (let x = 8.6; x < 10; x += 0.35) box(M.warm, x, 0.6, -3.2, 0.06, 7, 0.05);
    box(M.wood, 1, 3.5, -0.8, 5, 0.3, 3);
    box(M.wood, 1, 0.4, -2.8, 1.8, 3, 0.2);
    box(M.travertine, -5, 0, 4, 15, 2.8, 0.5);
    for (const x of [-9, -4, 1]) box(M.stone, x, 0, 4.3, 0.5, 2.8, 0.1);
    box(M.soil, -5, 0, 6, 15, 0.4, 3);
    for (let i = 0; i < 110; i++) bush(R(-12, 2), R(4.8, 7.4), R(0.5, 1.3), pick(greens), 0.2);
    for (let x = -12; x < 2; x += 1.1) bush(x, 3.7, 0.9, 0x35602b, 2.4);
    for (const x of [-7, -2.5]) {
      tree(x, 6, 3.6, 1.3);
      decal(glowMat, x, 1.7, 4.27, 2.6, 3.6, 0);
    }
    for (let i = 0; i < 9; i++) leaf(-4 + R(-1, 1), R(3, 3.8), 6 + R(-0.6, 0.6), 0.45, 0xe58aa0);
    palm(-12.6, 6, 8);
    palm(14, 6, 6);
    box(M.paintW, 8, 3.2, 3, 8, 0.15, 6);
    for (const x of [4.2, 11.8]) box(M.travertine, x, 0, 0.5, 0.5, 3.2, 0.5);
    box(M.wood, 10.4, 0, 0.2, 1.8, 2.9, 0.2);
    box(M.lamp, 6, 3.14, 2, 2, 0.03, 0.1);
    const b = T.clone();
    T = b.clone().multiply(new THREE.Matrix4().makeTranslation(7.2, 0.1, 3.2));
    car(M.paintK);
    decal(aoMat, 0, 0.06, 0, 3.2, 5.4);
    T = b;
    for (let x = -14; x <= 14; x += 3.5) tree(x, -13, R(5, 8), 2);
  });

  /* 3. Rumah minimalis atap pelana (gambar 2) */
  function gable(withMotor: boolean) {
    box(M.concrete, 0, 0, 5.5, 9, 0.12, 9);
    box(M.paver, 0, 0, 11, 9, 0.13, 2);
    box(M.white, 0, 0, -4, 8, 4, 7);
    const tri = (m: THREE.Material, z: number, d: number) => {
      const s = new THREE.Shape([new THREE.Vector2(-4, 4), new THREE.Vector2(4, 4), new THREE.Vector2(0.2, 7.8)]);
      add(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }), m, 0, 0, z);
    };
    tri(M.white, -7.5, 7.6);
    for (const [x0, y0, x1, y1] of [
      [-4.3, 3.8, 0.2, 8.15],
      [0.2, 8.15, 4.5, 3.8],
    ] as [number, number, number, number][]) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const l = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      add(new THREE.BoxGeometry(l, 0.28, 8.8), M.grey, mx, my, -3.2, 0, 0, a);
      add(new THREE.BoxGeometry(l - 0.2, 0.1, 8.6), M.wood, mx, my - 0.2, -3.2, 0, 0, a);
    }
    const win = new THREE.Shape([new THREE.Vector2(-3, 4.2), new THREE.Vector2(-0.5, 4.2), new THREE.Vector2(-0.5, 6.3)]);
    add(new THREE.ShapeGeometry(win), M.warm, 0, 0, 0.12);
    add(new THREE.ShapeGeometry(win), M.glass, 0, 0, 0.16);
    for (const x of [-1.8, 0.9]) downlight(x < 0 ? -2 : 2.3, x < 0 ? 5.6 : 5.9, 0.6);
    box(M.white, -1.8, 3.6, 0.6, 4.6, 0.25, 1.4);
    box(M.wood, -3.4, 0, 0.05, 1.2, 3.6, 0.1);
    box(M.warm, -1.3, 0.1, 0.02, 2.9, 3, 0.05);
    for (const x of [-2.75, -1.3, -0.6, 0.15]) box(M.black, x, 0.1, 0.1, 0.09, 3.05, 0.08);
    for (const x of [-2.2, -1.75]) box(M.white, x, 0.15, 0.07, 0.4, 2.9, 0.03);
    box(M.grey, 1.3, 0, 0.4, 1.7, 5.2, 0.9);
    box(M.white, 3.1, 0, 0.3, 2, 5, 0.6);
    box(M.warm, 3.1, 0.3, 0.63, 1.8, 2.8, 0.03);
    box(M.white, 3.1, 0.35, 0.66, 1.5, 2.7, 0.02);
    for (const x of [2.2, 3.1, 4]) box(M.black, x, 0.3, 0.7, 0.09, 2.85, 0.06);
    box(M.black, 3.1, 3.1, 0.7, 1.9, 0.09, 0.06);
    for (const x of [1.3, -3.4]) {
      box(M.black, x, 2.1, 0.9, 0.22, 0.5, 0.16);
      box(M.lamp, x, 2.62, 0.9, 0.16, 0.05, 0.12);
      box(M.lamp, x, 2.04, 0.9, 0.16, 0.05, 0.12);
      decal(glowMat, x, 2.3, 0.96, 1.2, 2.8, 0);
    }
    for (const s of [-1, 1]) box(M.grey, s * 4.6, 0, 3, 0.25, 1.7, 8);
    for (let i = 0; i < 9; i++) {
      bush(1.3 + R(-0.4, 0.4), 1.3, 0.55, 0x9ab84a);
      bush(4.3, R(2, 8), 0.8);
    }
    palm(4.2, 6.5, 4.6);
    if (withMotor) {
      const b = T.clone();
      T = b.clone().multiply(new THREE.Matrix4().makeTranslation(-2.9, 0, 5));
      motor();
      T = b;
    }
  }
  site(22, -36, -Math.PI / 2, () => gable(true));
  site(22, -47, -Math.PI / 2, () => gable(false));

  /* 4. Rumah putih atap limas + carport (gambar 5) */
  site(22, -66, -Math.PI / 2, () => {
    box(M.grass, -1, -0.02, 6, 13, 0.15, 8);
    box(M.concrete, 3, 0, 6, 4.6, 0.19, 9);
    box(M.white, -1, 0, -4, 11, 4.4, 7);
    box(M.white, -1, 4.4, -4, 12.2, 0.3, 8.4);
    const hip = new THREE.ConeGeometry(1, 1, 4).toNonIndexed();
    hip.rotateY(Math.PI / 4);
    hip.scale(8.8, 2.8, 6);
    hip.computeVertexNormals();
    add(hip, M.roof, -1, 6.1, -4);
    box(M.wood, -3, 3.4, -0.45, 5, 1, 0.1);
    box(M.white, -2, 3.1, 0.6, 9.4, 0.4, 2.4);
    box(M.white, 0.7, 0, 1.6, 0.4, 3.2, 0.4);
    box(M.white, 5.3, 0, 3.5, 0.4, 4, 0.4);
    box(M.white, 3.2, 3.6, 1.8, 4.6, 0.4, 3.8);
    for (const [x, w] of [
      [-4, 2],
      [1.6, 0.8],
      [3.6, 1.8],
    ] as [number, number][]) {
      box(M.warm, x, 0.8, -0.47, w, 2.2, 0.04);
      for (const k of [-w / 2, 0, w / 2]) box(M.black, x + k, 0.8, -0.42, 0.09, 2.2, 0.05);
      box(M.black, x, 3, -0.42, w + 0.1, 0.09, 0.05);
      box(M.black, x, 0.75, -0.42, w + 0.1, 0.09, 0.05);
    }
    box(M.wood, -1.2, 0.3, -0.45, 1.2, 2.8, 0.1);
    for (let i = 0; i < 3; i++) box(M.marble, -2, 0, 2.4 - i * 0.5, 4.4, 0.14 * (i + 1), 0.55);
    for (const x of [-5, -2.5, 0, 2, 4.4]) downlight(x, x > 0.7 ? 3.6 : 3.1, 1.2);
    for (const x of [-5.2, -1.9, -0.3]) {
      cyl(M.white, x, 0.3, 1.6, 0.25, 0.55, 0.34);
      bush(x, 1.6, 0.8, 0x3f7030, 0.6);
    }
    for (let i = 0; i < 40; i++) bush(R(-6.5, -3), R(3, 4), R(0.3, 0.6), pick([0x3f7030, 0x8aa83c, 0xcfc15a]));
    for (let z = 2; z < 10; z += 1) bush(6.4, z, R(0.8, 1.3));
    const b = T.clone();
    T = b.clone().multiply(new THREE.Matrix4().makeTranslation(3, 0.15, 3.4));
    car(M.paintW);
    decal(aoMat, 0, 0.06, 0, 3.2, 5.4);
    T = b;
    box(M.white, 6.9, 0, 0, 0.2, 2.6, 9);
    tree(-7, -8, 7, 2.4);
    tree(3, -10, 8, 2.4);
  });

  /* 5. POM BENSIN: 3 level upgrade (Pom Mini -> Pom Bensin Biasa -> Pom Bensin Besar) */
  function textMat(lines: [string, number, number, string][], w: number, h: number, bg: string, glow = 1.2) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [t, y, s, col] of lines) {
      g.fillStyle = col;
      g.font = `800 ${s}px system-ui,sans-serif`;
      g.fillText(t, w / 2, y, w - 20);
    }
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return track(
      new THREE.MeshStandardMaterial({
        map: t,
        emissive: 0xffffff,
        emissiveMap: t,
        emissiveIntensity: glow * 0.3,
        roughness: 0.6,
      }),
    );
  }
  function sign(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, ry = 0) {
    const geo = track(new THREE.PlaneGeometry(w, h));
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(wp(x, y, z));
    m.quaternion
      .setFromRotationMatrix(T)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry));
    targetParent.add(m);
  }

  const colliders: [THREE.Vector3, number][] = [];
  const P = {
    red: pbr(0xc8141c, { rough: 0.4, vary: 0.04 }),
    blue: pbr(0x1d4fb4, { rough: 0.4, vary: 0.04 }),
    green: pbr(0x2f9e48, { rough: 0.5, vary: 0.05 }),
    teal: pbr(0x2aa7b5, { rough: 0.5, vary: 0.05 }),
    steel: pbr(0x9aa0a6, { rough: 0.45, metal: 0.5, vary: 0.06 }),
    zinc: pbr(0x8b9093, { rough: 0.55, metal: 0.4, vary: 0.18, size: 2 }),
    plaster: pbr(0x8f8f8c, { rough: 0.95, vary: 0.3, size: 5, bump: 2 }),
    tile: pbr(0x6e4434, { kind: 'roof', rough: 0.8, size: 3, bump: 4 }),
  };
  Object.values(P).forEach((m) => enhance(m, { rim: 0.5 }));
  function cone(x: number, z: number) {
    add(new THREE.ConeGeometry(0.22, 0.75, 10), M.orange, x, 0.55, z);
    box(M.black, x, 0.14, z, 0.5, 0.06, 0.5);
    cyl(M.line, x, 0.52, z, 0.13, 0.12, 0.1);
  }
  function chair(x: number, z: number) {
    box(P.teal, x, 0.55, z, 0.6, 0.08, 0.6);
    box(P.teal, x, 0.63, z - 0.27, 0.6, 0.6, 0.06);
    for (const a of [-0.25, 0.25]) {
      for (const b of [-0.25, 0.25]) box(P.teal, x + a, 0.14, z + b, 0.07, 0.42, 0.07);
    }
  }
  function dispenser(x: number, z: number, label: string, col: string) {
    box(M.paintW, x, 0.36, z, 1, 1.9, 0.7);
    box(P.red, x, 2.26, z, 1.1, 0.4, 0.8);
    box(P.green, x, 0.36, z, 1.04, 0.45, 0.74);
    for (const f of [1, -1]) {
      box(M.black, x, 1.45, z + f * 0.36, 0.7, 0.5, 0.03);
      sign(textMat([[label, 32, 38, '#fff']], 256, 64, col), x, 2.46, z + f * 0.41, 1, 0.25, f > 0 ? 0 : Math.PI);
    }
    for (const s of [-1, 1]) {
      box(M.black, x + s * 0.56, 1.1, z, 0.12, 0.4, 0.2);
      add(new THREE.TorusGeometry(0.5, 0.035, 6, 20, Math.PI), M.black, x + s * 0.58, 1.1, z, 0, Math.PI / 2, Math.PI);
    }
  }
  function fascia(w: number, h: number, d: number, y: number, z: number) {
    box(M.white, 0, y, z, w, 0.35, d);
    box(P.red, 0, y + 0.35, z, w + 0.2, h, d + 0.2);
    box(M.white, 0, y + 0.35 + h, z, w + 0.4, 0.12, d + 0.4);
  }
  const brand = () => textMat([['JURAGAN BENSIN', 64, 88, '#ffffff']], 1024, 128, '#c8141c', 1);

  function level1() {
    // kanopi baja ringan (Pom Mini — pembeli Motor)
    for (const x of [-2.6, 2.6]) {
      for (const z of [4, 8]) cyl(P.red, x, 0.14, z, 0.09, 5, 0.09, 8);
    }
    box(P.zinc, 0, 5.15, 6, 7.4, 0.12, 6.4);
    for (const x of [-3, -1.5, 0, 1.5, 3]) box(M.dark, x, 5.02, 6, 0.08, 0.12, 6.2);
    for (const s of [-1, 1]) {
      box(P.red, 0, 5.05, 6 + s * 3.25, 7.6, 0.45, 0.12);
      box(P.red, s * 3.75, 5.05, 6, 0.12, 0.45, 6.6);
    }
    // kios merah
    box(P.red, 0, 0.14, 4.2, 4, 0.2, 3.2);
    box(P.red, 0, 0.3, 3.2, 3.4, 2.9, 0.3);
    for (const x of [-1.45, 1.45]) box(P.red, x, 0.3, 4.4, 0.5, 2.9, 2.4);
    box(M.white, 0, 3.2, 4.4, 4, 0.8, 3);
    box(P.red, 0, 4, 4.4, 4.2, 0.2, 3.2);
    sign(brand(), 0, 3.62, 5.92, 3.7, 0.55);
    sign(textMat([['KIOS BBM MINI', 32, 40, '#fff']], 384, 64, '#c8141c'), 0, 2.95, 5.93, 2.4, 0.38);
    dispenser(0, 4.3, 'PERTAMAKS', '#1c57a5');
    sign(
      textMat([['NO', 75, 76, '#c8141c'], ['DILARANG', 190, 36, '#c8141c'], ['MEROKOK', 240, 36, '#c8141c']], 256, 300, '#ffffff', 0.6),
      -1.45,
      1.7,
      5.62,
      0.48,
      1.6,
    );
    for (const x of [-2.6, -1, 1, 2.6]) box(P.red, x, 0.14, 8, 0.07, 0.9, 0.07);
    for (const x of [-1.8, 1.8]) box(P.red, x, 1, 8, 1.6, 0.07, 0.07);
    cone(2.8, 9.6);
    chair(-3.6, 4.6);
    // toilet & musala sederhana
    box(P.plaster, -12, 0.14, -6, 9, 3.4, 4);
    box(P.zinc, -12, 3.54, -5.7, 9.8, 0.18, 5);
    box(M.wood, -12.4, 0.14, -3.95, 1.3, 2.5, 0.08);
    box(P.teal, -10.2, 0.14, -3.95, 1.2, 2.5, 0.08);
    chair(-15, -3);
    chair(-14, -3);
    bush(-8.6, -2.6, 1.4);
    bush(-16.5, -2.5, 1);
    // rumah tetangga beratap genteng
    box(P.plaster, 12, 0.14, -5, 11, 4, 6);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(12, 0.18, 4.2), P.tile, 12, 4.9, -5 + s * 1.8, s * 0.45);
    box(M.white, -19.5, 0.14, 6, 0.3, 1.6, 16);
    for (let z = 0; z < 13; z += 2) cyl(M.trunk, -19.5, 1.7, z, 0.05, 2);
    for (const x of [-17, -6, 2, 6, 17]) palm(x, -8.4, R(6, 9));
    // contact AO & volumetric canopy light
    decal(aoMat, 0, 0.146, 4.2, 6.2, 5.4);
    decal(aoMat, -12, 0.146, -6, 12.2, 6.6);
    decal(aoMat, 12, 0.146, -5, 14.5, 8.8);
    for (const x of [-2.6, 2.6]) {
      for (const z of [4, 8]) decal(aoMat, x, 0.146, z, 1.4, 1.4);
    }
    shaft(0, 5.08, 6.5, 4.92, 2.4, canopyVolMat);
    decal(glowMat, 0, 0.148, 6.5, 5.4, 5.4);
    colliders.push([wp(0, 0, 4.2), 2.1], [wp(-12, 0, -6), 3.6], [wp(12, 0, -5), 5.2]);
  }

  function level2() {
    // Pom Bensin Biasa — pembeli Motor & Mobil
    fascia(22, 1.25, 11, 6, 7.5);
    sign(brand(), -5, 6.98, 13.12, 8, 0.95);
    for (let x = -9; x <= 9; x += 3) {
      for (const z of [4.5, 7.5, 10.5]) box(M.lamp, x, 5.96, z, 1, 0.04, 0.25);
    }
    (
      [
        ['PERTALIT', -6, '#1d7a44'],
        ['PERTAMAKS', 6, '#1c57a5'],
      ] as [string, number, string][]
    ).forEach(([n, x, col], i) => {
      box(M.concrete, x, 0.14, 7.5, 1.8, 0.22, 6);
      for (let k = -3; k < 3; k += 0.6) {
        box(Math.round(k * 10) % 12 ? M.black : M.line, x + 0.91, 0.14, 7.5 + k + 0.3, 0.04, 0.23, 0.6);
      }
      box(P.blue, x, 0.36, 7.5, 0.7, 5.7, 0.7);
      dispenser(x, 5.8, n, col);
      dispenser(x, 9.2, n, col);
      box(M.white, x, 3.6, 7.5, 3.8, 0.7, 0.25);
      sign(textMat([['RUMAH ' + n + '  ' + (i + 1), 32, 38, '#c8141c']], 512, 64, '#ffffff', 0.6), x, 3.95, 7.64, 3.6, 0.6);
      cone(x + 1.4, 11);
      colliders.push([wp(x, 0, 7.5), 1.9]);
    });
    // kantor strip hijau
    box(M.white, 3, 0.14, -6, 18, 3.6, 5);
    box(P.green, 3, 3.2, -3.4, 18.4, 0.9, 0.5);
    for (let x = -4; x <= 10; x += 3.5) {
      box(M.black, x, 0.6, -3.48, 2.2, 2.2, 0.04);
      box(M.glass, x, 0.6, -3.44, 2.1, 2.1, 0.02);
    }
    for (const x of [-12, -4, 6, 14, 19]) palm(x, -9, R(6, 9));
    // contact AO & volumetric canopy downlights
    for (const x of [-6, 6]) {
      decal(aoMat, x, 0.146, 7.5, 4.8, 9.2);
      decal(aoMat, x, 0.146, 5.8, 2.4, 2.1);
      decal(aoMat, x, 0.146, 9.2, 2.4, 2.1);
    }
    decal(aoMat, 3, 0.146, -6, 22, 8.2);
    for (const x of [-6, 0, 6]) {
      shaft(x, 5.95, 7.5, 5.8, 2.7, canopyVolMat);
      decal(glowMat, x, 0.148, 7.5, 5.8, 5.8);
    }
    colliders.push([wp(3, 0, -6), 3.9], [wp(-6, 0, -6), 3.4]);
  }

  function level3() {
    // Pom Bensin Besar — pembeli Motor, Mobil, Truk & Bus
    const forecourtMirror = mirror(36, 9, 0, 0.152, 13.5, { tint: 0x4a4d52, strength: 0.55, puddle: 1, ripple: 0.002 });
    forecourtMirror.userData.wet = true;
    fascia(36, 1.2, 11, 7, 7);
    sign(brand(), 9, 7.95, 12.62, 9, 0.9);
    [-13.5, -4.5, 4.5, 13.5].forEach((x, i) => {
      const [n, col] = (
        [
          ['PERTALIT', '#1d7a44'],
          ['PERTAMAKS', '#1c57a5'],
          ['SOLAR', '#444444'],
          ['TURBO', '#8a1212'],
        ] as [string, string][]
      )[i];
      box(M.concrete, x, 0.14, 7, 1.8, 0.22, 7.4);
      for (const z of [4.5, 9.5]) {
        cyl(M.paintW, x, 0.36, z, 0.48, 6.65, 0.48, 20);
        for (let y = 1.2; y < 6.8; y += 1.1) cyl(P.red, x, y, z, 0.5, 0.08, 0.5, 20);
      }
      dispenser(x, 6.2, n, col);
      dispenser(x, 7.9, n, col);
      box(P.red, x, 4.6, 9.5, 3, 1.5, 0.2);
      sign(textMat([[String(i + 1), 60, 90, '#fff'], [n, 140, 40, '#fff']], 256, 180, '#a30f16', 0.5), x, 5.35, 9.62, 2.2, 1.4);
      box(P.blue, x + 1.6, 0.45, 11.3, 1.2, 0.55, 0.12);
      for (const z of [5, 9]) box(M.lamp, x + 3, 6.96, z, 0.6, 0.04, 0.6);
      colliders.push([wp(x, 0, 7), 1.8]);
    });
    // gedung 2 lantai beratap merah
    box(M.white, -1, 0.14, -6.5, 30, 6.4, 4.6);
    for (const y of [3.1, 6.5]) box(P.red, -1, y, -4, 31, 0.55, 1.2);
    for (let x = -14; x <= 12; x += 2.6) {
      for (const y of [0.5, 3.9]) {
        box(M.black, x, y, -4.18, 2, 2.2, 0.04);
        box(y < 1 ? M.warm : M.glass, x, y + 0.1, -4.15, 1.8, 2, 0.02);
      }
    }
    sign(textMat([['JB MART • MUSALA • TOILET', 50, 58, '#ffffff']], 1024, 100, '#a30f16'), -1, 3.38, -3.38, 10, 0.55);
    // totem merah
    box(P.red, 19.3, 0.14, 15, 2.8, 10.5, 0.8);
    box(M.white, 19.3, 10.6, 15, 3, 3, 1);
    const logo = textMat([['JB', 100, 150, '#c8141c'], ['JURAGAN BENSIN', 215, 34, '#1d3f8f']], 256, 256, '#ffffff', 0.6);
    const list = textMat(
      [
        ['SPBU 34.000.01', 50, 40, '#fff'],
        ['Pertamaks', 150, 52, '#fff'],
        ['12.500', 215, 56, '#ffd27a'],
        ['Pertalit', 310, 52, '#fff'],
        ['10.000', 375, 56, '#ffd27a'],
        ['Solar', 470, 52, '#fff'],
        ['6.800', 535, 56, '#ffd27a'],
        ['Turbo', 630, 52, '#fff'],
        ['13.900', 695, 56, '#ffd27a'],
      ],
      320,
      760,
      '#b0121a',
      0.5,
    );
    for (const [z, r] of [
      [15.52, 0],
      [14.48, Math.PI],
    ] as [number, number][]) {
      sign(logo, 19.3, 12.1, z, 2.8, 2.8, r);
      sign(list, 19.3, 5.4, z < 15 ? 14.58 : 15.42, 2.6, 6.2, r);
    }
    // pagar, pintu masuk
    for (let x = 9; x <= 17; x += 2) {
      box(M.white, x, 0.14, 17.6, 0.45, 1.8, 0.45);
      add(new THREE.SphereGeometry(0.22, 10, 8), M.white, x, 2.15, 17.6);
    }
    for (let x = 9.3; x < 17; x += 0.3) box(M.dark, x, 0.4, 17.6, 0.06, 1.2, 0.06);
    box(M.dark, 13, 1.55, 17.6, 8, 0.08, 0.08);
    box(P.red, 6.8, 0.14, 17.6, 1.4, 2.2, 0.15);
    sign(textMat([['←', 70, 110, '#fff'], ['SPBU', 170, 56, '#fff'], ['MASUK', 230, 50, '#fff']], 256, 270, '#1d4fb4', 0.6), 6.8, 1.55, 17.69, 1.3, 0.9);
    for (const x of [-19, 17]) {
      for (const z of [-8, 0]) palm(x, z, R(6, 8));
    }
    palm(8.2, 16.2, 5);
    for (let x = 9; x <= 17; x += 0.8) bush(x, 16.6, 0.7);
    // contact AO & volumetric canopy downlights
    for (const x of [-13.5, -4.5, 4.5, 13.5]) {
      decal(aoMat, x, 0.146, 7, 4.6, 10.6);
      for (const z of [4.5, 9.5]) decal(aoMat, x, 0.146, z, 2.4, 2.4);
    }
    decal(aoMat, -1, 0.146, -6.5, 34, 8.4);
    decal(aoMat, 19.3, 0.146, 15, 5.4, 3.2);
    for (const x of [-10.5, -1.5, 7.5, 16.5]) {
      shaft(x, 6.95, 7, 6.8, 3.0, canopyVolMat);
      decal(glowMat, x, 0.148, 7, 6.2, 6.2);
    }
    colliders.push([wp(-10, 0, -6), 3.6], [wp(2, 0, -6), 3.6], [wp(11, 0, -6), 3.6], [wp(19.3, 0, 15), 2.2], [wp(13, 0, 17.6), 3.0]);
  }

  // Shared static base under all 3 POM tiers
  site(28, 18, -Math.PI / 2, () => {
    box(M.concrete, 0, 0, 5, 42, 0.14, 27);
    box(M.paver, 0, 0, 17.2, 8, 0.135, 3);
    box(M.stone, 0, 0, -10.5, 42, 2.4, 0.5);
    for (let x = -20; x <= 20; x += 1.3) bush(x, -9.6, R(0.6, 1.2));
    for (let x = -20; x <= 21; x += 3.2) tree(x, -14 + R(-2, 2), R(6, 10), 2.6);
  });

  const pomLevels: { g: THREE.Group; col: [THREE.Vector3, number][] }[] = [];
  for (const fn of [level1, level2, level3]) {
    const keep = new Map(bins);
    const nl = leaves.length;
    const nf = fronds.length;
    bins.clear();
    colliders.length = 0;
    const g = new THREE.Group();
    targetParent = g;
    site(28, 18, -Math.PI / 2, fn);
    targetParent = group;
    meshBins(g);
    plants(g, leaves.splice(nl), fronds.splice(nf));
    bins.clear();
    keep.forEach((v, k) => bins.set(k, v));
    pomLevels.push({ g, col: [...colliders] });
    group.add(g);
  }
  colliders.length = 0;

  let activePomLevel: 1 | 2 | 3 = 1;
  function setPomLevel(tier: 1 | 2 | 3) {
    activePomLevel = tier;
    const idx = tier - 1;
    pomLevels.forEach((l, k) => {
      l.g.visible = k === idx;
    });
    colliders.length = 0;
    colliders.push(...pomLevels[idx].col);
  }
  setPomLevel(1);

  /* 6. Jalan rindang (gambar 3): pepohonan, semak oranye, gunung */
  for (let z = 130; z > -290; z -= 2.3) {
    for (const s of [-1, 1]) {
      const lot = (s < 0 && z > -28 && z < 70) || (s > 0 && z > -76 && z < 44);
      if (!lot) {
        bush(s * R(10.4, 11.4), z, R(1.2, 2.1), rnd() < 0.14 ? pick([0xc9781f, 0xd99a26]) : pick(greens));
        if (rnd() < 0.6) tree(s * R(13, 17), z, R(4.5, 7.5), 2.2);
        if (rnd() < 0.45) tree(s * R(19, 27), z + 1, R(7, 10), 3);
        if (z < -140 && rnd() < 0.08) pine(s * R(12, 15), z, R(11, 15));
      } else if (rnd() < 0.5) {
        bush(s * 10.3, z, R(0.4, 0.7));
      }
    }
  }
  pine(15, -92, 15);
  pine(19, -97, 12);
  for (const [x, z, r, h, c] of [
    [-10, -640, 190, 105, 0x4f7f8c],
    [-260, -600, 230, 80, 0x46707f],
    [280, -620, 240, 70, 0x4a7482],
  ] as [number, number, number, number, number][]) {
    const g = track(new THREE.ConeGeometry(r, h, 48, 14, true));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (fbm(p.getX(i) / r + 3, p.getZ(i) / r + p.getY(i) / h, 6) - 0.5) * 0.7;
      if (p.getY(i) < h * 0.49) {
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
        p.setY(i, p.getY(i) * (0.8 + k * 0.2));
      }
    }
    g.computeVertexNormals();
    const mm = track(new THREE.MeshLambertMaterial({ color: c, fog: false }));
    const m = new THREE.Mesh(g, mm);
    m.position.set(x, h / 2 - 8, z);
    group.add(m);
  }

  /* 7. Skyline kota (gambar 6): gedung di-instance */
  const winTex = canvasTex(
    256,
    (u, v) => {
      const a = (u * 16) % 1;
      const b = (v * 16) % 1;
      const i = Math.floor(u * 16);
      const j = Math.floor(v * 16);
      if (b < 0.22 || a < 0.08) return [150, 158, 165];
      const s = 30 + hash(i, j) * 40;
      return [s, s + 22, s + 42];
    },
    true,
  );
  const litTex = canvasTex(
    256,
    (u, v) => {
      const a = (u * 16) % 1;
      const b = (v * 16) % 1;
      const i = Math.floor(u * 16);
      const j = Math.floor(v * 16);
      return b > 0.3 && a > 0.15 && hash(j, i + 9) > 0.72 ? [255, 205, 135] : [0, 0, 0];
    },
    true,
  );
  const cityMat = track(
    new THREE.MeshStandardMaterial({
      map: winTex,
      emissive: 0xffffff,
      emissiveMap: litTex,
      emissiveIntensity: 1,
      roughness: 0.25,
      metalness: 0.45,
    }),
  );
  cityMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
   vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
   vec2 k=abs(normal.x)>.5?vec2(sc.z,sc.y):abs(normal.y)>.5?vec2(0.):vec2(sc.x,sc.y);
   vMapUv=uv*k/48.;vEmissiveMapUv=vMapUv;`,
    );
  };
  {
    const towers: [number, number, number, number][] = [];
    const caps: [number, number, number, number][] = [];
    for (let i = 0; i < 190; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const x = s * R(85, 260);
      const z = R(-360, 130);
      const h = rnd() < 0.12 ? R(55, 95) : R(12, 42);
      const w = R(8, 15);
      towers.push([x, z, w, h]);
      if (rnd() < 0.45) towers.push([x, z, w * 0.6, h * 1.18]);
      caps.push([x, z, w + 1, h]);
    }
    for (let i = 0; i < 50; i++) towers.push([R(-200, 200), R(-470, -390), R(9, 16), R(15, 45)]);
    const g = track(new THREE.BoxGeometry(1, 1, 1));
    g.translate(0, 0.5, 0);
    const make = (
      list: [number, number, number, number][],
      mat: THREE.Material,
      f: (t: [number, number, number, number]) => void,
    ) => {
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((t, i) => {
        f(t);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        im.setColorAt(i, new THREE.Color().setHSL(R(0.45, 0.62), R(0.05, 0.25), R(0.6, 0.95)));
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    };
    make(towers, cityMat, ([x, z, w, h]) => {
      dummy.position.set(x, -0.2, z);
      dummy.scale.set(w, h, w * 0.8);
    });
    make(caps, M.white, ([x, z, w, h]) => {
      dummy.position.set(x, h - 0.2, z);
      dummy.scale.set(w * 0.95, 0.8, w * 0.78);
    });
    const houses: [number, number, number, number][] = [];
    for (let i = 0; i < 420; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      houses.push([s * R(48, 100), R(-340, 140), R(3, 6), R(2, 4)]);
    }
    make(houses, M.white, ([x, z, w, h]) => {
      dummy.position.set(x, -0.2, z);
      dummy.scale.set(w, h, w);
    });
    const roofG = track(new THREE.ConeGeometry(0.75, 1, 4));
    roofG.rotateY(Math.PI / 4);
    const roofM = track(new THREE.MeshStandardMaterial({ color: 0x9a4a35, roughness: 0.8 }));
    const rm = new THREE.InstancedMesh(roofG, roofM, houses.length);
    houses.forEach(([x, z, w, h], i) => {
      dummy.position.set(x, h + 0.6, z);
      dummy.scale.set(w, 1.6, w);
      dummy.updateMatrix();
      rm.setMatrixAt(i, dummy.matrix);
    });
    rm.instanceMatrix.needsUpdate = true;
    rm.computeBoundingSphere();
    group.add(rm);
  }

  /* gabungkan geometri statis + instancing tanaman */
  meshBins(group);
  plants(group, leaves, fronds);

  /* ---------- langit: FBM procedural clouds ---------- */
  const skyU = {
    top: { value: new THREE.Color() },
    hor: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
    uCover: { value: 0.5 },
    uTime: uni.uTime,
  };
  const skyMat = track(
    new THREE.ShaderMaterial({
      uniforms: skyU,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 top,hor,uCloud;uniform float uCover,uTime;varying vec3 d;
 float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
 float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.04;a*=.5;}return s;}
 void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(y,.5));float cl=fb(v.xz/(y+.2)*2.2+vec2(uTime*.006,0.));cl=smoothstep(1.-uCover,1.-uCover+.45,cl);c=mix(c,uCloud,cl*smoothstep(0.,.18,y)*.9);gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    }),
  );
  const skyGeo = track(new THREE.SphereGeometry(900, 36, 18));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  const hemi = new THREE.HemisphereLight();
  group.add(hemi);
  const sun = new THREE.DirectionalLight();
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  group.add(sun, sun.target);

  scene.fog = new THREE.FogExp2(0x5273ad, 0.0028);
  const pm = new THREE.PMREMGenerator(renderer);
  let envRT: THREE.WebGLRenderTarget | null = null;

  const MODES: Record<
    MapAtmosphereMode,
    {
      top: number;
      hor: number;
      cloud: number;
      cover: number;
      fog: number;
      fd: number;
      hs: number;
      hg: number;
      hi: number;
      sc: number;
      si: number;
      em: number;
      exp: number;
      bloom: number;
      vol: number;
    }
  > = {
    Cerah: {
      top: 0x2f7fd6,
      hor: 0xc4e2fa,
      cloud: 0xffffff,
      cover: 0.42,
      fog: 0xbdd8ee,
      fd: 0.0015,
      hs: 0xcfe4ff,
      hg: 0x8a7c68,
      hi: 1.2,
      sc: 0xfff0d8,
      si: 2.6,
      em: 0.25,
      exp: 0.9,
      bloom: 0.1,
      vol: 0,
    },
    'Senja biru': {
      top: 0x0a2a78,
      hor: 0x6f9bd8,
      cloud: 0x233f86,
      cover: 0.45,
      fog: 0x5273ad,
      fd: 0.0028,
      hs: 0x93acee,
      hg: 0x6a4c34,
      hi: 0.95,
      sc: 0xd2d6ff,
      si: 1.3,
      em: 1,
      exp: 1.08,
      bloom: 0.52,
      vol: 1,
    },
    Mendung: {
      top: 0xaab4bc,
      hor: 0xd8dcdc,
      cloud: 0x8d979f,
      cover: 0.7,
      fog: 0xc3cbcd,
      fd: 0.0036,
      hs: 0xdfe8f0,
      hg: 0x55564a,
      hi: 1.7,
      sc: 0xf4f2ea,
      si: 1.3,
      em: 0.35,
      exp: 0.92,
      bloom: 0.2,
      vol: 0.15,
    },
    Sore: {
      top: 0x3a63a8,
      hor: 0xffb27a,
      cloud: 0xf08a6a,
      cover: 0.45,
      fog: 0xc99a90,
      fd: 0.0025,
      hs: 0xaebfff,
      hg: 0x5a4632,
      hi: 0.9,
      sc: 0xffb26b,
      si: 2.8,
      em: 0.7,
      exp: 1,
      bloom: 0.38,
      vol: 0.5,
    },
  };

  const emis: [THREE.MeshStandardMaterial, number][] = [
    M.warm,
    M.interior,
    M.lamp,
    M.cool,
    M.tail,
    cityMat,
    M.pool,
  ].map((m) => [m, m.emissiveIntensity]);

  /* ---------- post processing: Real-time SSAO + Emissive Bloom + ACES OutputPass ---------- */
  const AO_MAX_DIST = 240.0;
  const aoScale = mobile ? 0.38 : 0.5;
  const initW = renderer.domElement.clientWidth || window.innerWidth;
  const initH = Math.max(1, renderer.domElement.clientHeight || window.innerHeight);
  let composer: EffectComposer | null = null;
  let ssaoPass: ShaderPass | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let composerRT: THREE.WebGLRenderTarget | null = null;
  let aoDepthRT: THREE.WebGLRenderTarget | null = null;
  let aoDepthMat: THREE.ShaderMaterial | null = null;
  const savedVis: [THREE.Object3D, boolean][] = [];
  const savedClear = new THREE.Color();

  if (!isSoftwareGl) {
    aoDepthRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(initW * aoScale)),
      Math.max(1, Math.floor(initH * aoScale)),
      {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
        stencilBuffer: false,
      },
    );
    aoDepthMat = new THREE.ShaderMaterial({
      uniforms: { uMaxDist: { value: AO_MAX_DIST } },
      side: THREE.FrontSide,
      vertexShader: `
        varying float vViewDepth;
        void main() {
          vec4 mvPos = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            mvPos = instanceMatrix * mvPos;
          #endif
          mvPos = modelViewMatrix * mvPos;
          vViewDepth = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uMaxDist;
        varying float vViewDepth;
        const float PackUpscale = 256.0 / 255.0;
        const vec3 PackFactors = vec3(16777216.0, 65536.0, 256.0);
        vec4 packDepth(float v) {
          vec4 r = vec4(fract(v * PackFactors), v);
          r.yzw -= r.xyz * (1.0 / 256.0);
          return r * PackUpscale;
        }
        void main() {
          float d = clamp(vViewDepth / uMaxDist, 0.0, 0.99999);
          gl_FragColor = packDepth(d);
        }
      `,
    });

    composerRT = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      samples: mobile ? 0 : 2,
    });
    composer = new EffectComposer(renderer, composerRT);
    composer.addPass(new RenderPass(scene, camera));

    const aoSamples = mobile ? 6 : 10;
    const ssaoShader = {
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: aoDepthRT.texture },
        uMaxDist: { value: AO_MAX_DIST },
        uAspect: { value: initW / Math.max(1, initH) },
        uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) },
        uTexel: { value: new THREE.Vector2(1 / Math.max(1, initW * aoScale), 1 / Math.max(1, initH * aoScale)) },
        uRadius: { value: 1.25 },
        uStrength: { value: 0.95 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, tDepth;
        uniform float uMaxDist, uAspect, uTanHalfFov, uRadius, uStrength;
        uniform vec2 uTexel;
        varying vec2 vUv;
        const float UnpackDownscale = 255.0 / 256.0;
        const vec4 UnpackFactors = UnpackDownscale / vec4(16777216.0, 65536.0, 256.0, 1.0);
        float readDepth(vec2 uv) {
          return dot(texture2D(tDepth, clamp(uv, 0.0, 1.0)), UnpackFactors) * uMaxDist;
        }
        vec3 viewPos(vec2 uv, float d) {
          vec2 ndc = uv * 2.0 - 1.0;
          return vec3(ndc.x * uAspect * uTanHalfFov * d, ndc.y * uTanHalfFov * d, -d);
        }
        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          float d = readDepth(vUv);
          if (d <= 0.1 || d >= uMaxDist * 0.96) {
            gl_FragColor = base;
            return;
          }
          float luma = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
          float emisMask = 1.0 - smoothstep(1.05, 1.9, luma);
          vec3 P = viewPos(vUv, d);
          float dl = readDepth(vUv - vec2(uTexel.x, 0.0));
          float dr = readDepth(vUv + vec2(uTexel.x, 0.0));
          float dd = readDepth(vUv - vec2(0.0, uTexel.y));
          float du = readDepth(vUv + vec2(0.0, uTexel.y));
          vec3 dX = abs(dr - d) < abs(d - dl) ? viewPos(vUv + vec2(uTexel.x, 0.0), dr) - P : P - viewPos(vUv - vec2(uTexel.x, 0.0), dl);
          vec3 dY = abs(du - d) < abs(d - dd) ? viewPos(vUv + vec2(0.0, uTexel.y), du) - P : P - viewPos(vUv - vec2(0.0, uTexel.y), dd);
          vec3 N = normalize(cross(dX, dY));
          if (dot(N, -P) < 0.0) N = -N;

          float rUv = clamp(uRadius / max(d * uTanHalfFov * 2.0, 0.45), 0.0025, 0.036);
          float rot = ign(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;
          for (int i = 0; i < ${aoSamples}; i++) {
            float fi = (float(i) + 0.5) / ${aoSamples}.0;
            float ang = rot + float(i) * 2.39996323;
            float rad = sqrt(fi) * rUv;
            vec2 suv = vUv + vec2(cos(ang) / uAspect, sin(ang)) * rad;
            float sd = readDepth(suv);
            if (sd >= uMaxDist * 0.96) continue;
            vec3 diff = viewPos(suv, sd) - P;
            float dist = length(diff);
            if (dist < 0.03 || dist > uRadius * 2.2) continue;
            float ndotl = max(0.0, dot(N, diff / dist) - 0.14);
            float att = smoothstep(uRadius * 2.2, uRadius * 0.25, dist);
            occ += ndotl * att;
          }
          float distFade = smoothstep(140.0, 55.0, d);
          float aoAmt = clamp((occ / ${aoSamples}.0) * uStrength * 2.55 * distFade * emisMask, 0.0, 0.58);
          vec3 aoTint = mix(vec3(1.0), vec3(0.08, 0.11, 0.18), aoAmt);
          gl_FragColor = vec4(base.rgb * aoTint, base.a);
        }
      `,
    };
    ssaoPass = new ShaderPass(ssaoShader);
    composer.addPass(ssaoPass);

    const bs = mobile ? 0.5 : 0.65;
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(initW * bs)), Math.max(1, Math.floor(initH * bs))),
      0.52,
      0.45,
      0.92,
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    composer.setSize(initW, initH);
  }

  let currentMode: MapAtmosphereMode | null = null;
  function setMode(k: MapAtmosphereMode) {
    if (currentMode === k) return;
    currentMode = k;
    const m = MODES[k];
    skyU.top.value.set(m.top);
    skyU.hor.value.set(m.hor);
    skyU.uCloud.value.set(m.cloud);
    skyU.uCover.value = m.cover;
    if (k === 'Sore') sunDir.set(-0.72, 0.24, 0.65).normalize();
    else if (k === 'Senja biru') sunDir.set(-0.45, 0.22, -0.86).normalize();
    else if (k === 'Mendung') sunDir.set(0.25, 0.85, 0.45).normalize();
    else sunDir.set(0.45, 0.58, 0.68).normalize();
    (scene.fog as THREE.FogExp2).color.set(m.fog);
    (scene.fog as THREE.FogExp2).density = m.fd;
    scene.background = new THREE.Color(m.fog);
    hemi.color.set(m.hs);
    hemi.groundColor.set(m.hg);
    hemi.intensity = m.hi;
    sun.color.set(m.sc);
    sun.intensity = m.si;
    uni.uRim.value.set(
      k === 'Sore' ? 0xffb884 : k === 'Mendung' ? 0xcad6e2 : k === 'Cerah' ? 0xbddbff : 0x5f86d8,
    );
    emis.forEach(([mt, v]) => (mt.emissiveIntensity = v * m.em));
    glowMat.opacity = m.em;
    volU.uI.value = m.vol;
    canopyVolU.uI.value = k === 'Cerah' ? 0.22 : k === 'Mendung' ? 0.42 : k === 'Sore' ? 0.68 : 1.0;
    renderer.toneMappingExposure = m.exp;
    if (bloomPass) bloomPass.strength = m.bloom;
    if (ssaoPass) ssaoPass.uniforms.uStrength.value = k === 'Cerah' ? 0.95 : k === 'Mendung' ? 1.08 : 0.85;
    const hideWet = k === 'Cerah';
    for (const r of reflectors) {
      if (r.userData.wet) r.userData.off = hideWet;
    }
    for (const fm of mirrorFallbacks) {
      if (fm.userData.wet) fm.visible = !hideWet;
    }

    const es = new THREE.Scene();
    const esGeo = new THREE.SphereGeometry(100, 24, 12);
    es.add(new THREE.Mesh(esGeo, skyMat));
    envRT?.dispose();
    envRT = pm.fromScene(es, 0, 1, 500);
    esGeo.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = k === 'Senja biru' ? 0.55 : k === 'Sore' ? 0.72 : 0.65;
  }

  // Apply default mode straight from user's file ('Cerah')
  setMode('Cerah');

  function renderAoDepthPass() {
    if (!aoDepthRT || !aoDepthMat) return;
    savedVis.length = 0;
    const hideObj = (o: THREE.Object3D) => {
      if (o.visible) {
        savedVis.push([o, true]);
        o.visible = false;
      }
    };
    hideObj(sky);
    for (const o of volMeshes) hideObj(o);
    for (const o of decalMeshes) hideObj(o);
    for (const o of reflectors) hideObj(o);
    for (const o of mirrorFallbacks) hideObj(o);
    // Skip invisible hitboxes, transparent non-depth-writing meshes, alpha-tested leaf cards, rain points & hoses
    scene.traverse((o) => {
      if (!o.visible) return;
      if (o.userData?.fx) {
        hideObj(o);
        return;
      }
      if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine) {
        hideObj(o);
        return;
      }
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.visible === false || (mat.transparent && !mat.depthWrite) || mat.alphaTest > 0) {
          hideObj(o);
        }
      }
    });

    const prevRT = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevBg = scene.background;
    renderer.getClearColor(savedClear);
    const prevClearAlpha = renderer.getClearAlpha();
    try {
      scene.background = null;
      scene.overrideMaterial = aoDepthMat;
      renderer.shadowMap.autoUpdate = false;
      renderer.setClearColor(0xffffff, 1);
      renderer.setRenderTarget(aoDepthRT);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
    } finally {
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.setClearColor(savedClear, prevClearAlpha);
      renderer.setRenderTarget(prevRT);
      for (const [o, v] of savedVis) o.visible = v;
      savedVis.length = 0;
    }
  }

  return {
    group,
    sun,
    hemi,
    colliders,
    setMode,
    setPomLevel,
    getPomLevel() {
      return activePomLevel;
    },
    update(dt, focus, cameraPos) {
      uni.uTime.value += dt;
      sun.position.copy(focus).addScaledVector(sunDir, 120);
      sun.target.position.copy(focus);
      sky.position.copy(cameraPos);
      const maxD = mobile ? 38 : 68;
      for (const m of reflectors) {
        m.visible = !m.userData.off && m.position.distanceTo(focus) < maxD;
        const mat = m.material as THREE.ShaderMaterial;
        if (mat.uniforms?.uTime) mat.uniforms.uTime.value = uni.uTime.value;
      }
    },
    render() {
      if (composer) {
        if (ssaoPass) {
          ssaoPass.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
          renderAoDepthPass();
        }
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    },
    setSize(w, h) {
      if (composer) composer.setSize(w, h);
      if (aoDepthRT) {
        const aw = Math.max(1, Math.floor(w * aoScale));
        const ah = Math.max(1, Math.floor(h * aoScale));
        aoDepthRT.setSize(aw, ah);
        if (ssaoPass) {
          ssaoPass.uniforms.uAspect.value = w / Math.max(1, h);
          ssaoPass.uniforms.uTexel.value.set(1 / aw, 1 / ah);
        }
      }
      if (bloomPass) {
        const bs = mobile ? 0.5 : 0.65;
        bloomPass.resolution.set(Math.max(1, Math.floor(w * bs)), Math.max(1, Math.floor(h * bs)));
      }
    },
    dispose() {
      envRT?.dispose();
      pm.dispose();
      aoDepthRT?.dispose();
      aoDepthMat?.dispose();
      ssaoPass?.dispose();
      bloomPass?.dispose();
      composerRT?.dispose();
      composer?.dispose();
      for (const r of reflectors) r.dispose();
      for (const d of disposables) d.dispose();
      scene.remove(group);
    },
  };
}
