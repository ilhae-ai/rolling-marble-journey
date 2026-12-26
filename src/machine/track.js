// 철사 레일 설계. 방향(방위각·부각)을 곡률로 적분해 가는 터틀 방식으로 중심선을 그리고,
// 예상 속도에서 "원심력+중력이 딱 바닥을 향하는" 뱅크각을 구해 철사 2가닥을 배치한다.
import { V } from './vec.js';
import { G0 } from '../gravity.js';

const STEP = 0.25;

export class Track {
  /** p: 시작점, yaw: +x 에서 +z 로 재는 방위각, pitch: 앙각(내리막은 음수) */
  constructor({
    p: start,
    yaw = 0,
    pitch = 0,
    R: ballRadius = 0.8,
    r: wireRadius = 0.1,
    gauge = 1.1,
    v0: startSpeed = 0,
    g: gravity = G0,
    resist = 6,
  }) {
    Object.assign(this, { R: ballRadius, r: wireRadius, gauge, g: gravity, resist });
    this.p = [...start];
    this.yaw = yaw;
    this.pitch = pitch;
    this.v0 = startSpeed;
    this.pts = [[...start]];
    this.dirs = [this.#dir()];
    this.marks = {};
    const sinA = gauge / 2 / (ballRadius + wireRadius);
    this.cosA = Math.sqrt(1 - sinA * sinA);
    this.lift = (ballRadius + wireRadius) * this.cosA; // 철사의 중앙면에서 공 중심까지의 높이
    this.k = 1 / (1 + 0.4 / ((this.cosA * (ballRadius + wireRadius)) / (ballRadius + wireRadius)) ** 2); // 병진 운동에 돌아가는 에너지의 비율
  }

  #dir() {
    const cosPitch = Math.cos(this.pitch);
    return [cosPitch * Math.cos(this.yaw), Math.sin(this.pitch), cosPitch * Math.sin(this.yaw)];
  }

  #go(len, yawRate, pitchRate, side = 0) {
    const count = Math.max(1, Math.round(len / STEP)),
      stepLen = len / count;
    const lat = side ? V.norm([-Math.sin(this.yaw), 0, Math.cos(this.yaw)]) : null;
    for (let i = 0; i < count; i++) {
      const arc = (i + 0.5) * stepLen;
      this.yaw += (yawRate(arc) * stepLen) / 2;
      this.pitch += (pitchRate(arc) * stepLen) / 2;
      const dir = this.#dir();
      this.p = V.mad(this.p, dir, stepLen);
      if (side) this.p = V.mad(this.p, lat, (side * stepLen * (1 - Math.cos((2 * Math.PI * arc) / len))) / len);
      this.yaw += (yawRate(arc) * stepLen) / 2;
      this.pitch += (pitchRate(arc) * stepLen) / 2;
      this.pts.push([...this.p]);
      this.dirs.push(this.#dir());
    }
    return this;
  }

  line(len) {
    return this.#go(
      len,
      () => 0,
      () => 0,
    );
  }

  /** 곡률이 부드럽게 올라가며, 합쳐서 angle 만큼 도는 가중치 */
  #bump(angle, radius, ramp) {
    const totalLen = Math.abs(angle) * radius + ramp,
      curvature = Math.sign(angle) / radius;
    const rate = (arc) => {
      let ease = 1;
      if (arc < ramp) ease = arc / ramp;
      else if (arc > totalLen - ramp) ease = (totalLen - arc) / ramp;
      ease = Math.max(0, Math.min(1, ease));
      return curvature * ease * ease * (3 - 2 * ease);
    };
    return [totalLen, rate];
  }

  turn(angle, radius, ramp = 3) {
    const [totalLen, rate] = this.#bump(angle, radius, ramp);
    return this.#go(totalLen, rate, () => 0);
  }
  climb(angle, radius, ramp = 3) {
    const [totalLen, rate] = this.#bump(angle, radius, ramp);
    return this.#go(totalLen, () => 0, rate);
  }
  /** 지정한 앙각이 될 때까지 세로로 구부린다 */
  pitchTo(target, radius, ramp = 3) {
    return this.climb(target - this.pitch, radius, ramp);
  }
  loop(radius, side, ramp = 3) {
    const [totalLen, rate] = this.#bump(2 * Math.PI, radius, ramp);
    this.#go(totalLen, () => 0, rate, side);
    this.pitch -= 2 * Math.PI;
    return this;
  }
  mark(name) {
    this.marks[name] = this.pts.length - 1;
    return this;
  }

  build() {
    const count = this.pts.length,
      pts = this.pts;
    const tangents = [],
      arcs = [0];
    for (let i = 0; i < count; i++) {
      tangents.push(V.norm(V.sub(pts[Math.min(count - 1, i + 1)], pts[Math.max(0, i - 1)])));
      if (i) arcs.push(arcs[i - 1] + V.len(V.sub(pts[i], pts[i - 1])));
    }
    // 예상 속도
    const speedSq = [this.v0 * this.v0];
    for (let i = 1; i < count; i++) {
      const dy = pts[i][1] - pts[i - 1][1];
      speedSq.push(Math.max(1, speedSq[i - 1] - 2 * this.k * (this.g * dy + this.resist * (arcs[i] - arcs[i - 1]))));
    }
    const normals = [];
    for (let i = 0; i < count; i++) {
      const mid = Math.max(1, Math.min(count - 2, i));
      const prevLen = arcs[mid] - arcs[mid - 1],
        nextLen = arcs[mid + 1] - arcs[mid];
      const curv = V.mul(
        V.sub(V.mul(V.sub(pts[mid + 1], pts[mid]), 1 / nextLen), V.mul(V.sub(pts[mid], pts[mid - 1]), 1 / prevLen)),
        2 / (prevLen + nextLen),
      );
      let force = V.add(V.mul(curv, speedSq[i]), [0, this.g, 0]);
      force = V.sub(force, V.mul(tangents[i], V.dot(force, tangents[i])));
      normals.push(V.norm(force));
    }
    // 방향을 살짝 고르게 다듬는다
    for (let pass = 0; pass < 6; pass++) {
      const snapshot = normals.map((normal) => normal);
      for (let i = 1; i < count - 1; i++)
        normals[i] = V.norm(V.add(V.add(snapshot[i - 1], V.mul(snapshot[i], 2)), snapshot[i + 1]));
    }
    for (let i = 0; i < count; i++)
      normals[i] = V.norm(V.sub(normals[i], V.mul(tangents[i], V.dot(normals[i], tangents[i]))));
    const binormals = tangents.map((tangent, i) => V.cross(tangent, normals[i]));
    const halfGauge = this.gauge / 2;
    this.left = pts.map((point, i) => V.mad(point, binormals[i], -halfGauge));
    this.right = pts.map((point, i) => V.mad(point, binormals[i], halfGauge));
    this.center = pts.map((point, i) => V.mad(point, normals[i], this.lift));
    Object.assign(this, { T: tangents, N: normals, B: binormals, S: arcs, v: speedSq.map(Math.sqrt), n: count });
    return this;
  }

  /** 호 길이 s 에서의 정보 */
  at(arc) {
    let i = 0;
    while (i < this.n - 2 && this.S[i + 1] < arc) i++;
    return { i, p: this.pts[i], t: this.T[i], n: this.N[i], b: this.B[i], c: this.center[i], v: this.v[i] };
  }
  get length() {
    return this.S[this.n - 1];
  }
}
