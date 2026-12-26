// 시뮬레이션을 돌리면서 궤적 테이프에 필요한 것을 모두 수집한다
export const SURFACES = ['none', 'rail', 'wood', 'funnel', 'copper', 'desk', 'tin', 'other'];
const surfOf = (sound) => {
  const i = SURFACES.indexOf(sound);
  return i > 0 ? i : 7;
};

export class Recorder {
  /** times는 1ms 간격(기준 중력에서의 시간). from 밀리초 이전은 기록하지 않는다 */
  constructor(sim, { seconds = 27 } = {}) {
    this.sim = sim;
    this.n = Math.round(seconds * 1000) + 1;
    this.i = 0;
    this.tracks = sim.bodies
      .filter((rec) => rec.def.type !== 'fixed')
      .map((rec) => ({ r: rec, pos: new Float64Array(this.n * 3), rot: new Float64Array(this.n * 4) }));
    this.events = [];
    this.scal = {
      lampT: new Float64Array(this.n),
      scroll: new Float64Array(this.n),
      rope: new Float64Array(this.n),
      kin: new Float64Array(this.n),
      spin: new Float64Array(this.n),
      pot: new Float64Array(this.n),
    };
    this.every = 10;
    this.rolls = sim.balls.map((rec) => ({ r: rec, level: [], surf: [] }));
    this.pot0 = null;
    this.capture();
  }

  capture() {
    const { sim, i } = this;
    if (i >= this.n) return false;
    for (const track of this.tracks) {
      const pos = track.r.body.translation(),
        quat = track.r.body.rotation(),
        posAt = i * 3,
        rotAt = i * 4;
      track.pos[posAt] = pos.x;
      track.pos[posAt + 1] = pos.y;
      track.pos[posAt + 2] = pos.z;
      let sign = 1;
      if (
        i > 0 &&
        quat.x * track.rot[rotAt - 4] +
          quat.y * track.rot[rotAt - 3] +
          quat.z * track.rot[rotAt - 2] +
          quat.w * track.rot[rotAt - 1] <
          0
      )
        sign = -1;
      track.rot[rotAt] = sign * quat.x;
      track.rot[rotAt + 1] = sign * quat.y;
      track.rot[rotAt + 2] = sign * quat.z;
      track.rot[rotAt + 3] = sign * quat.w;
    }
    const scalars = this.scal;
    scalars.lampT[i] = sim.lamp?.T ?? 293;
    scalars.scroll[i] = sim.scroll?.s ?? 0;
    scalars.rope[i] = sim.ropes[0]?.lenB ?? 0;
    if (i % 10 === 0) {
      const energy = sim.energy();
      this.last = energy;
    }
    scalars.kin[i] = this.last.trans / 1e4;
    scalars.spin[i] = this.last.rot / 1e4;
    scalars.pot[i] = this.last.pot / 1e4; // 에르그 → mJ
    if (i % this.every === 0)
      for (const roll of this.rolls) {
        const { r: rec } = roll,
          ball = rec.ball,
          vel = rec.body.linvel(),
          speed = Math.hypot(vel.x, vel.y, vel.z);
        const rail = (ball.railForce ?? 0) > 0,
          box = ball.force > 0;
        const rolling = !rec.body.isSleeping() && (rail || box) && speed > 1.5;
        roll.level.push(rolling ? Math.min(255, Math.round(speed / 1.2)) : 0);
        roll.surf.push(rolling ? surfOf(rail ? ball.railSurf?.sound : ball.other?.c.sound) : 0);
      }
    for (const ev of sim.events.splice(0)) this.events.push(ev);
    this.i++;
    return true;
  }

  finish(meta) {
    const round3 = (x) => Math.round(x * 1000) / 1000,
      round1 = (x) => Math.round(x * 10) / 10;
    return {
      ms: this.i - 1,
      meta,
      bodies: this.tracks.map((track) => ({
        id: track.r.id,
        pos: track.pos.subarray(0, this.i * 3),
        rot: track.rot.subarray(0, this.i * 4),
        tolR: track.r.ball ? 0.006 : 0.0012,
      })),
      scalars: [
        ['lampT', 4],
        ['scroll', 0.004],
        ['rope', 0.004],
        ['kin', 0.05],
        ['spin', 0.02],
        ['pot', 0.4],
      ].map(([id, tol]) => ({ id, tol, data: this.scal[id].subarray(0, this.i) })),
      rolls: this.rolls.map((roll) => ({ id: roll.r.id, every: this.every, level: roll.level, surf: roll.surf })),
      events: this.events.map((ev) => ({
        ...ev,
        t: Math.round(ev.t * this.sim.k * 1000),
        ...(ev.j !== undefined ? { j: Math.round(ev.j) } : {}),
        x: round1(ev.x),
        y: round1(ev.y),
        z: round1(ev.z),
        ...(ev.v !== undefined ? { v: round3(ev.v) } : {}),
      })),
    };
  }
}
