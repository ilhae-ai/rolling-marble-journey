// 추가한 공. 종류마다 형태 하나를 재사용하고, 놓은 개수만큼 늘어놓아 그린다
import * as THREE from 'three';
import { Writer } from './geometry.js';
import { FRAG, GLASS_FRAG } from './glsl.js';
import { NAMES, averageColor } from './materials.js';
import { GLASS_TINT } from './lut.js';
import { KINDS, MAX, BALL } from '../live/kinds.js';

/** 보이는 모습. mats: 재질(공마다 차례로 사용)  tint: 색 번호  type: 다른 물체에 비칠 때의 종류(0 금속 1 칠기·나무 2 유리) */
const LOOK = {
  steel: { cls: 1, mats: ['steel'], type: 0 },
  glass: { cls: 4, mats: ['glass'], type: 2, tint: (ballId) => ballId % 6 },
  wood: { cls: 0, mats: ['cherry', 'maple', 'walnut'], type: 1 },
  rubber: { cls: 2, mats: ['bounce'], type: 1, tint: (ballId) => (ballId * 97 + 40) % 256 },
  pong: { cls: 2, mats: ['pong'], type: 1 },
};
const NEAR = 8,
  REACH = 15; // 공 표면에 반사시킬 패의 수와 반사 범위(cm)
const hash = (seed) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

export class Balls {
  constructor(engine) {
    const eng = (this.e = engine),
      floors = eng.floors;
    this.base = eng.idx.get('~ball0');
    this.fix = eng.spheres.length;
    this.used = 0;
    this.touch = new Float32Array(MAX);
    this.color = new Map();
    this.near = new Float32Array(MAX * 2 * 4);
    const nearTex = (this.tNear = new THREE.DataTexture(this.near, 2, MAX, THREE.RGBAFormat, THREE.FloatType));
    nearTex.minFilter = nearTex.magFilter = THREE.NearestFilter;
    nearTex.needsUpdate = true;
    this.uniforms = {
      uFloorU: { value: floors.u },
      uFloorV: { value: floors.v },
      uFloorA: { value: floors.a },
      uFloorB: { value: floors.b },
      uRug: {
        value: new THREE.Vector3(
          ...((rug) => [rug.pos[0], rug.pos[2], rug.r - 0.5])(eng.world.visuals.find((vis) => vis.mat === 'rug')),
        ),
      },
      tNear: { value: nearTex },
    };
  }
  /** 셰이더를 백그라운드에서 준비한다. 끝날 때까지 공은 그릴 수 없다 */
  prepare() {
    return (this.ready ??= this.#build());
  }
  async #build() {
    const eng = this.e,
      wait = new THREE.Scene(),
      list = [];
    this.kinds = KINDS.map((kindDef) => {
      const look = LOOK[kindDef.id],
        writer = new Writer(4096),
        geom = new THREE.InstancedBufferGeometry(),
        bufAttr = (array, itemSize) => new THREE.BufferAttribute(array, itemSize);
      writer.begin({ grain: 'x', density: 1, seed: 3 });
      writer.ball(kindDef.r, 60, 32);
      const floatCount = writer.n * 3;
      geom.setAttribute('position', bufAttr(writer.P.slice(0, floatCount), 3));
      geom.setAttribute('aN', bufAttr(writer.N.slice(0, floatCount), 3));
      geom.setAttribute('aO', bufAttr(writer.O.slice(0, floatCount), 3));
      geom.setIndex(writer.idx);
      geom.instanceCount = 0;
      const matAttr = new THREE.InstancedBufferAttribute(new Uint8Array(MAX * 4), 4, false),
        bodyAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
      for (const instAttr of [matAttr, bodyAttr]) instAttr.setUsage(THREE.DynamicDrawUsage);
      geom.setAttribute('aM', matAttr);
      geom.setAttribute('aB', bodyAttr);
      const opts = { cls: look.cls, dynamic: true, free: true, uniforms: this.uniforms },
        frag = look.cls === 4 ? GLASS_FRAG : FRAG,
        meshes = [
          [look.cls === 4 ? eng.dynGlass : eng.dynScene, eng.material(frag, opts)],
          [eng.dynLite, eng.material(frag, { ...opts, lite: true })],
        ].map(([scene, material]) => {
          const x = new THREE.Mesh(geom, material);
          x.frustumCulled = false;
          x.matrixAutoUpdate = false;
          x.visible = false;
          wait.add(x);
          list.push([scene, x]);
          return x;
        });
      return { K: kindDef, L: look, g: geom, aM: matAttr, aB: bodyAttr, meshes, n: 0 };
    });
    await eng.gl.compileAsync(wait, eng.dummy);
    for (const [scene, x] of list) scene.add(x);
  }
  clear() {
    if (!this.used) return;
    this.used = 0;
    this.e.u.uSphN.value = this.fix;
    for (const entry of this.kinds) {
      entry.g.instanceCount = 0;
      for (const mesh of entry.meshes) mesh.visible = false;
    }
  }
  /** H 의 at 번째부터 늘어선 공을 옮겨 담는다 */
  update(head, start, dt) {
    if (!this.kinds) return;
    const { e: eng, base, fix } = this,
      bodyData = eng.bodyData,
      bodyX = eng.bodyX,
      bodyCount = eng.nb,
      spheres = eng.u.uSph.value,
      sphereColors = eng.u.uSphC.value,
      sphereFloors = eng.u.uSphF.value;
    let used = 0;
    for (const entry of this.kinds) entry.n = 0;
    for (let slot = 0; slot < MAX; slot++) {
      const offset = start + slot * BALL,
        kind = head[offset + 8],
        i = base + slot,
        j = fix + slot;
      if (kind < 0) {
        spheres[j].set(0, -999, 0, 0.1);
        this.touch[slot] = 0;
        continue;
      }
      used = slot + 1;
      const { K: kindDef, L: look, aM: matAttr, aB: bodyAttr } = this.kinds[kind],
        inst = this.kinds[kind].n++,
        x = head[offset],
        y = head[offset + 1],
        z = head[offset + 2],
        radius = head[offset + 7],
        ground = head[offset + 9],
        id = head[offset + 10],
        mat = NAMES.indexOf(look.mats[id % look.mats.length]),
        tint = look.tint?.(id) ?? 0;
      bodyData[i * 4] = x;
      bodyData[i * 4 + 1] = y;
      bodyData[i * 4 + 2] = z;
      bodyData[i * 4 + 3] = radius / kindDef.r - 1;
      for (let comp = 0; comp < 4; comp++) bodyData[(bodyCount + i) * 4 + comp] = head[offset + 3 + comp];
      const near = Math.min(1, radius / Math.max(radius, y - ground));
      this.touch[slot] += (near - this.touch[slot]) * (1 - Math.exp(-dt / 0.03));
      bodyX[i * 4] = 0;
      bodyX[i * 4 + 1] = this.touch[slot];
      bodyX[i * 4 + 2] = radius;
      bodyX[i * 4 + 3] = j;
      matAttr.array.set([mat, tint, Math.floor(hash(id) * 255), 0], inst * 4);
      bodyAttr.array[inst] = i;
      spheres[j].set(x, y, z, radius);
      sphereFloors[j] = ground - 0.5;
      const color = this.#colorOf(look, mat, tint);
      sphereColors[j].set(color[0], color[1], color[2], look.type);
      this.#neighbours(slot, x, y, z, radius);
    }
    for (const entry of this.kinds) {
      entry.g.instanceCount = entry.n;
      for (const mesh of entry.meshes) mesh.visible = entry.n > 0;
      entry.aM.needsUpdate = entry.aB.needsUpdate = entry.n > 0;
    }
    this.used = used;
    eng.u.uSphN.value = fix + used;
    eng.u.tBodyX.value.needsUpdate = true;
    this.tNear.needsUpdate = true;
  }
  /** 다른 물체에 비쳤을 때의 평균 색 */
  #colorOf(look, mat, tint) {
    const key = mat * 1000 + tint;
    let color = this.color.get(key);
    if (color) return color;
    if (look.type === 2) color = GLASS_TINT[tint].map((x) => 0.25 + 0.75 * x ** 0.6);
    else if (NAMES[mat] === 'bounce') {
      const colorA = averageColor('paint', tint),
        colorB = averageColor('paint', (tint + 118) % 256);
      color = colorA.map((x, i) => (x + colorB[i]) / 2);
    } else color = averageColor(NAMES[mat], 0);
    this.color.set(key, color);
    return color;
  }
  /** 근처에 서 있는 패를 가까운 순서로 골라 둔다(공 표면에 반사시키기 위해) */
  #neighbours(slot, x, y, z, radius) {
    const bodyData = this.e.bodyData,
      list = [];
    for (const { i, size } of this.e.dominoes) {
      const dist =
        Math.hypot(bodyData[i * 4] - x, bodyData[i * 4 + 1] - y, bodyData[i * 4 + 2] - z) - size[1] / 2 - radius;
      if (dist < REACH) list.push([dist, i]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (let rank = 0; rank < NEAR; rank++) this.near[slot * NEAR + rank] = list[rank]?.[1] ?? 0;
  }
}
