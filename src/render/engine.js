// 실시간 렌더링 엔진
import * as THREE from 'three';
import { HEAD, VERT, FRAG, GLASS_FRAG, SKY_FRAG, DEPTH_VERT, DEPTH_FRAG, LIGHT } from './glsl.js';
import { buildParts } from './parts.js';
import { NAMES, TABLE, GLASS, materialOf } from './materials.js';
import { noiseVolume, colorTable, footprintTable, FOOT, GLASS_TINT } from './lut.js';
import { DOMINO } from '../machine/stage2.js';
import { SUN, SUN_L, SKY_L, LAMP_C, LAMP_I, WINDOW, PROBES, ATLAS } from './light.js';
import { ROOM } from '../machine/dress.js';
import { DESK } from '../machine/world.js';
import { Post } from './post.js';
import { Extras } from './extras.js';
import { Balls } from './balls.js';
import { AT, HEAD as TOP, STRIDE, BALL, MAX } from '../live/kinds.js';

const M4 = THREE.Matrix4,
  V3 = THREE.Vector3;
const tex = (data, width, height, format, type, opt = {}) => {
  const texture = new THREE.DataTexture(data, width, height, format, type);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  Object.assign(texture, opt);
  texture.needsUpdate = true;
  return texture;
};
const NFIX = 14,
  NSPH = NFIX + MAX; // 장치의 공 개수와, 추가한 공까지 포함한 칸 수
const ENV = { n: 8, x0: -105, dx: 30, y: 17 };

export const QUALITY = {
  high: { sun: 3072, sunD: 2048, msaa: 4, mirror: 0.5, dof: 1 },
  low: { sun: 2048, sunD: 1536, msaa: 4, mirror: 0.34, dof: 1 },
};

export class Engine {
  constructor(canvas, quality = 'high') {
    this.q = { ...QUALITY[quality] };
    const renderer = (this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    }));
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    renderer.setPixelRatio(1);
    this.dummy = new THREE.Camera();
    this.dummy.matrixAutoUpdate = false;
    this.view = new THREE.PerspectiveCamera(30, 1, 2, 900);
    this.day = 1;
    this.sunK = 1;
    this.lampT = 293;
    this.time = 0;
    this.lightCode = LIGHT;
  }

  /** assets: { world, charts, day, lamp, probes, tape, decals } */
  async build(assets, step = async () => {}) {
    const { world, tape } = assets;
    this.world = world;
    this.tape = tape;
    await step('모양을 조립하고 있습니다');
    const parts = (this.parts = buildParts(world));
    this.#uniforms(assets);
    await step('재질을 입히고 있습니다');
    this.#meshes(parts, assets.charts);
    this.#dynamics(parts, world);
    this.extras = new Extras(this, world, assets);
    this.setTime(0);
    await step('빛을 비추고 있습니다');
    this.#sunTargets();
    this.#footprints();
    this.#mirror();
    this.post = new Post(this);
    await this.compile(step);
    this.renderSunStatic();
    await step('반사를 계산하고 있습니다');
    await this.captureEnv(step);
  }

  /** 쓸 셰이더를 미리 준비해 둔다. 지원되면 화면을 멈추지 않고 뒤에서 동시에 진행한다 */
  async compile(step) {
    const list = [
      this.scene,
      this.dynScene,
      this.lite,
      this.dynLite,
      this.shade,
      this.dynShade,
      this.glass,
      this.dynGlass,
      this.extras.scene,
      this.extras.glass,
    ];
    let done = 0;
    await Promise.all(
      list.map(async (layer) => {
        await this.gl.compileAsync(layer, this.dummy);
        await step('빛의 경로를 확인하고 있습니다', ++done / list.length);
      }),
    );
  }

  // -------------------------------------------------------------- 공통 값
  #uniforms({ day, lamp, sun, desk, light, probes, decals }) {
    const matTable = new Float32Array(64 * 4 * 4);
    NAMES.forEach((matName, i) => {
      const matDef = TABLE[matName];
      matTable.set([...matDef.a, matDef.cls], i * 4);
      matTable.set([...matDef.b, matDef.rough], (64 + i) * 4);
      matTable.set([matDef.coat, matDef.bump, matDef.k[0], matDef.k[1]], (128 + i) * 4);
    });
    const noise = new THREE.Data3DTexture(noiseVolume(), 64, 64, 64);
    noise.format = THREE.RGBAFormat;
    noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
    noise.minFilter = THREE.LinearMipmapLinearFilter;
    noise.magFilter = THREE.LinearFilter;
    noise.generateMipmaps = true;
    noise.needsUpdate = true;
    const [nx, ny, nz] = PROBES.size,
      probeTex = new THREE.Data3DTexture(probes, nx, ny, nz * 6);
    probeTex.format = THREE.RGBAFormat;
    probeTex.type = THREE.HalfFloatType;
    probeTex.minFilter = probeTex.magFilter = THREE.LinearFilter;
    probeTex.needsUpdate = true;
    const bodyCount = (this.nb = this.parts.idx.count);
    this.bodyData = new Float32Array(bodyCount * 2 * 4);
    this.bodyX = new Float32Array(bodyCount * 4);
    for (let i = 0; i < bodyCount; i++) {
      this.bodyData[(bodyCount + i) * 4 + 3] = 1;
      this.bodyX[i * 4 + 3] = -1;
    }
    const sph = Array.from({ length: NSPH }, () => new THREE.Vector4(0, -999, 0, 0.1)),
      sphC = Array.from({ length: NSPH }, () => new THREE.Vector4());
    const lut = tex(colorTable(), 256, 4, THREE.RGBAFormat, THREE.FloatType);
    const win = WINDOW;
    this.u = {
      uVP: { value: new M4() },
      uClip: { value: new THREE.Vector4(0, 0, 0, 1) },
      uEye: { value: new V3() },
      uJit: { value: 0 },
      tMat: { value: tex(matTable, 64, 4, THREE.RGBAFormat, THREE.FloatType) },
      tN: { value: noise },
      tLut: { value: lut },
      tDecal: { value: decals },
      tBody: { value: tex(this.bodyData, bodyCount, 2, THREE.RGBAFormat, THREE.FloatType) },
      tBodyX: { value: tex(this.bodyX, bodyCount, 1, THREE.RGBAFormat, THREE.FloatType) },
      tDay: { value: day },
      tLampMap: { value: lamp },
      tRange: { value: null },
      uLmScale: { value: new THREE.Vector4(light.day, light.lamp, 0, 0) },
      tProbe: { value: probeTex },
      uPrMin: { value: new V3(...PROBES.min) },
      uPrStep: { value: new V3(...PROBES.step) },
      uPrSize: { value: new V3(...PROBES.size) },
      uSunDir: { value: new V3(...SUN) },
      uSunL: { value: new V3(...SUN_L) },
      uSky: { value: new V3(...SKY_L) },
      uDay: { value: 1 },
      uSunK: { value: 1 },
      uLamp: { value: new THREE.Vector4(...LAMP_C, 0) },
      uLampPos: { value: new V3(...this.world.marks.bulb) },
      uWin: { value: new THREE.Vector4(win.y0, win.z0, win.y1, win.z1) },
      uWinM: { value: new THREE.Vector4(win.mz[0], win.mz[1], win.my, win.hz) },
      uWinX: { value: win.x },
      uRoomA: { value: new THREE.Vector4(ROOM.x0, ROOM.y0, ROOM.z0, 0) },
      uRoomB: { value: new THREE.Vector4(ROOM.x1, ROOM.y1, ROOM.z1, 0) },
      uDesk: { value: new THREE.Vector4(DESK.w / 2, DESK.d / 2, 0, 0) },
      tEnv: { value: null },
      uEnvX: { value: new THREE.Vector4(ENV.x0, ENV.dx, ENV.n, ENV.y) },
      tSunS: { value: null },
      tSunSZ: { value: null },
      tSunD: { value: null },
      tSunDZ: { value: null },
      uSunSVP: { value: new M4() },
      uSunDVP: { value: new M4() },
      uSunS: { value: new V3() },
      uSunD: { value: new V3() },
      uSunX: { value: new V3() },
      uSunY: { value: new V3() },
      tSunMap: { value: sun },
      tSunDesk: { value: desk },
      uSph: { value: sph },
      uSphC: { value: sphC },
      uSphF: { value: new Float32Array(NSPH).fill(-999) },
      uSphN: { value: NFIX },
      tDeskAO: { value: null },
      uDeskAO: { value: new THREE.Vector4(-DESK.w / 2, -DESK.d / 2, 1 / DESK.w, 1 / DESK.d) },
      tMirror: { value: null },
      uMirror: { value: new THREE.Vector4(1, 0, 0, 0) },
      uMirrorVP: { value: new M4() },
    };
    this.defines = {
      FLOOR: `${NAMES.indexOf('floor')}.`,
      DYE: `${NAMES.indexOf('paint')}.`,
      BOOK: `${NAMES.indexOf('book')}.`,
      LAMPI: `${LAMP_I}.`,
      NSPH,
      NFIX,
    };
  }

  material(frag, { cls = 2, dynamic = false, lite = false, free = false, ...rest } = {}) {
    const defines = { ...this.defines, CLS: cls };
    if (dynamic) defines.DYNAMIC = 1;
    if (lite) defines.LITE = 1;
    if (free) defines.FREE = 1;
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: rest.vert ?? VERT,
      fragmentShader: frag,
      uniforms: { ...this.u, ...rest.uniforms },
      defines,
      side: rest.side ?? THREE.FrontSide,
      transparent: !!rest.transparent,
      depthWrite: rest.depthWrite ?? !rest.transparent,
      ...(rest.transparent
        ? {
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
          }
        : { blending: THREE.NoBlending }),
    }); // alpha 는 깊이값이므로, 반투명 물체는 덮어쓰지 않는다
  }

  // -------------------------------------------------------------- 형상 → GPU
  #geometry(part, dynamic) {
    const count = part.n,
      normals = new Int8Array(count * 4),
      matBytes = new Uint8Array(count * 4),
      attr = {};
    for (let i = 0; i < count; i++) {
      for (let axis = 0; axis < 3; axis++) normals[i * 4 + axis] = Math.round(part.N[i * 3 + axis] * 127);
      matBytes[i * 4] = part.M[i];
      matBytes[i * 4 + 1] = part.T[i];
      matBytes[i * 4 + 2] = part.S[i];
      if (!dynamic) {
        matBytes[i * 4 + 3] = part.C[i] & 255;
        normals[i * 4 + 3] = part.C[i] >> 8;
      }
    } // 남는 2 바이트에 UV 전개도의 구획 번호를 넣는다
    attr.position = new THREE.BufferAttribute(part.P.slice(0, count * 3), 3);
    attr.aN = new THREE.BufferAttribute(normals, 4, true);
    attr.aO = new THREE.BufferAttribute(part.O.slice(0, count * 3), 3);
    attr.aM = new THREE.BufferAttribute(matBytes, 4, false);
    if (dynamic) attr.aB = new THREE.BufferAttribute(part.B.slice(0, count), 1, false);
    else {
      const lightUv = new Uint16Array(count * 2);
      for (let i = 0; i < count; i++) {
        lightUv[i * 2] = Math.round((part.LM[i * 2] / ATLAS.width) * 65535);
        lightUv[i * 2 + 1] = Math.round((part.LM[i * 2 + 1] / ATLAS.height) * 65535);
      }
      attr.aLm = new THREE.BufferAttribute(lightUv, 2, true);
    }
    return attr;
  }
  #mesh(attr, index, box) {
    const geom = new THREE.BufferGeometry();
    for (const attrName in attr) geom.setAttribute(attrName, attr[attrName]);
    geom.setIndex(index);
    geom.boundingSphere = new THREE.Sphere(new V3(), 1e6);
    return { g: geom, box };
  }

  #meshes({ stat }, { rects: charts, ranges }) {
    // UV 전개도의 구획은 베이크할 때의 배치를 그대로 쓴다
    stat.LM = new Float32Array(stat.n * 2);
    for (let i = 0; i < stat.n; i++) {
      const chart = stat.C[i],
        x = charts[chart * 4],
        yPacked = charts[chart * 4 + 1],
        y = yPacked & 0x7fff,
        rectW = charts[chart * 4 + 2],
        rectH = charts[chart * 4 + 3],
        [chartW, chartH] = stat.charts[chart];
      let u = Math.min(1, Math.max(0, stat.U[i * 2] / chartW)),
        v = Math.min(1, Math.max(0, stat.U[i * 2 + 1] / chartH));
      if (yPacked & 0x8000) [u, v] = [v, u];
      stat.LM[i * 2] = x + 0.5 + u * (rectW - 1);
      stat.LM[i * 2 + 1] = y + 0.5 + v * (rectH - 1);
    }
    this.floors = this.#floors(stat, ranges);
    this.u.tRange.value = tex(
      Float32Array.from(ranges, (x) => x / 65535),
      2,
      ranges.length / 8,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    const attr = this.#geometry(stat, false),
      scene = (this.scene = new THREE.Scene()),
      lite = (this.lite = new THREE.Scene()),
      shade = (this.shade = new THREE.Scene()),
      glass = (this.glass = new THREE.Scene());
    for (const layer of [scene, lite, shade, glass]) layer.matrixWorldAutoUpdate = false;
    this.items = [];
    const cls = { wood: 0, metal: 1, plain: 2 },
      cell = 36;
    this.mats = {};
    this.liteMats = {};
    for (const kind in cls) {
      this.mats[kind] = this.material(FRAG, { cls: cls[kind] });
      this.liteMats[kind] = this.material(FRAG, { cls: cls[kind], lite: true });
    }
    this.skyMat = this.material(SKY_FRAG, { side: THREE.DoubleSide });
    this.skyMain = this.material(SKY_FRAG, { side: THREE.DoubleSide });
    this.skyMain.defines.DEPTH = 1; // 본 화면용은 깊이를 적는다
    this.depthMat = this.material(DEPTH_FRAG, { vert: DEPTH_VERT, side: THREE.DoubleSide });
    this.glassMat = this.material(GLASS_FRAG);
    this.paneMat = this.material(GLASS_FRAG, { transparent: true });
    for (const [name, idx] of stat.groups) {
      const [zone, kind] = name.split(':'),
        bins = new Map();
      for (let i = 0; i < idx.length; i += 3) {
        const x = stat.P[idx[i] * 3],
          key = zone === 'room' ? 'r' : Math.floor((x + 130) / cell);
        let bin = bins.get(key);
        if (!bin) bins.set(key, (bin = []));
        bin.push(idx[i], idx[i + 1], idx[i + 2]);
      }
      for (const [, tri] of bins) {
        const box = new THREE.Box3(),
          point = new V3();
        for (const vertIdx of tri) box.expandByPoint(point.fromArray(stat.P, vertIdx * 3));
        const { g: geom } = this.#mesh(attr, new THREE.BufferAttribute(Uint32Array.from(tri), 1), box),
          item = { box, room: zone === 'room', kind, list: [] };
        const add = (layer, mat, order = 0) => {
          const mesh = new THREE.Mesh(geom, mat);
          mesh.frustumCulled = false;
          mesh.matrixAutoUpdate = false;
          mesh.renderOrder = order;
          layer.add(mesh);
          item.list.push(mesh);
          return mesh;
        };
        if (kind === 'glass' || kind === 'pane') {
          item.main = add(glass, kind === 'glass' ? this.glassMat : this.paneMat, kind === 'glass' ? 0 : 5);
        } else if (kind === 'sky') {
          item.main = add(scene, this.skyMain, 9);
          item.lite = add(lite, this.skyMat);
        } else {
          item.main = add(scene, this.mats[kind], zone === 'room' ? 5 : 1);
          item.lite = add(lite, this.liteMats[kind]);
          if (zone !== 'room') item.shade = add(shade, this.depthMat);
        }
        this.items.push(item);
      }
    }
  }

  /** 바닥과 깔개의 윗면이 UV 전개도의 어디에 베이크되어 있는지: 위치 (x, z) → 전개도 좌표(1차식)와 밝기 범위. 바닥에 떨어진 공을 비추는 데 쓴다 */
  #floors(stat, ranges) {
    const out = { u: [], v: [], a: [], b: [] };
    for (const name of ['floor', 'rug']) {
      const matIdx = NAMES.indexOf(name),
        byChart = new Map();
      for (let i = 0; i < stat.n; i++)
        if (stat.M[i] === matIdx && stat.N[i * 3 + 1] > 0.999)
          byChart.set(stat.C[i], (byChart.get(stat.C[i]) ?? []).concat(i));
      const [chart, list] = [...byChart]
        .map(([chartId, verts]) => {
          const x = verts.map((i) => stat.P[i * 3]);
          return [chartId, verts, Math.max(...x) - Math.min(...x)];
        })
        .sort((p, q) => q[2] - p[2])[0]; // 가장 넓은 면
      const fit = (axis, size) => {
        const sums = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
        for (const i of list) {
          const sample = [stat.P[i * 3], stat.P[i * 3 + 2], 1, stat.LM[i * 2 + axis] / size];
          for (let p = 0; p < 3; p++) for (let q = 0; q < 4; q++) sums[p][q] += sample[p] * sample[q];
        } // 최소제곱
        for (let p = 0; p < 3; p++)
          for (let q = 0; q < 3; q++)
            if (q !== p) {
              const factor = sums[q][p] / sums[p][p];
              for (let z = p; z < 4; z++) sums[q][z] -= factor * sums[p][z];
            }
        return new THREE.Vector4(sums[0][3] / sums[0][0], sums[1][3] / sums[1][1], sums[2][3] / sums[2][2], 0);
      };
      const rangeAt = (offset) => new THREE.Vector4(...[0, 1, 2, 3].map((z) => ranges[chart * 8 + offset + z] / 65535));
      out.u.push(fit(0, ATLAS.width));
      out.v.push(fit(1, ATLAS.height));
      out.a.push(rangeAt(0));
      out.b.push(rangeAt(4));
    }
    return out;
  }

  // -------------------------------------------------------------- 움직이는 것
  #dynamics({ dyn, idx }, world) {
    const attr = this.#geometry(dyn, true),
      cls = { wood: 0, metal: 1, plain: 2 };
    this.dynScene = new THREE.Scene();
    this.dynLite = new THREE.Scene();
    this.dynShade = new THREE.Scene();
    this.dynGlass = new THREE.Scene();
    for (const layer of [this.dynScene, this.dynLite, this.dynShade, this.dynGlass])
      layer.matrixWorldAutoUpdate = false;
    this.dynDepth = this.material(DEPTH_FRAG, { vert: DEPTH_VERT, dynamic: true, side: THREE.DoubleSide });
    // 공의 그림자는 계산으로 그리므로 그림자 맵에 넣지 않는다. 실은 너무 가늘어 실제로도 그림자가 거의 생기지 않는다
    const thread = NAMES.indexOf('thread');
    const radius = new Map(
        world.bodies.filter((b) => b.ball || /^cradle/.test(b.id)).map((b) => [idx.get(b.id), b.ball?.r ?? 1.1]),
      ),
      onBall = (i) => {
        const ballRadius = radius.get(dyn.B[i]);
        return (
          ballRadius &&
          Math.abs(Math.hypot(dyn.P[i * 3], dyn.P[i * 3 + 1], dyn.P[i * 3 + 2]) - ballRadius) < 0.01 * ballRadius
        );
      };
    for (const [name, tri] of dyn.groups) {
      const kind = name.split(':')[1],
        { g: geom } = this.#mesh(attr, new THREE.BufferAttribute(Uint32Array.from(tri), 1));
      const cast = [];
      for (let i = 0; i < tri.length; i += 3)
        if (!onBall(tri[i]) && dyn.M[tri[i]] !== thread) cast.push(tri[i], tri[i + 1], tri[i + 2]);
      const add = (layer, mat) => {
        const mesh = new THREE.Mesh(geom, mat);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        layer.add(mesh);
      };
      if (kind === 'glass') {
        add(this.dynGlass, this.material(GLASS_FRAG, { dynamic: true }));
        continue;
      } // 유리의 그림자는 계산으로 그린다
      add(this.dynScene, this.material(FRAG, { cls: cls[kind], dynamic: true }));
      add(this.dynLite, this.material(FRAG, { cls: cls[kind], dynamic: true, lite: true }));
      if (cast.length) {
        const mesh = new THREE.Mesh(
          this.#mesh(attr, new THREE.BufferAttribute(Uint32Array.from(cast), 1)).g,
          this.dynDepth,
        );
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.dynShade.add(mesh);
      }
    }
    // 공 목록(반사·접지 그림자·집광에 쓴다)
    this.spheres = [];
    this.dominoes = [];
    for (const body of world.bodies) {
      const i = idx.get(body.id);
      if (!i) continue;
      const visual = world.visuals.find((x) => x.body === body.id);
      if (body.ball || /^cradle/.test(body.id)) {
        const slot = this.spheres.length,
          ballRadius = body.ball?.r ?? 1.1,
          glass = visual.mat === 'glass',
          paint = visual.look === 'lacquerRed';
        const color = glass
          ? GLASS_TINT[GLASS[visual.look]].map((x) => 0.25 + 0.75 * x ** 0.6)
          : paint
            ? TABLE.lacquerRed.a
            : (TABLE[visual.look]?.a ?? [0.6, 0.6, 0.6]);
        this.spheres.push({ id: body.id, y0: body.pos[1], i, r: ballRadius, k: slot });
        this.u.uSph.value[slot].w = ballRadius;
        this.u.uSphC.value[slot].set(...color, glass ? 2 : paint ? 1 : 0);
        this.bodyX.set([0, 0, ballRadius, slot], i * 4);
      } else if (/^(dom|grow)\d/.test(body.id)) {
        const size = visual.size,
          [mat, tint] = materialOf(visual);
        this.bodyX.set([size[1], tint + (NAMES[mat] === 'grow' ? 256 : 0), 0, -1], i * 4); // 높이와 염료 번호(공에 비치는 패의 색)
        this.dominoes.push({ i, size: size });
      }
    }
    this.wheel = idx.get('~wheel');
    this.idx = idx;
    this.setTape(this.tape);
    this.balls = new Balls(this);
  }
  /** 궤적 테이프를 바꿔 끼운다(중력을 바꾼 실험) */
  setTape(tape) {
    this.tape = tape;
    this.tracks = tape.bodies.map((body) => ({ b: body, i: this.idx.get(body.id) }));
  }

  /** 공 아래가 나무나 금속 받침으로 막혀 있을 때 그 받침의 높이. 아무것도 없으면 -999. 받침보다 아래의 면에는 이 공이 비치지 않는다 */
  #under({ id, y0, r: radius }, x, y, z) {
    const [funnelX, , funnelZ] = this.world.marks.funnel;
    if (/^cradle/.test(id)) return y0 - radius - 0.4;
    if (/^marble/.test(id))
      return Math.hypot(x - funnelX, z - funnelZ) < 9.6 && y > 14 && y < 24 ? -999 : y - radius - 0.5;
    if (id === 'ballB') return y > 21 && z < -6.1 ? y - radius - 0.9 : -999;
    if (id === 'red') return y > 30 && z < -12 ? y - radius - 0.6 : -999;
    return x > -3 || (x > -83 && x < -72 && y < 26) ? y - radius - 0.9 : -999; // ballA: 쌓기 나무 위와, 징 아래의 받침 접시
  }

  /** t: 밀리초(기준 중력에서의 시각) */
  setTime(time) {
    this.time = time;
    this.balls?.clear();
    const poses = this.bodyData,
      bodyCount = this.nb,
      pos = [0, 0, 0],
      quat = [0, 0, 0, 1],
      scalarAt = (id) => this.tape.scalar(id, time);
    for (const { b: body, i } of this.tracks) {
      this.tape.position(body, time, pos);
      this.tape.rotation(body, time, quat);
      poses.set(pos, i * 4);
      poses.set(quat, (bodyCount + i) * 4);
    }
    this.#settle(scalarAt('rope') - this.tape.scalar('rope', 0), scalarAt('lampT'), scalarAt('scroll'));
  }
  /** 지금 실시간으로 움직이는 장치의 모습을 옮긴다. H 는 백그라운드(Worker)가 늘어놓은 숫자들, dt 는 이전 프레임부터 지난 초 */
  setLive(head, dt = 0.016) {
    const poses = this.bodyData,
      bodyCount = this.nb,
      end = head.length - MAX * BALL;
    let i = 1;
    for (let offset = TOP; offset < end; offset += STRIDE, i++) {
      for (let axis = 0; axis < 3; axis++) poses[i * 4 + axis] = head[offset + axis];
      for (let axis = 0; axis < 4; axis++) poses[(bodyCount + i) * 4 + axis] = head[offset + 3 + axis];
    }
    this.balls.update(head, end, dt);
    const bucket = (this.bucket ??= this.world.bodies.find((x) => x.id === 'bucket')),
      tape = this.tape;
    this.#settle(
      tape.scalar('rope', 900) - tape.scalar('rope', 0) - (bucket.pos[1] - poses[this.idx.get('bucket') * 4 + 1]),
      head[AT.lampT],
      head[AT.scroll],
    ); // 양동이가 내려간 만큼 고정쇠 쪽 실이 짧아진다
  }
  /** 강체의 자세가 정해진 뒤의 마무리. rope: 도르래에서 고정쇠까지의 실 길이  T: 필라멘트 온도  scroll: 두루마리가 풀린 길이 */
  #settle(rope, temp, scroll) {
    const poses = this.bodyData,
      bodyCount = this.nb,
      [wx, wy, wz, wheelR] = this.world.marks.wheel,
      angle = rope / wheelR;
    poses.set([wx, wy, wz], this.wheel * 4);
    poses.set([0, 0, Math.sin(angle / 2), Math.cos(angle / 2)], (bodyCount + this.wheel) * 4);
    for (const sphere of this.spheres) {
      const x = poses[sphere.i * 4],
        y = poses[sphere.i * 4 + 1],
        z = poses[sphere.i * 4 + 2];
      this.u.uSph.value[sphere.k].set(x, y, z, sphere.r);
      this.u.uSphF.value[sphere.k] = this.#under(sphere, x, y, z);
    }
    this.u.tBody.value.needsUpdate = true;
    // 필라멘트: 온도의 4 제곱으로 빛나고, 온도가 낮을수록 붉다
    const x = temp / 2700;
    this.lampT = temp;
    const glow = Math.max(0, x) ** 9;
    this.u.uLamp.value.set(
      LAMP_C[0],
      LAMP_C[1] * Math.min(1, x ** 3),
      LAMP_C[2] * Math.min(1, x ** 6),
      glow < 1e-3 ? 0 : glow,
    );
    this.extras?.update(scroll);
  }

  // -------------------------------------------------------------- 그림자
  #sunBasis() {
    const z = new V3(...SUN),
      x = new V3(0, 1, 0).cross(z).normalize(),
      y = z.clone().cross(x);
    return { x, y, z };
  }
  #ortho(centerX, centerY, halfX, halfY, zNear, zFar) {
    const { x, y, z } = this.#sunBasis(),
      depth = zFar - zNear;
    return new M4().set(
      x.x / halfX,
      x.y / halfX,
      x.z / halfX,
      -centerX / halfX,
      y.x / halfY,
      y.y / halfY,
      y.z / halfY,
      -centerY / halfY,
      (-2 * z.x) / depth,
      (-2 * z.y) / depth,
      (-2 * z.z) / depth,
      (zFar + zNear) / depth,
      0,
      0,
      0,
      1,
    );
  }
  #depthTarget(width, height) {
    const depthTex = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depthTex.compareFunction = THREE.LessEqualCompare;
    depthTex.minFilter = depthTex.magFilter = THREE.LinearFilter;
    return new THREE.WebGLRenderTarget(width, height, {
      depthTexture: depthTex,
      format: THREE.RGFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
  }
  #sunTargets() {
    const { x, y, z } = this.#sunBasis(),
      boundsMin = [1e9, 1e9, 1e9],
      boundsMax = [-1e9, -1e9, -1e9];
    for (const px of [-117, 117])
      for (const py of [-1, 58])
        for (const pz of [-42, 42]) {
          const corner = new V3(px, py, pz);
          [x, y, z].forEach((axis, i) => {
            const along = corner.dot(axis);
            boundsMin[i] = Math.min(boundsMin[i], along);
            boundsMax[i] = Math.max(boundsMax[i], along);
          });
        }
    const centerX = (boundsMin[0] + boundsMax[0]) / 2,
      centerY = (boundsMin[1] + boundsMax[1]) / 2,
      half = Math.max(boundsMax[0] - boundsMin[0], boundsMax[1] - boundsMin[1]) / 2 + 1;
    this.sunRange = [boundsMin[2] - 2, boundsMax[2] + 2];
    this.u.uSunSVP.value.copy(this.#ortho(centerX, centerY, half, half, ...this.sunRange));
    this.sunSpan = this.sunRange[1] - this.sunRange[0];
    this.u.uSunS.value.set(2 * half, this.q.sun, this.sunSpan);
    this.u.uSunX.value.copy(x);
    this.u.uSunY.value.copy(y);
    this.sunS = this.#depthTarget(this.q.sun, this.q.sun);
    this.sunD = this.#depthTarget(this.q.sunD, this.q.sunD);
    this.u.tSunS.value = this.sunS.depthTexture;
    this.u.tSunSZ.value = this.sunS.texture;
    this.u.tSunD.value = this.sunD.depthTexture;
    this.u.tSunDZ.value = this.sunD.texture;
  }
  draw(scene, target, viewProj, clear = true, face) {
    const { gl } = this;
    if (viewProj) this.u.uVP.value.copy(viewProj);
    gl.setRenderTarget(target, face);
    if (clear) gl.clear(true, true, false);
    gl.render(scene, this.dummy);
  }
  #shadow(scene, target, viewProj) {
    this.gl.setClearColor(0xffffff, 1);
    this.draw(scene, target, viewProj);
    this.gl.setClearColor(0, 1);
  }
  renderSunStatic() {
    this.#shadow(this.shade, this.sunS, this.u.uSunSVP.value);
  }
  renderSunDynamic(center, radius) {
    const { x, y } = this.#sunBasis(),
      mapSize = this.q.sunD,
      half = Math.min(150, Math.max(24, radius)),
      texel = (2 * half) / mapSize; // 1 texel 단위로 움직여 그림자 가장자리의 떨림을 막는다
    const centerX = Math.round(center.dot(x) / texel) * texel,
      centerY = Math.round(center.dot(y) / texel) * texel;
    this.u.uSunD.value.set(2 * half, mapSize, this.sunSpan);
    this.u.uSunDVP.value.copy(this.#ortho(centerX, centerY, half, half, ...this.sunRange));
    this.#shadow(this.dynShade, this.sunD, this.u.uSunDVP.value);
  }

  // -------------------------------------------------------------- 도미노의 접지 그림자
  #footprints() {
    const { nu: countU, nv: countV, np: countP } = FOOT,
      footTex = new THREE.Data3DTexture(footprintTable(DOMINO), countU, countV, countP);
    footTex.format = THREE.RedFormat;
    footTex.minFilter = footTex.magFilter = THREE.LinearFilter;
    footTex.unpackAlignment = 1;
    footTex.needsUpdate = true;
    const count = this.dominoes.length,
      geom = new THREE.InstancedBufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    geom.setIndex([0, 1, 2, 0, 2, 3]);
    this.footA = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.footB = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    geom.setAttribute('iA', this.footA);
    geom.setAttribute('iB', this.footB);
    geom.instanceCount = count;
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { t: { value: footTex }, d: this.u.uDeskAO },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      blendEquation: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
      blendEquationAlpha: THREE.MinEquation,
      side: THREE.DoubleSide,
      vertexShader:
        HEAD +
        `in vec3 position; in vec4 iA; in vec3 iB; uniform vec4 d; out vec3 c; flat out float y;
        void main() { vec2 q = vec2(mix(${FOOT.u0}., ${FOOT.u1}., position.x), mix(-${FOOT.v1}., ${FOOT.v1}., position.y)); c = vec3(position.x, q.y / ${FOOT.v1}., iB.x); y = 1. - iB.z / 32.; q *= iB.y;
        vec2 w = iA.xy + vec2(q.x * iA.z - q.y * iA.w, q.x * iA.w + q.y * iA.z); gl_Position = vec4((w - d.xy) * d.zw * 2. - 1., 0., 1.); }`,
      fragmentShader:
        HEAD +
        `in vec3 c; flat in float y; uniform sampler3D t; out vec4 o; void main() { float a = texture(t, vec3(c.x, abs(c.y), (c.z * ${countP - 1}. + .5) / ${countP}.)).r; float e = smoothstep(0., .12, c.x) * smoothstep(1., .85, c.x) * smoothstep(1., .75, abs(c.y)); o = vec4(vec3(mix(1., a, e)), y); }`,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    this.footScene = new THREE.Scene();
    this.footScene.add(mesh);
    this.deskAO = new THREE.WebGLRenderTarget(1536, 544, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.u.tDeskAO.value = this.deskAO.texture;
  }
  renderFootprints() {
    const poses = this.bodyData,
      bodyCount = this.nb,
      footA = this.footA.array,
      footB = this.footB.array,
      rot = (quatOffset, k, vec) => {
        const x = poses[quatOffset],
          y = poses[quatOffset + 1],
          z = poses[quatOffset + 2],
          w = poses[quatOffset + 3],
          tx = 2 * (y * vec[2] - z * vec[1]),
          ty = 2 * (z * vec[0] - x * vec[2]),
          tz = 2 * (x * vec[1] - y * vec[0]);
        return [
          vec[0] + w * tx + y * tz - z * ty,
          vec[1] + w * ty + z * tx - x * tz,
          vec[2] + w * tz + x * ty - y * tx,
        ];
      };
    this.dominoes.forEach(({ i, size: [thick, height] }, index) => {
      const quatOffset = (bodyCount + i) * 4,
        up = rot(quatOffset, 0, [0, 1, 0]),
        ex = rot(quatOffset, 0, [1, 0, 0]);
      let fallX = up[0],
        fallZ = up[2];
      const len = Math.hypot(fallX, fallZ);
      if (len < 0.02) {
        fallX = ex[0];
        fallZ = ex[2];
      }
      const invLen = 1 / (Math.hypot(fallX, fallZ) || 1);
      fallX *= invLen;
      fallZ *= invLen;
      const sign = ex[0] * fallX + ex[2] * fallZ >= 0 ? 1 : -1; // 쓰러지는 쪽의 아래 모서리가 바닥에 남는다
      const off = poses[i * 4 + 1] < -1 ? 0 : 1; // 책상에서 떨어진 패의 그림자는 상판에 그리지 않는다
      footA.set(
        [
          poses[i * 4] - (up[0] * height) / 2 + (sign * ex[0] * thick) / 2,
          poses[i * 4 + 2] - (up[2] * height) / 2 + (sign * ex[2] * thick) / 2,
          fallX,
          fallZ,
        ],
        index * 4,
      );
      footB.set(
        [
          Math.acos(Math.min(1, Math.max(0, up[1]))) / (Math.PI / 2),
          (off * height) / DOMINO[1],
          Math.max(0, poses[i * 4 + 1] - (up[1] * height) / 2 - (Math.abs(ex[1]) * thick) / 2),
        ],
        index * 3,
      );
    });
    this.footA.needsUpdate = this.footB.needsUpdate = true;
    const { gl } = this;
    gl.setRenderTarget(this.deskAO);
    gl.setClearColor(0xffffff, 1);
    gl.clear(true, false, false);
    gl.setClearColor(0, 1);
    gl.render(this.footScene, this.dummy);
  }

  // -------------------------------------------------------------- 책상에 비치는 반사
  #mirror() {
    this.mirrorRT = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    this.u.tMirror.value = this.mirrorRT.texture;
  }
  renderMirror(width, height) {
    const mirrorW = Math.max(8, Math.round(width * this.q.mirror)),
      mirrorH = Math.max(8, Math.round(height * this.q.mirror));
    if (this.mirrorRT.width !== mirrorW || this.mirrorRT.height !== mirrorH) this.mirrorRT.setSize(mirrorW, mirrorH);
    const flip = new M4().makeScale(1, -1, 1),
      viewProj = this.VP.clone().multiply(flip),
      eye = this.u.uEye.value.clone();
    this.u.uMirrorVP.value.copy(viewProj);
    this.u.uMirror.value.set(this.pxPerRad * this.q.mirror, 1 / mirrorW, 1 / mirrorH, 1);
    this.u.uEye.value.y *= -1;
    this.u.uClip.value.set(0, 1, 0, -0.02);
    this.#sides(THREE.BackSide);
    this.draw(this.lite, this.mirrorRT, viewProj);
    this.draw(this.dynLite, this.mirrorRT, null, false);
    this.#sides(THREE.FrontSide);
    this.u.uClip.value.set(0, 0, 0, 1);
    this.u.uEye.value.copy(eye);
  }

  #sides(side) {
    for (const layer of [this.lite, this.dynLite]) for (const mesh of layer.children) mesh.material.side = side;
  }

  // -------------------------------------------------------------- 반사 계산
  async captureEnv(step = async () => {}) {
    const cubeSize = 256,
      cube = new THREE.WebGLCubeRenderTarget(cubeSize, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      });
    const envTarget = (this.envRT = new THREE.WebGLRenderTarget(512, 256 * ENV.n, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    }));
    const faces = [
      [
        [1, 0, 0],
        [0, -1, 0],
      ],
      [
        [-1, 0, 0],
        [0, -1, 0],
      ],
      [
        [0, 1, 0],
        [0, 0, 1],
      ],
      [
        [0, -1, 0],
        [0, 0, -1],
      ],
      [
        [0, 0, 1],
        [0, -1, 0],
      ],
      [
        [0, 0, -1],
        [0, -1, 0],
      ],
    ];
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: { t: { value: cube.texture }, r: { value: 0 }, s: { value: 1 }, o: { value: new THREE.Vector2() } },
      vertexShader: HEAD + 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader:
        HEAD +
        `uniform samplerCube t; uniform float r, s; uniform vec2 o; out vec4 c;
        vec3 dir(vec2 u) { u = u * 2. - 1.; vec3 d = vec3(u.x, 1. - abs(u.x) - abs(u.y), u.y); if (d.y < 0.) d.xz = (1. - abs(d.zx)) * vec2(d.x >= 0. ? 1. : -1., d.z >= 0. ? 1. : -1.); return normalize(d); }
        void main() { vec3 N = dir((gl_FragCoord.xy - o - 1.) / (s - 2.)); if (r < .01) { c = vec4(textureLod(t, N, .3).rgb, 1.); return; }
          vec3 u = abs(N.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), T = normalize(cross(u, N)), B = cross(N, T); float a = r * r, w = 0.; vec3 sum = vec3(0.);
          for (int i = 0; i < 96; i++) { float e1 = (float(i) + .5) / 96., e2 = fract(float(i) * .61803398875), ph = 2. * PI * e2, ct = sqrt((1. - e1) / (1. + (a * a - 1.) * e1)), st = sqrt(1. - ct * ct); vec3 H = T * st * cos(ph) + B * st * sin(ph) + N * ct, L = 2. * ct * H - N; float nl = dot(N, L); if (nl <= 0.) continue;
            float d = ct * ct * (a * a - 1.) + 1., D = a * a / (PI * d * d), pdf = D * .25, om = 1. / (96. * pdf), lod = .5 * log2(om * ${cubeSize * cubeSize * 6}. / (4. * PI)) + 1.; vec3 v = textureLod(t, L, max(lod, 0.)).rgb; sum += min(v, vec3(40.)) * nl; w += nl; }
          c = vec4(sum / w, 1.); }`,
    });
    const quad = new THREE.Scene(),
      geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const quadMesh = new THREE.Mesh(geom, mat);
    quadMesh.frustumCulled = false;
    quad.add(quadMesh);
    const proj = new M4().makePerspective(-0.5, 0.5, 0.5, -0.5, 0.5, 900),
      tiles = [
        [0, 0, 256, 0],
        [256, 0, 128, 0.1],
        [384, 0, 64, 0.2],
        [448, 0, 64, 0.35],
        [384, 64, 64, 0.6],
        [448, 64, 64, 1],
      ];
    for (const item of this.items) if (item.lite) item.lite.visible = true;
    const none = this.u.tEnv.value;
    this.u.tEnv.value = null;
    void none;
    for (let station = 0; station < ENV.n; station++) {
      const eye = new V3(ENV.x0 + ENV.dx * station, ENV.y, 8);
      faces.forEach(([forward, up], i) => {
        const viewMat = new M4()
          .lookAt(eye, eye.clone().add(new V3(...forward)), new V3(...up))
          .setPosition(eye)
          .invert();
        this.u.uEye.value.copy(eye);
        cube.texture.generateMipmaps = i === 5;
        this.draw(this.lite, cube, proj.clone().multiply(viewMat), true, i);
      });
      for (const [x, y, tileSize, rough] of tiles) {
        mat.uniforms.r.value = rough;
        mat.uniforms.s.value = tileSize;
        mat.uniforms.o.value.set(x, station * 256 + y);
        envTarget.viewport.set(x, station * 256 + y, tileSize, tileSize);
        envTarget.scissor.copy(envTarget.viewport);
        envTarget.scissorTest = true;
        this.gl.setRenderTarget(envTarget);
        this.gl.render(quad, this.dummy);
      }
      if (station % 2) await step('반사를 계산하고 있습니다', (station + 1) / ENV.n);
    }
    this.u.tEnv.value = envTarget.texture;
    cube.dispose();
    mat.dispose();
  }

  // -------------------------------------------------------------- 한 장 그리기
  /**
   * cam: { eye, target, up?, fov, focus, aperture }
   *   shift: 화면 중심을 옮기는 양(-1~1). 해설 패널에 가려지는 만큼, 보여 주고 싶은 것을 보이는 쪽으로 옮긴다
   *   lens:  렌즈 구경 안의 어느 위치에서 찍을지(cm). 초점이 맞는 면은 움직이지 않으므로, 겹치면 진짜 보케가 된다
   * opt.tile: { W, H, x, y } 큰 한 장 중 왼쪽 아래 (x, y) 에서 w × h 만큼만 그린다
   */
  setCamera(cam, width, height, { jitter = [0, 0], tile } = {}) {
    const fullW = tile?.W ?? width,
      fullH = tile?.H ?? height,
      view = this.view;
    view.fov = cam.fov;
    view.aspect = fullW / fullH;
    view.near = 2;
    view.far = 900;
    view.position.copy(cam.eye);
    view.up.set(...(cam.up ?? [0, 1, 0]));
    view.lookAt(cam.target);
    view.updateProjectionMatrix();
    const proj = view.projectionMatrix.elements;
    if (cam.shift) {
      proj[8] -= cam.shift[0];
      proj[9] -= cam.shift[1];
    }
    if (cam.lens) {
      const [dx, dy] = cam.lens;
      view.translateX(dx);
      view.translateY(dy);
      proj[8] -= (proj[0] * dx) / cam.focus;
      proj[9] -= (proj[5] * dy) / cam.focus;
    }
    if (tile) {
      const scaleX = fullW / width,
        scaleY = fullH / height;
      proj[0] *= scaleX;
      proj[8] = proj[8] * scaleX - (fullW - 2 * tile.x - width) / width;
      proj[5] *= scaleY;
      proj[9] = proj[9] * scaleY - (fullH - 2 * tile.y - height) / height;
    }
    proj[8] += (2 * jitter[0]) / width;
    proj[9] += (2 * jitter[1]) / height;
    view.updateMatrixWorld(true);
    this.VP = (this.VP ?? new M4()).multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
    this.u.uEye.value.copy(view.position);
    this.pxPerRad = fullH / 2 / Math.tan((cam.fov * Math.PI) / 360);
    this.cam = cam;
    const frustum = new THREE.Frustum().setFromProjectionMatrix(this.VP);
    for (const item of this.items) if (item.main) item.main.visible = frustum.intersectsBox(item.box);
    const flip = new THREE.Frustum().setFromProjectionMatrix(this.VP.clone().multiply(new M4().makeScale(1, -1, 1)));
    this.flipVisible = this.items.map((item) => flip.intersectsBox(item.box) && item.box.max.y > 0);
  }
  render(cam, width, height, opt = {}) {
    this.gl.info.reset();
    this.setCamera(cam, width, height, opt);
    this.u.uDay.value = this.day;
    this.u.uSunK.value = this.sunK;
    this.u.uJit.value = opt.noise ?? 0;
    const dist = cam.eye.distanceTo(cam.target);
    this.renderSunDynamic(
      cam.target,
      dist *
        Math.tan((cam.fov * Math.PI) / 360) *
        Math.max(1, opt.tile ? opt.tile.W / opt.tile.H : width / height) *
        1.7 +
        12,
    );
    this.renderFootprints();
    if (this.q.mirror && cam.eye.y > 0) {
      this.items.forEach((item, i) => {
        if (item.lite) item.lite.visible = this.flipVisible[i];
      });
      this.renderMirror(width, height);
      this.VP.multiplyMatrices(this.view.projectionMatrix, this.view.matrixWorldInverse);
      this.u.uVP.value.copy(this.VP);
    } else this.u.uMirror.value.w = 0;
    const target = this.post.target(width, height);
    this.draw(this.dynScene, target, this.VP);
    this.draw(this.scene, target, null, false);
    this.draw(this.extras.scene, target, null, false);
    this.draw(this.dynGlass, target, null, false);
    this.draw(this.glass, target, null, false);
    this.draw(this.extras.glass, target, null, false);
    this.post.finish(cam, width, height, opt);
  }
}
