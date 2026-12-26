// 장치의 부품표를 조립한다. 하나의 기술에서 "물리(충돌체·질량)"와 "겉모습(형태·재질)"이 함께 나온다.
import { V, Q } from './vec.js';
import { G0 } from '../gravity.js';

/** 재료의 물성(밀도 g/cm³, 마찰 계수, 반발 계수) */
export const MATERIAL = {
  steel: { density: 7.85, mu: 0.3, e: 0.35, sound: 'steel' },
  bronze: { density: 8.25, mu: 0.3, e: 0.35, sound: 'steel' }, // 베릴륨동(단단하고 잘 튀며 전기가 통한다)
  brass: { density: 8.5, mu: 0.3, e: 0.35, sound: 'brass' },
  copper: { density: 8.96, mu: 0.3, e: 0.3, sound: 'brass' },
  glass: { density: 2.5, mu: 0.25, e: 0.45, sound: 'glass' },
  wood: { density: 0.65, mu: 0.4, e: 0.25, sound: 'wood' },
  paper: { density: 0.8, mu: 0.45, e: 0.1, sound: 'book' },
  felt: { density: 0.3, mu: 0.6, e: 0.05, sound: 'felt' },
  desk: { density: 0.7, mu: 0.45, e: 0.25, sound: 'desk' },
};

const r5 = (x) => Math.round(x * 1e5) / 1e5;
const rnd = (arr) => arr.map(r5);
const r7 = (arr) => arr.map((x) => Math.round(x * 1e7) / 1e7);

export class Builder {
  constructor() {
    this.bodies = [{ id: 'world', type: 'fixed', colliders: [], sound: 'desk' }];
    this.joints = [];
    this.wires = [];
    this.revolves = [];
    this.ropes = [];
    this.movers = [];
    this.rules = [];
    this.cradles = [];
    this.fields = [];
    this.visuals = [];
    this.marks = {};
    this.lights = [];
  }

  /** 움직이지 않는 부품. phys=false 면 겉모습만 */
  fixed(part, phys = true) {
    if (phys) this.bodies[0].colliders.push(this.#collider(part));
    if (part.visible !== false) this.visuals.push(this.#visual(part, null));
    return part;
  }

  /** 움직이는 부품(강체). parts 는 강체의 로컬 좌표로 쓴다 */
  body(id, { type = 'dynamic', pos = [0, 0, 0], rot = Q.id, parts, ...rest }) {
    const body = { id, type, pos: rnd(pos), rot: r7(rot), colliders: [], ...rest };
    for (const part of parts) {
      if (part.phys !== false) body.colliders.push(this.#collider(part));
      if (part.visible !== false) this.visuals.push(this.#visual(part, id));
    }
    body.sound ??= MATERIAL[parts[0].mat]?.sound;
    this.bodies.push(body);
    return body;
  }

  ball(id, { pos, r: radius, mat = 'steel', density, look, ...rest }) {
    return this.body(id, {
      pos,
      ball: { r: radius, crr: mat === 'steel' ? 0.0015 : 0.003 },
      ccd: true,
      sound: MATERIAL[mat].sound,
      parts: [{ kind: 'ball', r: radius, mat, density, look: look ?? mat, mu: rest.mu, e: rest.e }],
      ...rest,
    });
  }

  #collider(part) {
    const material = MATERIAL[part.mat] ?? MATERIAL.wood;
    const col = {
      density: part.density ?? material.density,
      mu: part.mu ?? material.mu,
      e: part.e ?? material.e,
      sound: part.sound ?? material.sound,
    };
    if (part.pos) col.pos = rnd(part.pos);
    if (part.rot) col.rot = r7(part.rot);
    if (part.note !== undefined) col.note = part.note;
    if (part.eMax) col.eMax = true;
    if (part.muMin) col.muMin = true;
    if (part.groups !== undefined) col.groups = part.groups;
    switch (part.kind) {
      case 'box':
        col.shape = 'box';
        col.size = rnd(part.size);
        break;
      case 'ball':
        col.shape = 'ball';
        col.r = part.r;
        break;
      case 'cyl':
        col.shape = 'cyl';
        col.r = part.r;
        col.h = part.h;
        break;
      case 'capsule':
        col.shape = 'capsule';
        col.r = part.r;
        col.h = part.h;
        break;
      case 'hull':
        col.shape = 'hull';
        col.pts = rnd(part.pts);
        break;
      case 'prism': {
        // XY 평면의 볼록 다각형을 Z 방향으로 depth 만큼 밀어낸다
        col.shape = 'hull';
        col.pts = [];
        for (let i = 0; i < part.pts.length; i += 2)
          for (const sign of [-1, 1]) col.pts.push(r5(part.pts[i]), r5(part.pts[i + 1]), r5((sign * part.depth) / 2));
        break;
      }
      default:
        throw new Error(`no collider for ${part.kind}`);
    }
    return col;
  }

  #visual(part, body) {
    const visual = { ...part };
    delete visual.phys;
    delete visual.density;
    delete visual.mu;
    delete visual.e;
    delete visual.visible;
    delete visual.eMax;
    delete visual.muMin;
    delete visual.groups;
    if (body) visual.body = body;
    if (visual.pos) visual.pos = rnd(visual.pos);
    if (visual.rot) visual.rot = r7(visual.rot);
    return visual;
  }

  /** 겉모습만 있는 부품 */
  look(part) {
    this.visuals.push(this.#visual(part, part.body ?? null));
    return part;
  }

  wire(id, pts, radius, opt = {}) {
    const { mat = 'brass', visible = true, phys = true, trim = 0, ...rest } = opt; // trim: 겉모습만, 시작 부분을 이 길이(cm)만큼 잘라낸다
    const flat = rnd(pts.flat());
    if (phys) this.wires.push({ id, r: radius, pts: flat, ...rest });
    let from = 0;
    for (let trimmed = 0; trimmed < trim; from++)
      trimmed += Math.hypot(...[0, 1, 2].map((axis) => pts[from + 1][axis] - pts[from][axis]));
    if (visible) this.visuals.push({ kind: 'tube', r: radius, pts: flat.slice(from * 3), mat, id });
  }

  joint(j) {
    this.joints.push(j);
    return j;
  }
  rope(ropeDef) {
    this.ropes.push(ropeDef);
    return ropeDef;
  }
  mark(name, value) {
    this.marks[name] = Array.isArray(value) ? rnd(value) : value;
  }

  finish(extra = {}) {
    const { bodies, joints, wires, revolves, ropes, movers, rules, cradles, fields, visuals, marks } = this;
    return {
      gravity: G0,
      dt: 0.001,
      solverIterations: 5,
      contactHz: 120,
      bodies,
      joints,
      wires,
      revolves,
      ropes,
      movers,
      rules,
      cradles,
      fields,
      visuals,
      marks,
      ...extra,
    };
  }
}

export { V, Q };
