// 실시간으로 놀기 위한 장치. Node(검증)와 Worker(실서비스)에서 같은 것이 돌아간다.
//
// 장치를, 힘이 전달되는 순서로 늘어선 6 개의 구간으로 나눈다.
//   공이 구른다 → (징) → 패의 열 → 쏘아 올리기 → 추가 내려간다 → 요람과 쇠구슬
// 각 구간은 다음 두 상태 중 하나다.
//   따라 그리기(taped) … 아무도 손대지 않는 동안. 앞 구간에서 힘이 전해지면, 기록해 둔 궤적대로 움직인다
//   풀기(free)  … 추가한 공이 닿기 직전, 또는 손가락으로 집은 순간부터. 자세와 속도를 이어받아, 이후에는 실시간으로 계산한다
// 풀리는 것은 건드린 구간뿐이므로, 패의 열 어디에 공을 떨어뜨려도 그 뒤의 장치는 끝까지 작동한다.
// 추가한 공과, 접시의 회로·전구·두루마리는 언제나 실시간으로 계산한다.
import { Sim } from '../physics/sim.js';
import { Q, V } from '../machine/vec.js';
import { ROOM } from '../machine/dress.js';
import { SURFACES } from '../tape/recorder.js';
import { POS_V, ROT_T } from '../tape/tape.js';
import { buildSolids } from './solids.js';
import { KINDS, MAX, HEAD, STRIDE, BALL, AT } from './kinds.js';
export { KINDS, MAX, HEAD, STRIDE, BALL };

const G = { machine: 1, look: 2, user: 4, free: 8, rail: 16, box: 32, ray: 64 },
  mask = (member, filter = 0xffff) => ((member << 16) | filter) >>> 0;
const DT = 0.001,
  SLOW = 0.002; // 시간 스텝(초). 계산이 못 따라가는 기기에서는 두 배로 한다
const FREE = /^(dom\d|grow[0-4]|red$|marble|ballA$|ballB$)/; // 어디에도 고정되어 있지 않은 물체
let READY = 900,
  PULL = 1000,
  SETTLE = 960; // 기록에서 모든 것이 가라앉아 출발을 기다리는 시각, 핀이 내려가기 시작하는 시각, 그 직전(밀리초). schedule 이 장치와 기록에서 읽어 다시 정한다
const CALM = 40; // 아무것도 움직이지 않은 채 점검(10 스텝마다)을 이 횟수만큼 지나면, 강체 계산을 쉰다
const HANG = /^(gong|cradle|bucket)/,
  SOOTHE = 5; // 매달려 흔들리는 물체는, 아무도 건드리지 않고 이 초수가 지나면 축의 마찰을 키워 가라앉힌다
/** 구간이 풀려 있을 때, 연쇄가 어디까지 진행됐는지 재는 표지 공 */
const LEAD = { run: ['ballA'], toss: ['red'], pour: ['marble0', 'bucket'], swing: ['ballB'] };
const ZERO = { x: 0, y: 0, z: 0 },
  RAIL = { sound: 'rail' };

/** 구간 */
const PARTS = [
  ['run', /^(pin|ballA)$/],
  ['gong', /^gong$/],
  ['row', /^dom/],
  ['toss', /^(grow|seesaw|red)/],
  ['pour', /^(latch|marble|bucket|stopper)/],
  ['swing', /^(cradle|ballB)/],
];
/** 힘의 전달. from 의 기록이 시각 at 이 되면, 다음 구간 to 도 같은 시각부터 따라 그리기 시작한다. to 가 이미 풀려 있으면, 닿기 직전 hit 에 from 도 푼다 */
let LINKS = [],
  TOSS = 0,
  SWING = 0; // TOSS·SWING: 실시간 계산한 패가 다음 판을 쳤을 때·멈춤쇠가 다 올라갔을 때, 따라 그리기를 시작하는 시각
const LIFT = 1.1; // 멈춤쇠가 올라간 높이
/** 구간이 이어지는 시각을 손으로 적어 두지 않고, 기록에 남은 사건(처음 닿는 순간)에서 읽는다. 장치를 고쳐 기록을 다시 만들어도 어긋나지 않는다 */
function schedule(world, tape) {
  const first = (idA, idB) => {
    const found = tape.events.find(
      (ev) =>
        ev.type === 'hit' &&
        ((idA.test(ev.a ?? '') && idB.test(ev.b ?? '')) || (idA.test(ev.b ?? '') && idB.test(ev.a ?? ''))),
    );
    if (!found) throw new Error(`기록에 ${idA}·${idB} 가 닿는 순간이 없다`);
    return found.t;
  };
  const release = tape.events.find((ev) => ev.flag === 'release');
  if (!release) throw new Error('기록에 멈춤쇠가 풀리는 순간이 없다');
  const pin = world.movers?.find((mover) => mover.body === 'pin');
  if (!pin) throw new Error('장치에 출발 핀이 없다');
  PULL = Math.round(pin.t0 * 1000);
  READY = PULL - 100;
  SETTLE = PULL - 40;
  const gong = first(/^ballA$/, /^gong$/),
    row = first(/^ballA$/, /^dom0$/),
    toss = first(/^dom/, /^grow0$/),
    pour = first(/^red$/, /^latch$/);
  LINKS = [
    { from: 'run', to: 'gong', at: gong - 8 },
    { from: 'run', to: 'row', at: row - 5 },
    { from: 'row', to: 'toss', at: toss - 6 },
    { from: 'toss', to: 'pour', at: pour - 140, hit: pour - 12 },
    { from: 'pour', to: 'swing', at: release.t - 3 },
  ];
  TOSS = toss + 2;
  SWING = release.t + 1;
  return { READY, PULL, LINKS, TOSS, SWING };
}
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

export class Live {
  /** adaptive: 계산이 밀리면 시간 스텝을 두 배로 한다. 시험에서는 꺼서, 기기 속도와 상관없이 같은 궤적을 검사한다 */
  constructor(RAPIER, world, tape, { dt = DT, adaptive = true } = {}) {
    this.R = RAPIER;
    this.world = world;
    this.tape = tape;
    this.fine = dt;
    this.adaptive = adaptive;
    this.schedule = schedule(world, tape);
    const sim = (this.sim = new Sim(RAPIER, world, { live: true, dt })),
      { look, kiss, rail, tip } = buildSolids(
        world,
        world.bodies.filter((body) => FREE.test(body.id)),
      );
    for (const [list, groups] of [
      [look, mask(G.look, G.user | G.free)],
      [kiss, mask(G.look, G.user)],
      [rail, mask(G.rail, G.box)],
      [tip, mask(G.rail, G.ray)],
    ])
      sim.addFixed(
        list.map((col) => ({
          shape: col.shape,
          size: col.size,
          verts: col.verts,
          tris: col.tris,
          pos: col.pos,
          rot: col.rot,
          sound: col.sound,
          mu: col.mu,
          e: col.e,
          mute: true,
          groups: groups,
        })),
      );
    this.machine = sim.bodies.filter((rec) => rec.def.type !== 'fixed');
    this.n = this.machine.length;
    this.pose = new Float64Array(this.n * STRIDE);
    this.from = null;
    this.blend = 1;
    this.parts = PARTS.map(([id]) => ({ id, bodies: [], events: [], rolls: [] }));
    this.part = Object.fromEntries(this.parts.map((section) => [section.id, section]));
    this.machine.forEach((rec, i) => {
      const free = FREE.test(rec.id);
      this.#groups(rec, mask(G.machine | (free ? G.free : 0) | (free && !rec.ball ? G.box : 0)));
      rec.track = tape.byId.get(rec.id);
      rec.at = i * STRIDE;
      rec.reach = this.#reach(rec.def);
      rec.arm = rec.reach * rec.reach;
      [rec.t0, rec.t1] = busy(rec.track);
      rec.part = this.part[PARTS.find(([, pattern]) => pattern.test(rec.id))[0]];
      rec.part.bodies.push(rec);
    });
    for (const section of this.parts) section.end = Math.min(tape.ms, Math.max(...section.bodies.map((rec) => rec.t1)));
    this.red = sim.byId.get('red');
    this.stopper = sim.byId.get('stopper');
    this.lift = this.stopper.def.pos[1] + LIFT;
    const order = (id) => this.parts.indexOf(sim.byId.get(id)?.part);
    for (const ev of tape.events)
      if (ev.type === 'hit' && ev.t > READY && ev.a !== 'scroll')
        this.parts[Math.max(order(ev.a), order(ev.b), 0)].events.push(ev); // 소리의 원인이 되는 사건을 구간별로 나눈다. 전구와 두루마리 몫은 실시간으로 일어난다
    this.switch = tape.events.filter((ev) => ev.type === 'circuit');
    const lit = tape.events.find((ev) => ev.flag === 'lit');
    if (!lit) throw new Error('불이 켜지는 순간이 없는 기록으로는 만지며 놀기를 만들 수 없다');
    this.litTape = lit.t;
    for (const roll of tape.rolls) sim.byId.get(roll.id).roll = roll;
    this.paths = new Map(
      Object.values(LEAD)
        .flat()
        .map((id) => {
          const track = tape.byId.get(id),
            [begin, end] = busy(track),
            out = [],
            pos = [0, 0, 0];
          for (let time = begin; time <= end; time += 40) {
            tape.position(track, time, pos);
            out.push([time, ...pos]);
          }
          return [id, out];
        }),
    );
    this.rails = this.#centers();
    this.balls = [];
    this.strays = [];
    this.serial = 0;
    this.events = [];
    this.acc = 0;
    this.load = 0;
    this.aim = null;
    this.hand = null;
    this.lead = READY;
    this.leading = false;
    this.still = false;
    this.reset(false);
  }
  #groups(rec, groups) {
    for (let i = 0; i < rec.body.numColliders(); i++) rec.body.collider(i).setCollisionGroups(groups);
  }
  #reach(def) {
    let reach = 0;
    for (const col of def.colliders) {
      const center = col.pos ?? [0, 0, 0],
        extent =
          col.shape === 'box'
            ? V.len(col.size) / 2
            : col.shape === 'ball'
              ? col.r
              : col.shape === 'cyl'
                ? Math.hypot(col.r, col.h / 2)
                : 3;
      reach = Math.max(reach, V.len(center) + extent);
    }
    return reach;
  }
  /** 2 개 한 쌍인 레일에서 공이 올라타는 중심선(가리키기를 끌어당기기 위한 것). 기울기가 급한 곳은 달리지 않는 공이 올라타지 못하고 떨어지므로 뺀다 */
  #centers() {
    const out = [],
      wires = this.world.wires;
    for (let pair = 0; pair + 1 < wires.length; pair += 2) {
      const left = wires[pair].pts,
        right = wires[pair + 1].pts,
        count = Math.min(left.length, right.length) / 3;
      for (let i = 3; i < count - 3; i += 3) {
        const leftPt = [0, 1, 2].map((axis) => left[i * 3 + axis]),
          rightPt = [0, 1, 2].map((axis) => right[i * 3 + axis]),
          tangent = V.norm([0, 1, 2].map((axis) => left[i * 3 + 3 + axis] - left[i * 3 - 3 + axis])),
          side = V.sub(rightPt, leftPt),
          gauge = V.len(side);
        let up = V.norm(V.cross(side, tangent));
        if (up[1] < 0) up = V.mul(up, -1);
        if (up[1] > 0.92) out.push({ p: V.lerp(leftPt, rightPt, 0.5), up, g: gauge });
      }
    }
    return out;
  }

  // ------------------------------------------------------------ 처음 상태
  /** 장치를 다시 세우고, 추가한 공을 치운다. smooth 면 지금 자세에서 원래 자세로 미끄러지듯 보여 준다 */
  reset(smooth = true) {
    if (smooth) {
      this.from = Float64Array.from(this.pose);
      this.blend = 0;
    }
    this.release();
    this.sim.hand = null;
    for (const ball of [...this.balls]) smooth ? this.#fade(ball) : this.#drop(ball);
    this.enter(READY, false);
  }
  /** 기록의 시각 t(밀리초)의 상태에서 시작한다. going 은 장치가 움직이는 중인지 여부 */
  enter(startMs, going) {
    const sim = this.sim,
      { tape, part } = this,
      time = Math.min(tape.ms, Math.max(READY, startMs)),
      { Fixed, Dynamic } = this.R.RigidBodyType;
    const home = time >= LINKS[3].hit ? part.pour : part.toss;
    if (this.red.part !== home) this.#adopt(home); // 빨간 공은 받침 접시에 떨어지면 다음 구간의 것
    for (const section of this.parts) {
      const link = LINKS.find((candidate) => candidate.to === section.id);
      section.free = false;
      section.started = link ? time >= link.at : time > PULL;
      section.T = time;
      section.run = going && section.started && time < section.end;
      section.ei = section.events.findIndex((ev) => ev.t > time);
      if (section.ei < 0) section.ei = section.events.length;
    }
    this.passed = LINKS.map((link) => time >= (link.hit ?? link.at));
    this.touched = false;
    this.strays.length = 0;
    sim.pairs.clear();
    sim.events.length = 0;
    sim.melt.length = 0;
    sim.pinned = true;
    sim.setTime(time / 1000);
    sim.ruleDone.fill(time > SWING);
    this.sw = -1;
    // 패만은 아직 쓰러지지 않았으면 "잠든 동적 물체"로 둔다(풀 때 121 장을 깨우지 않아도 된다). 나머지는 고정 물체로 놓고, 기록대로 다시 놓아 간다
    for (const rec of this.machine) {
      rec.frozen = false;
      rec.kept = false;
      rec.taped = true;
      rec.began = rec.t0 <= time;
      rec.ended = false;
      const nap = rec.part.id === 'row' && !rec.began;
      if (rec.def.type === 'dynamic') rec.body.setBodyType(nap ? Dynamic : Fixed, false);
      if (nap) rec.taped = false;
      this.#pose(rec, time);
    }
    this.#lull(this.machine.filter((rec) => !rec.taped));
    this.#lampAt(time);
    this.calm = CALM + 1;
    this.stale = false;
    this.busyAt = sim.tau;
    this.soothed = undefined;
    this.lead = time;
    this.leading = false;
  }
  #adopt(section) {
    const red = this.red,
      i = red.part.bodies.indexOf(red);
    red.part.bodies.splice(i, 1);
    section.bodies.push(red);
    red.part = section;
  }
  #lampAt(time) {
    const { lamp, scroll } = this.sim,
      { tape } = this;
    Object.assign(lamp, { T: tape.scalar('lampT', time), lit: time >= this.litTape, on: false, since: 0 });
    this.litAt = lamp.lit ? this.litTape : -1;
    this.sim.tapeOn = false;
    this.#switch(time);
    if (this.sim.tapeOn) {
      lamp.on = true;
      lamp.since = this.switch[this.sw].t / 1000;
    }
    const len = tape.scalar('scroll', time);
    Object.assign(scroll, {
      s: len,
      v: Math.max(0, tape.scalar('scroll', time + 2) - len) / 0.002,
      go: lamp.lit ? this.litTape / 1000 + 0.25 : -1,
      done: len >= scroll.len - 1e-3,
    });
  }
  #switch(time) {
    while (this.sw + 1 < this.switch.length && this.switch[this.sw + 1].t <= time)
      this.sim.tapeOn = this.switch[++this.sw].on;
  }
  /**
   * 세워 둔 패를 한꺼번에 재운다(잠든 물체에는 계산이 들지 않는다).
   * 앞뒤로 1 스텝씩 공회전한다. 앞의 1 스텝으로 접촉을 구하고, 뒤의 1 스텝으로 "잠들었다"는 것을 섬(island) 관리에 알린다.
   * 뒤의 1 스텝을 생략하면, 다음에 깨울 때 책상의 받침이 몇 밀리초 동안 빠져서 가라앉는다.
   */
  #lull(list) {
    const sim = this.sim,
      idle = () => {
        sim.w.step(sim.queue);
        sim.queue.drainContactForceEvents(() => {});
      },
      still = (body) => {
        body.setLinvel(ZERO, false);
        body.setAngvel(ZERO, false);
      };
    for (const rec of list) still(rec.body);
    idle();
    for (const rec of list) {
      still(rec.body);
      rec.body.sleep();
    }
    idle();
  }
  /** 기록 시각 T 의 자세로 놓는다 */
  #pose(rec, time) {
    const pos = [0, 0, 0],
      quat = [0, 0, 0, 1],
      pose = this.pose,
      offset = rec.at;
    this.tape.position(rec.track, time, pos);
    this.tape.rotation(rec.track, time, quat);
    pose[offset] = pos[0];
    pose[offset + 1] = pos[1];
    pose[offset + 2] = pos[2];
    pose[offset + 3] = quat[0];
    pose[offset + 4] = quat[1];
    pose[offset + 5] = quat[2];
    pose[offset + 6] = quat[3];
    rec.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, false);
    rec.body.setRotation({ x: quat[0], y: quat[1], z: quat[2], w: quat[3] }, false);
  }

  // ------------------------------------------------------------ 따라 그리기
  /** 구간 p 를 기록의 시각 t 부터 따라 그리기 시작한다 */
  #go(section, time) {
    if (section.free || section.started) return;
    section.started = section.run = true;
    section.T = time;
    section.ei = section.events.findIndex((ev) => ev.t > time);
    if (section.ei < 0) section.ei = section.events.length;
  }
  #trace(ms) {
    const now = this.sim.tau * 1000;
    for (const section of this.parts) {
      if (section.free || !section.run) continue;
      const time = (section.T = Math.min(this.tape.ms, section.T + (section.even ? 0 : ms)));
      section.even = false;
      this.stale = true;
      for (const rec of section.bodies) {
        if (time < rec.t0 || rec.ended) continue;
        if (!rec.began) {
          rec.began = true;
          if (rec.body.isDynamic()) rec.body.setBodyType(this.R.RigidBodyType.Fixed, false);
          rec.taped = true;
        }
        this.#pose(rec, time);
        if (time >= rec.t1) rec.ended = true;
      }
      for (; section.ei < section.events.length && section.events[section.ei].t <= time; section.ei++)
        this.events.push({ ...section.events[section.ei], t: now / 1000 });
      if (section.id === 'swing') this.#switch(time);
      for (let i = 0; i < LINKS.length; i++) {
        const link = LINKS[i];
        if (link.from !== section.id || this.passed[i]) continue;
        const next = this.part[link.to];
        if (time >= link.at && !next.run) {
          this.#go(next, time);
          next.even = next.run && this.parts.indexOf(next) > this.parts.indexOf(section);
        }
        if (time < (link.hit ?? link.at)) continue; // even: 이번 회차 안에 차례가 돌아오므로, 두 번 진행시키지 않는다
        this.passed[i] = true;
        if (next.free) {
          this.loosen(section);
          break;
        }
        if (link.to === 'pour') this.#adopt(next);
      }
      if (section.run && time >= section.end) {
        section.run = false;
        if (time >= this.tape.ms) this.loosen(section);
      } // 기록이 끝나도 흔들리는 것은 실시간 계산에 넘겨 자연스럽게 멈춘다
    }
    const { pour, swing } = this.part;
    if (pour.free && !swing.free && !swing.started && this.stopper.body.translation().y > this.lift)
      this.#go(swing, SWING); // 멈춤쇠가 실시간 계산으로 올라갔을 때
  }
  /** 따라 그리기를 멈추고, 지금 자세와 속도에서 실시간 계산으로 넘긴다. 구간을 지정하지 않으면 전부 */
  loosen(section) {
    if (!section) {
      for (const each of this.parts) this.loosen(each);
      return;
    }
    if (section.free) return;
    const { sim: sim, tape } = this,
      time = section.T,
      { Dynamic } = this.R.RigidBodyType,
      vel = [0, 0, 0],
      x = [0, 0, 0],
      rotNow = [0, 0, 0, 1],
      rotNext = [0, 0, 0, 1],
      run = section.run;
    section.free = true;
    section.run = false;
    this.touched = true;
    this.calm = 0;
    if (section.id === 'run') {
      sim.pinned = false;
      for (const mover of sim.movers) mover.t0 = section.started ? sim.tau - (time - PULL) / 1000 : Infinity;
    }
    if (section.id === 'swing') sim.tapeOn = null;
    if (section.id === 'pour') sim.ruleDone.fill(time > SWING);
    for (const rec of section.bodies) {
      if (rec.def.type !== 'dynamic') {
        rec.taped = false;
        continue;
      }
      if (!rec.taped) continue;
      rec.taped = false;
      let speed = 0,
        spin = [0, 0, 0];
      if (run && rec.began && !rec.ended) {
        tape.position(rec.track, time, x, vel);
        speed = V.len(vel);
        tape.rotation(rec.track, Math.max(0, time - 2), rotNow);
        tape.rotation(rec.track, time + 2, rotNext);
        const diff = [rotNext[0] - rotNow[0], rotNext[1] - rotNow[1], rotNext[2] - rotNow[2], rotNext[3] - rotNow[3]],
          rate = 2 / 0.004;
        spin = [
          rate * (diff[0] * rotNow[3] - diff[3] * rotNow[0] - (diff[1] * rotNow[2] - diff[2] * rotNow[1])),
          rate * (diff[1] * rotNow[3] - diff[3] * rotNow[1] - (diff[2] * rotNow[0] - diff[0] * rotNow[2])),
          rate * (diff[2] * rotNow[3] - diff[3] * rotNow[2] - (diff[0] * rotNow[1] - diff[1] * rotNow[0])),
        ];
      }
      const moving = speed > 0.4 || V.len(spin) > 0.08;
      if (!moving && rec.def.freeze && this.#fallen(rec)) {
        sim.fix(rec);
        continue;
      } // 쓰러져 멈춘 패는 고정해 둔다
      // 재우기는 묶음 전체를 대상으로 해야만 제대로 동작한다(일부만 재우면 책상과의 접촉을 놓치고 떨어진다). 그래서 깨운 채 넘겨 자연스럽게 잠들게 한다
      const body = rec.body;
      body.setBodyType(Dynamic, true);
      body.wakeUp();
      body.setLinvel(moving ? { x: vel[0], y: vel[1], z: vel[2] } : ZERO, true);
      body.setAngvel(moving ? { x: spin[0], y: spin[1], z: spin[2] } : ZERO, true);
    }
  }
  #fallen(rec) {
    const quat = rec.body.rotation();
    return 1 - 2 * (quat.x * quat.x + quat.z * quat.z) < 0.9;
  }
  /** 출발 핀을 내린다 */
  start() {
    const run = this.part.run;
    if (run.started) return false;
    if (!run.free) {
      this.#go(run, run.T);
      return true;
    }
    run.started = true;
    for (const mover of this.sim.movers) mover.t0 = this.sim.tau + (PULL - READY) / 1000;
    this.calm = 0;
    return true;
  }

  // ------------------------------------------------------------ 가리키기·떨어뜨리기·집기
  /** 광선이 처음 맞는 곳. 레일은 가늘어서 가리키기 어려우므로, px(거리 1cm 당 1 픽셀 크기)를 기준으로 가까운 곳에 끌어당긴다 */
  pick(origin, dir, px = 0, skip = null) {
    const sim = this.sim,
      physWorld = sim.w;
    if (this.stale && this.calm > CALM) {
      physWorld.step(sim.queue);
      sim.queue.drainContactForceEvents(() => {});
      this.stale = false;
    } // 따라 그리며 옮긴 분량을 충돌 탐색 트리에 반영한다
    const hit = physWorld.castRayAndGetNormal(
        new this.R.Ray({ x: origin[0], y: origin[1], z: origin[2] }, { x: dir[0], y: dir[1], z: dir[2] }),
        900,
        true,
        undefined,
        mask(0xffff),
        undefined,
        skip?.body,
      ),
      toi = hit ? hit.timeOfImpact : Infinity;
    let best = null;
    if (px) {
      let near = 15;
      for (const railPt of this.rails) {
        const toPt = V.sub(railPt.p, origin),
          along = V.dot(toPt, dir);
        if (along < 1 || along > toi + 1.6) continue;
        const offAxis = V.sub(toPt, V.mul(dir, along)),
          miss = V.len(offAxis) / (px * along);
        if (miss < near) {
          near = miss;
          best = railPt;
        }
      }
    }
    if (!hit)
      return best && { p: best.p, n: best.up, rail: best, rec: null, c: RAIL, t: V.dot(V.sub(best.p, origin), dir) };
    const info = sim.colliderInfo.get(hit.collider.handle),
      rec = info?.rec ?? null,
      point = V.mad(origin, dir, toi);
    if (best && !(rec && rec.def.type === 'dynamic' && !rec.ball))
      return { p: best.p, n: best.up, rail: best, rec: null, c: RAIL, t: toi };
    return {
      p: point,
      n: [hit.normal.x, hit.normal.y, hit.normal.z],
      rail: null,
      rec: rec && rec.def.type === 'dynamic' ? rec : null,
      c: info?.c ?? null,
      t: toi,
    };
  }
  /** 반지름 r 의 공을 가리킨 곳 바로 위 h 높이에 놓는다면, 중심은 어디인가 */
  #above(picked, radius, height, skip) {
    let center;
    if (picked.rail)
      center = V.mad(
        picked.p,
        picked.n,
        Math.sqrt(Math.max(0.01, (radius + 0.1) ** 2 - (picked.rail.g / 2) ** 2)) + 0.02,
      );
    else if (picked.rec && !picked.rec.ball) {
      const base = picked.rec.body.translation(),
        top = picked.p[1] + this.#clear(picked, radius),
        ahead = this.#ahead(picked.rec),
        shift = Math.min(1.1, 0.39 + radius * 0.62);
      center = ahead
        ? [base.x - ahead[0] * shift, top, base.z - ahead[1] * shift]
        : [picked.p[0] * 0.8 + base.x * 0.2, top, picked.p[2] * 0.8 + base.z * 0.2];
    } // 패를 가리키면 그 패 위에서. 서 있는 패라면 열이 진행하는 방향으로 쓰러지도록 뒤쪽 모서리를 겨눈다(한가운데 떨어지면 어느 쪽으로 쓰러질지 알 수 없다)
    else center = V.mad(picked.p, picked.n, radius + 0.04);
    if (picked.rail) height = Math.min(height, 2.4);
    else if (picked.c?.sound === 'copper') height = Math.min(height, 4.5); // 철사 위와 접시 안에는 튀어 나가지 않도록 낮은 곳에서 살며시
    const ball = new this.R.Ball(radius * 0.96),
      id = { x: 0, y: 0, z: 0, w: 1 },
      physWorld = this.sim.w;
    for (
      let i = 0;
      i < 12 &&
      physWorld.intersectionWithShape(
        { x: center[0], y: center[1], z: center[2] },
        id,
        ball,
        undefined,
        mask(0xffff),
        undefined,
        skip?.body,
      );
      i++
    )
      center[1] += radius * 0.7; // 옆 패 등과 겹치면 벗어나는 높이까지 올린다
    const up = physWorld.castShape(
        { x: center[0], y: center[1] + 0.05, z: center[2] },
        id,
        { x: 0, y: 1, z: 0 },
        ball,
        0,
        height + 1,
        true,
        undefined,
        mask(0xffff),
        undefined,
        skip?.body,
      ),
      rise = up ? Math.min(height, Math.max(0, up.time_of_impact ?? up.timeOfImpact ?? 0) - 0.05) : height;
    return { c: center, top: [center[0], center[1] + Math.max(0, rise), center[2]] };
  }
  /** 아직 서 있는 패에서 본, 열의 다음 패 방향 */
  #ahead(rec) {
    const match = /^dom(\d+)$/.exec(rec.id);
    if (!match || rec.frozen || this.#fallen(rec)) return null;
    const i = +match[1],
      here = rec.def.pos,
      nextRec = this.sim.byId.get(`dom${i + 1}`) ?? this.sim.byId.get('grow0'),
      there = nextRec.def.pos,
      dist = Math.hypot(there[0] - here[0], there[2] - here[2]);
    return [(there[0] - here[0]) / dist, (there[2] - here[2]) / dist];
  }
  #clear(picked, radius) {
    const collider = picked.rec.body.collider(0),
      hit = collider.castRay(
        new this.R.Ray({ x: picked.p[0], y: picked.p[1] + 60, z: picked.p[2] }, { x: 0, y: -1, z: 0 }),
        60,
        true,
      );
    return (hit >= 0 ? 60 - hit : 0) + radius + 0.05;
  }

  /** 가리킨 곳에 공을 떨어뜨린다 */
  tap(origin, dir, px, kind, height) {
    const picked = this.pick(origin, dir, px);
    if (!picked) return null;
    const { top } = this.#above(picked, KINDS[kind].r, height, null);
    return this.#spawn(kind, top);
  }
  /** 손가락으로 톡 친다. 움직이는 물체면 옆으로 살짝 튕기고, 안 움직이는 물체면 두드린 소리만 난다 */
  poke(origin, dir, px) {
    const picked = this.pick(origin, dir, px);
    if (!picked) return false;
    const sound = picked.c?.sound ?? picked.rec?.def.sound;
    this.events.push({
      t: this.sim.tau,
      at: 0,
      type: 'hit',
      a: picked.rec?.id ?? 'world',
      b: 'finger',
      sa: sound,
      sb: 'finger',
      na: picked.c?.note,
      j: 700,
      x: picked.p[0],
      y: picked.p[1],
      z: picked.p[2],
    });
    if (!picked.rec) return false;
    this.#take(picked.rec);
    const body = picked.rec.body,
      push = V.norm([dir[0], Math.max(-0.15, dir[1] * 0.2), dir[2]]),
      j = body.mass() * (picked.rec.ball ? 60 : 34);
    body.wakeUp();
    body.applyImpulseAtPoint(
      { x: push[0] * j, y: push[1] * j, z: push[2] * j },
      { x: picked.p[0], y: picked.p[1], z: picked.p[2] },
      true,
    );
    return true;
  }
  /** 손가락으로 건드리는 물체를 실시간 계산으로 전환한다 */
  #take(rec) {
    this.calm = 0;
    if (rec.user) return;
    this.loosen(rec.part);
    this.sim.thaw(rec);
    if (!rec.ball && !this.strays.includes(rec)) this.strays.push(rec);
  }
  /** 가리킨 물체가 집어서 옮길 수 있는 것인가 */
  look(origin, dir, px) {
    const rec = this.pick(origin, dir, px)?.rec;
    return rec ? (rec.ball ? 'ball' : 'part') : null;
  }
  /** 떨어질 곳의 표시만 낸다(마우스를 올렸을 때) */
  hover(origin, dir, px) {
    if (this.hand) return;
    const picked = origin && this.pick(origin, dir, px);
    this.aim = picked ? { p: picked.p, n: picked.n } : null;
  }
  /** 가리킨 물체를 집는다 */
  pinch(origin, dir, px, height) {
    const picked = this.still ? null : this.pick(origin, dir, px);
    this.release();
    if (!picked?.rec) return null;
    {
      const rec = picked.rec;
      this.#take(rec);
      const body = rec.body,
        pin = !rec.user && !FREE.test(rec.id),
        pos = body.translation(),
        quat = body.rotation(),
        grip = Q.rot([-quat.x, -quat.y, -quat.z, quat.w], V.sub(picked.p, [pos.x, pos.y, pos.z]));
      this.hand = {
        rec: rec,
        at: grip,
        pin,
        up: !rec.ball && !pin,
        target: pin ? [...picked.p] : [pos.x, pos.y, pos.z],
        depth: V.dot(V.sub(picked.p, origin), dir),
        h: height,
        half: rec.ball ? rec.ball.R : this.#tall(rec),
        own: false,
      };
      body.wakeUp();
      this.sim.hand = this.hand;
      this.move(origin, dir, px);
      return rec.ball ? 'ball' : 'part';
    }
  }
  /** 새 공을 손에 들고, 가리킨 곳 위에서 자세를 잡는다 */
  hold(origin, dir, px, kind, height) {
    const picked = this.pick(origin, dir, px);
    this.release();
    if (!picked) return null;
    const { c: center, top } = this.#above(picked, KINDS[kind].r, height, null),
      rec = this.#spawn(kind, top);
    this.hand = {
      rec,
      at: [0, 0, 0],
      pin: false,
      up: false,
      target: top,
      depth: 0,
      h: height,
      half: KINDS[kind].r,
      own: true,
    };
    this.sim.hand = this.hand;
    this.aim = { p: picked.p, n: picked.n, c: center };
    return 'new';
  }
  /** 손에 든 새 공을 떨어뜨리지 않고 치운다 */
  cancel() {
    const hand = this.hand;
    if (hand?.own) {
      this.hand = this.sim.hand = null;
      this.aim = null;
      this.#fade(hand.rec);
    } else this.release();
  }
  #tall(rec) {
    const col = rec.def.colliders[0];
    return col.shape === 'box' ? col.size[1] / 2 : 1;
  }
  move(origin, dir, px) {
    const hand = this.hand;
    if (!hand) return;
    this.calm = 0;
    if (hand.pin) {
      hand.target = V.mad(origin, dir, hand.depth);
      return;
    }
    const picked = this.pick(origin, dir, hand.rec.ball ? px : 0, hand.rec);
    if (!picked) return;
    if (hand.own) {
      const { c: center, top } = this.#above(picked, hand.half, hand.h, hand.rec);
      hand.target = top;
      this.aim = { p: picked.p, n: picked.n, c: center };
      if (this.still) hand.rec.body.setTranslation({ x: top[0], y: top[1], z: top[2] }, false);
      return;
    } // 시간을 멈춘 동안은 계산을 거치지 않고 놓는다
    if (hand.rec.ball) {
      const { c: center, top } = this.#above(picked, hand.half, 2.6, hand.rec);
      hand.target = top;
      this.aim = { p: picked.p, n: picked.n, c: center };
      return;
    }
    const flat = picked.n[1] > 0.5,
      x = picked.p[0] + (flat ? 0 : picked.n[0] * 1.6),
      z = picked.p[2] + (flat ? 0 : picked.n[2] * 1.6);
    let y = picked.p[1]; // 패를 놓을 곳. 옆면을 가리키고 있으면 그 앞의 발치
    if (!flat) {
      const ground = this.sim.w.castRay(
        new this.R.Ray({ x, y: y + 0.5, z }, { x: 0, y: -1, z: 0 }),
        90,
        true,
        undefined,
        mask(0xffff),
        undefined,
        hand.rec.body,
      );
      y = ground ? y + 0.5 - (ground.timeOfImpact ?? ground.toi) : y - hand.half;
    }
    hand.floor = y + hand.half + 0.03;
    hand.goal = [x, hand.floor + 5.4, z];
    this.aim = { p: [x, y, z], n: [0, 1, 0], c: hand.goal };
  }
  /** 패는 옆 패에 걸리지 않는 높이까지 곧장 위로 뽑은 뒤 옆으로 옮긴다 */
  #carry() {
    const hand = this.sim.hand;
    if (!hand?.goal || hand.put !== undefined) return;
    const pos = hand.rec.body.translation(),
      goal = hand.goal,
      far = Math.hypot(goal[0] - pos.x, goal[2] - pos.z),
      top = Math.max(goal[1], hand.crest ?? 0);
    hand.crest = far > 0.6 ? Math.max(hand.crest ?? 0, goal[1], pos.y) : 0;
    hand.target = far < 0.6 ? goal : pos.y < top - 1.1 ? [pos.x, top, pos.z] : [goal[0], top, goal[2]]; // 다 올리기 전에는 옆으로 움직이지 않고, 도착하기 전에는 내리지 않는다
  }
  release() {
    const hand = this.hand;
    this.hand = null;
    this.aim = null;
    if (!hand || !hand.rec.body.isValid()) {
      this.sim.hand = null;
      return;
    }
    this.calm = 0;
    if (hand.up && hand.floor !== undefined) {
      const vel = hand.rec.body.linvel();
      if (len3(vel.x, 0, vel.z) < 45) {
        const goal = hand.goal ?? hand.target;
        hand.target = [goal[0], hand.floor, goal[2]];
        hand.put = 0.55;
        return;
      }
    } // 패는 살며시 놓는다
    this.sim.hand = null;
  }

  #spawn(kind, pos) {
    const spec = KINDS[kind],
      id = `user${++this.serial}`;
    if (this.balls.length >= MAX) this.#drop(this.#oldest());
    const col = {
      shape: 'ball',
      r: spec.r,
      density: spec.mass ? 0 : spec.density,
      mu: spec.mu,
      e: spec.e,
      eMax: spec.eMax,
      sound: spec.sound,
      groups: mask(G.user),
    };
    const spinA = this.serial * 2.399963,
      spinB = this.serial * 1.17,
      rot = Q.mul(Q.axis([0, 1, 0], spinA), Q.axis([1, 0, 0], spinB)); // 나뭇결이나 무늬의 방향이 하나씩 다르도록
    const rec = this.sim.add({
      id,
      type: 'dynamic',
      pos: pos,
      rot,
      ball: { r: spec.r, crr: spec.crr, e: spec.thin, k: spec.k, mass: spec.mass },
      ccd: true,
      sound: spec.sound,
      eddy: spec.eddy,
      conduct: spec.conduct,
      colliders: [col],
    });
    const used = new Set(this.balls.map((ball) => ball.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    Object.assign(rec, {
      user: true,
      kind,
      slot,
      born: this.serial,
      size: 0,
      fade: 0,
      ground: -999,
      gx: 1e9,
      gy: 0,
      gz: 0,
      reach: spec.r,
      arm: spec.r * spec.r,
    });
    this.balls.push(rec);
    this.calm = 0;
    if (this.balls.filter((ball) => !ball.fade).length > MAX - 2) this.#fade(this.#oldest());
    return rec;
  }
  /** 치우는 순서: 바닥에 떨어진 것, 그다음 오래된 것 */
  #oldest() {
    const alive = this.balls.filter((ball) => this.hand?.rec !== ball && !ball.fade),
      low = alive.filter((ball) => ball.body.translation().y < -20);
    return (low.length ? low : alive).reduce((oldest, ball) => (oldest.born < ball.born ? oldest : ball));
  }
  /** 그 자리에서 멈추고, 스르르 작아지게 해 없앤다 */
  #fade(ball) {
    ball.fade = 1;
    ball.body.setEnabled(false);
    if (this.hand?.rec === ball) {
      this.hand = null;
      this.aim = null;
    }
    if (this.sim.hand?.rec === ball) this.sim.hand = null;
  }
  #drop(rec) {
    const i = this.balls.indexOf(rec);
    if (i >= 0) this.balls.splice(i, 1);
    if (this.hand?.rec === rec) {
      this.hand = null;
      this.aim = null;
    }
    this.sim.remove(rec);
  }

  // ------------------------------------------------------------ 시간 진행
  /** ms 밀리초 진행한다. 계산이 budget 밀리초를 넘겨 길어지면 거기서 끊는다(그만큼 천천히 움직이는 것처럼 보인다) */
  advance(ms, budget = 26, real = ms) {
    const sim = this.sim,
      started = performance.now(),
      zero = sim.tau;
    this.#animate(real / 1000);
    this.still = !(ms > 0);
    this.acc = Math.min(this.acc + ms, 70);
    let ticks = 0,
      went = 0,
      hard = 0;
    for (;;) {
      const busyNow = this.calm <= CALM,
        stepMs = busyNow
          ? sim.dt * 1000
          : Math.min(this.balls.length || this.strays.length ? 4 : 16, Math.floor(this.acc + 1e-6));
      if (stepMs <= 0 || this.acc < stepMs - 1e-9) break; // 서로 닿는 것이 없으면 큰 보폭으로 진행한다
      this.#tick(stepMs, busyNow);
      this.acc -= stepMs;
      went += stepMs;
      if (busyNow) hard += stepMs;
      if ((++ticks & 3) === 0 && performance.now() - started > budget) {
        this.acc = 0;
        break;
      }
    }
    if (hard > 4 && this.adaptive) {
      this.load += ((performance.now() - started) / went - this.load) * 0.08;
      if (this.load > 0.62 && sim.dt < SLOW) sim.setDt(SLOW);
      else if (this.load < 0.2 && sim.dt > this.fine) sim.setDt(this.fine);
    }
    for (const ev of sim.events.splice(0)) this.events.push(ev);
    for (const ev of this.events) if (ev.at === undefined) ev.at = Math.max(0, Math.round((ev.t - zero) * 1000));
    return went; // at: 이번 회차 시작부터 몇 밀리초째인지
  }
  /** 다시 세울 때의 미끄러져 들어오기와, 공의 나타남·사라짐. 슬로에서도 같은 속도로 보여 준다 */
  #animate(dt) {
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / 0.75);
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      if (ball.fade) {
        ball.size -= dt / 0.22;
        if (ball.size <= 0) this.#drop(ball);
      } else if (ball.size < 1) ball.size = Math.min(1, ball.size + dt / 0.09);
    }
  }
  #tick(ms, busyNow) {
    const sim = this.sim,
      dt = ms / 1000;
    this.#trace(ms);
    this.#meets(dt);
    const lit = sim.lamp.lit;
    if (!busyNow) sim.idle(ms);
    else {
      this.#carry();
      if (sim.hand?.put !== undefined && (sim.hand.put -= dt) <= 0) sim.hand = null;
      sim.step();
      this.stale = false;
      for (const item of sim.melt.splice(0)) this.#melt(item);
      if (sim.stepCount % 10 === 0) this.calm = this.#quiet() ? this.calm + 1 : 0;
      if (sim.stepCount % 200 === 0) this.#soothe();
    }
    if (!lit && sim.lamp.lit) this.litAt = sim.tau * 1000;
  }
  /** 고정해 둔 물체·따라 그리는 물체 r 에 실시간으로 움직이는 물체 by 가 부딪혔거나, 받침이던 by 가 움직였다 */
  #melt({ r: rec, by }) {
    if (rec.taped) {
      const { toss, row, pour, swing } = this.part,
        inner = !by.user && !this.strays.includes(by); // 장치끼리의 정해진 접촉인가
      if (inner && rec.part === toss && by.part === row) {
        if (rec.id === 'grow0') this.#go(toss, TOSS);
        return;
      } // 쓰러져 온 패가 다음 판을 쳤다: 여기부터는 기록대로
      if (inner && rec.part === swing && by.part === pour) return;
      this.loosen(rec.part);
    }
    this.calm = 0;
    this.sim.thaw(rec);
  }
  /** 끝없이 흔들리면 화면을 완성할 수 없으므로, 일단락되면 멈춰 준다 */
  #soothe() {
    const sim = this.sim;
    for (const ball of this.balls) if (!ball.fade && astray(ball.body)) this.#fade(ball);
    for (const rec of this.strays) if (!rec.frozen && astray(rec.body)) sim.fix(rec);
    if (sim.hand || this.running || sim.energyPeak > 900) this.busyAt = sim.tau;
    const soothing = sim.tau - this.busyAt > SOOTHE;
    if (soothing === this.soothed) return;
    this.soothed = soothing;
    for (const rec of this.machine)
      if (HANG.test(rec.id)) {
        rec.body.setAngularDamping(soothing ? 1.4 : (rec.def.angDamp ?? 0));
        rec.body.setLinearDamping(soothing ? 1.4 : (rec.def.linDamp ?? 0));
      }
  }
  /** 강체가 하나도 움직이지 않는가 */
  #quiet() {
    const sim = this.sim;
    if (sim.hand || sim.energyPeak > (this.soothed ? 2.5 : 0.12) || this.balls.some((ball) => ball.size < 1))
      return false;
    if (!sim.pinned)
      for (const mover of sim.movers)
        if (sim.tau > mover.t0 - 0.2 && sim.tau < mover.t0 + mover.dur + 0.1) return false;
    return true;
  }
  /** 실시간으로 움직이는 물체가 따라 그리는 구간에 닿는가(닿기 한 스텝 전에 알아채고 그 구간을 푼다) */
  #meets(dt) {
    for (const thing of this.balls) if (!thing.fade) this.#meet(thing, dt);
    if (!this.touched) return;
    for (const thing of this.sim.balls) if (!thing.user && !thing.taped) this.#meet(thing, dt);
    for (const thing of this.strays) this.#meet(thing, dt, true);
  }
  #meet(thing, dt, box = false) {
    const body = thing.body,
      sleep = box || body.isSleeping(),
      pos = body.translation(),
      vel = body.linvel(),
      radius = thing.ball?.R ?? thing.reach,
      x = pos.x + vel.x * dt,
      y = pos.y + vel.y * dt,
      z = pos.z + vel.z * dt,
      pose = this.pose,
      pad = 0.03; // 1 스텝 뒤의 공과 1 스텝 뒤의 장치로 비교한다
    for (const part of this.parts) {
      if (part.free || part === thing.part || (sleep && !part.run)) continue;
      for (const rec of part.bodies) {
        if (sleep && (!rec.began || rec.ended)) continue;
        const offset = rec.at,
          dx = x - pose[offset],
          dy = y - pose[offset + 1],
          dz = z - pose[offset + 2],
          far = radius + rec.reach + pad;
        if (dx * dx + dy * dy + dz * dz > far * far) continue;
        const local = Q.rot([-pose[offset + 3], -pose[offset + 4], -pose[offset + 5], pose[offset + 6]], [dx, dy, dz]);
        if (rec.def.colliders.some((col) => gap(col, local) < radius + pad)) {
          this.loosen(part);
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------ 렌더링 쪽으로 넘기기
  size() {
    return HEAD + this.n * STRIDE + MAX * BALL;
  }
  get running() {
    return this.parts.some((section) => section.run);
  }
  /** 화면이 바뀌지 않는 상태인가(렌더링 쪽은 이 사이에 여러 장을 누적해 화면을 완성한다) */
  get resting() {
    const { lamp: lamp, scroll: scroll } = this.sim;
    if (
      this.running ||
      this.calm <= CALM ||
      this.blend < 1 ||
      this.hand ||
      this.sim.hand ||
      this.balls.some((ball) => ball.size < 1 || ball.fade)
    )
      return false;
    return (lamp.on ? lamp.T > 2660 : lamp.T < 620) && (scroll.go < 0 || scroll.done);
  }
  /** 공이 구르는 속도를 면 종류별로 모은다(구르는 소리의 원재료) */
  #rolls(head) {
    const level = { rail: 0, wood: 0, funnel: 0, hollow: 0 },
      add = (surf, speed, rec) => {
        const surface =
            surf === 'rail' || surf === 'copper' || surf === 'metal'
              ? 'rail'
              : surf === 'funnel' || surf === 'ceramic'
                ? 'funnel'
                : 'wood',
          channel = rec.user && rec.kind === 4 && surface === 'wood' ? 'hollow' : surface;
        level[channel] = Math.hypot(level[channel], speed * (rec.user ? [1, 0.75, 0.6, 0.35, 0.5][rec.kind] : 1));
      };
    for (const rec of this.sim.balls) {
      if (rec.taped) {
        if (!rec.part.run || rec.ended || !rec.began) continue;
        const roll = rec.roll,
          i = Math.min(roll.n - 1, Math.floor(rec.part.T / roll.every));
        if (roll.level[i] > 1) add(SURFACES[roll.surf[i]], roll.level[i] * 1.2, rec);
        continue;
      }
      const ball = rec.ball,
        body = rec.body;
      if (this.calm > CALM || !body.isDynamic() || body.isSleeping()) continue;
      const rail = (ball.railForce ?? 0) > 0;
      if (!rail && !(ball.force > 0)) continue;
      const vel = body.linvel(),
        speed = len3(vel.x, vel.y, vel.z);
      if (speed > 1.5) add(rail ? ball.railSurf?.sound : ball.other?.c.sound, speed, rec);
    }
    head[AT.rail] = level.rail;
    head[AT.wood] = level.wood;
    head[AT.funnel] = level.funnel;
    head[AT.hollow] = level.hollow;
  }
  /** 연쇄가 지금 어디까지 진행됐는가. 기록 시각으로 바꿔 답한다(카메라가 따라가는 데 쓴다). 진행된 것이 없으면 이전 답 그대로 */
  #progress() {
    let front = -1;
    const near = (id) => {
      const rec = this.sim.byId.get(id),
        vel = rec.body.linvel();
      if (!rec.body.isDynamic() || rec.body.isSleeping() || len3(vel.x, vel.y, vel.z) < 2) return;
      const pos = rec.body.translation();
      let best = 400,
        bestAt = -1;
      for (const [time, x, y, z] of this.paths.get(id)) {
        const dist2 = (x - pos.x) ** 2 + (y - pos.y) ** 2 + (z - pos.z) ** 2;
        if (dist2 < best) {
          best = dist2;
          bestAt = time;
        }
      }
      front = Math.max(front, bestAt);
    };
    for (const section of this.parts) {
      if (section.id === 'gong') continue;
      if (!section.free) {
        if (section.run) front = Math.max(front, section.T);
        continue;
      }
      for (const rec of section.bodies)
        if (
          /^(dom|grow)/.test(rec.id) &&
          !rec.frozen &&
          rec.t0 > front &&
          rec.body.isDynamic() &&
          !rec.body.isSleeping() &&
          !this.strays.includes(rec)
        ) {
          const angVel = rec.body.angvel();
          if (len3(angVel.x, angVel.y, angVel.z) > 1.5) front = rec.t0 + 60;
        }
      if (this.calm <= CALM) for (const id of LEAD[section.id] ?? []) near(id);
    }
    this.leading = front >= 0;
    if (front >= 0) this.lead = front;
  }
  /** 공 바로 아래 받침의 높이. 접지 그림자와, 받침 너머로 반사되지 않게 하는 기준으로 쓴다 */
  #ground(ball, pos) {
    if (Math.abs(pos.x - ball.gx) + Math.abs(pos.y - ball.gy) + Math.abs(pos.z - ball.gz) < 0.02) return ball.ground;
    ball.gx = pos.x;
    ball.gy = pos.y;
    ball.gz = pos.z;
    const below = this.sim.w.castRay(
      new this.R.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 }),
      60,
      true,
      undefined,
      mask(0xffff, 0xffff ^ G.user),
      undefined,
      ball.body,
    );
    return (ball.ground = below ? pos.y - below.timeOfImpact : -999);
  }
  write(out) {
    const sim = this.sim,
      head = out,
      pose = this.pose,
      fromPose = this.from,
      blend = this.blend,
      ease = blend * blend * (3 - 2 * blend),
      extra = this.calm > CALM ? 0 : Math.min(this.acc, 3) / 1000,
      lamp = sim.lamp; // 스텝의 자투리 시간만큼 앞을 내다봐, 움직임의 끊김을 없앤다
    head[AT.tau] = sim.tau * 1000;
    head[AT.touched] = this.touched ? 1 : 0;
    head[AT.moving] = this.running || this.calm <= CALM ? 1 : 0;
    head[AT.lampT] = lamp.T;
    head[AT.scroll] = sim.scroll.s;
    head[AT.scrollV] = sim.scroll.v;
    head[AT.lit] = lamp.lit && lamp.on ? 1 : 0;
    head[AT.litFor] = this.litAt < 0 ? -1 : sim.tau * 1000 - this.litAt;
    head[AT.resting] = this.resting ? 1 : 0;
    head[AT.load] = this.load;
    head[AT.count] = this.balls.length;
    head[AT.started] = this.part.run.started ? 1 : 0;
    this.#rolls(head);
    head[AT.aim] = this.aim ? 1 : 0;
    if (this.aim) {
      head.set(this.aim.p, AT.aimP);
      head.set(this.aim.n, AT.aimN);
    }
    head[AT.hand] = this.hand ? (this.hand.own ? 2 : 1) : 0;
    head[AT.handP] = head[AT.handP + 1] = head[AT.handP + 2] = head[AT.handR] = 0;
    if (this.hand) {
      const pos = this.hand.rec.body.translation();
      head[AT.handP] = pos.x;
      head[AT.handP + 1] = pos.y;
      head[AT.handP + 2] = pos.z;
      head[AT.handR] = this.hand.rec.ball?.R ?? 0;
    }
    this.#progress();
    head[AT.lead] = this.lead;
    head[AT.leading] = this.leading ? 1 : 0;
    head[AT.dt] = sim.dt;
    head[AT.frozen] =
      this.still && !this.hand && this.blend >= 1 && !this.balls.some((ball) => ball.size < 1 || ball.fade) ? 1 : 0;
    for (const rec of this.machine) {
      const offset = rec.at,
        slot = HEAD + offset;
      if (!rec.taped && !(rec.kept && (rec.frozen || rec.body.isSleeping()))) {
        const body = rec.body,
          pos = body.translation(),
          quat = body.rotation(),
          awake = !rec.frozen && !body.isSleeping();
        rec.kept = !awake;
        pose[offset] = pos.x;
        pose[offset + 1] = pos.y;
        pose[offset + 2] = pos.z;
        pose[offset + 3] = quat.x;
        pose[offset + 4] = quat.y;
        pose[offset + 5] = quat.z;
        pose[offset + 6] = quat.w;
        if (extra && awake && body.isDynamic()) {
          const vel = body.linvel();
          pose[offset] += vel.x * extra;
          pose[offset + 1] += vel.y * extra;
          pose[offset + 2] += vel.z * extra;
        }
      }
      if (fromPose && blend < 1) {
        let dot = 0;
        for (let axis = 3; axis < 7; axis++) dot += fromPose[offset + axis] * pose[offset + axis];
        const sign = dot < 0 ? -1 : 1;
        let norm = 0;
        for (let axis = 0; axis < 7; axis++) {
          out[slot + axis] = fromPose[offset + axis] * (axis > 2 ? sign : 1) * (1 - ease) + pose[offset + axis] * ease;
          if (axis > 2) norm += out[slot + axis] ** 2;
        }
        norm = Math.sqrt(norm);
        for (let axis = 3; axis < 7; axis++) out[slot + axis] /= norm;
        out[slot + 1] +=
          2.2 *
          Math.sin(Math.PI * ease) *
          Math.min(
            1,
            len3(
              fromPose[offset] - pose[offset],
              fromPose[offset + 1] - pose[offset + 1],
              fromPose[offset + 2] - pose[offset + 2],
            ),
          );
      } else for (let axis = 0; axis < 7; axis++) out[slot + axis] = pose[offset + axis];
    }
    const z = HEAD + this.n * STRIDE;
    for (let i = 0; i < MAX; i++) out[z + i * BALL + 8] = -1; // 종류가 -1 인 칸은 비어 있음
    for (const ball of this.balls) {
      const slot = z + ball.slot * BALL,
        pos = ball.body.translation(),
        quat = ball.body.rotation(),
        vel = ball.body.linvel(),
        x = ball.fade || ball.body.isSleeping() ? 0 : extra;
      out[slot] = pos.x + vel.x * x;
      out[slot + 1] = pos.y + vel.y * x;
      out[slot + 2] = pos.z + vel.z * x;
      out[slot + 3] = quat.x;
      out[slot + 4] = quat.y;
      out[slot + 5] = quat.z;
      out[slot + 6] = quat.w;
      out[slot + 7] = ball.ball.R * Math.max(0.02, ball.size);
      out[slot + 8] = ball.kind;
      out[slot + 9] = this.#ground(ball, pos);
      out[slot + 10] = ball.born;
    }
    return out;
  }
  take() {
    const events = this.events;
    this.events = [];
    return events;
  }
}

/** 기록에서 움직이기 시작하는 시각과 다 움직인 시각. 놓여 있기만 한 물체에도 있는, 눈에 안 보일 정도의 흔들림은 세지 않는다 */
function busy(track) {
  let first = Infinity,
    last = 0;
  const scan = (times, count, values, unit, slopeIn, slopeOut, slope, dim, lim) => {
    for (let i = 0; i + 1 < count; i++) {
      const span = times[i + 1] - times[i];
      if (times[i + 1] <= SETTLE) continue;
      let change = 0;
      for (let axis = 0; axis < dim; axis++)
        change = Math.max(
          change,
          Math.abs(values[(i + 1) * dim + axis] - values[i * dim + axis]) * unit +
            (Math.abs(slopeIn[i * dim + axis]) + Math.abs(slopeOut[i * dim + axis])) * slope(span) * 0.15,
        );
      if (change > lim * (span > 400 ? 3 : 1)) {
        first = Math.min(first, times[i]);
        last = Math.max(last, times[i + 1]);
      }
    }
  };
  scan(track.pt, track.np, track.pv, 1, track.pa, track.pb, (span) => POS_V * span, 3, 0.007);
  scan(track.rt, track.nr, track.rv, 1 / 32767, track.ra, track.rb, () => ROT_T, 4, 0.0016);
  return first < Infinity ? [Math.max(SETTLE, first), last] : [0, 0];
}
/** 방 밖으로 빠져나갔는가(있어서는 안 되지만, 일어났을 때 끝없이 떨어지지 않도록) */
function astray(body) {
  const pos = body.translation(),
    margin = 12;
  return !(
    pos.x > ROOM.x0 - margin &&
    pos.x < ROOM.x1 + margin &&
    pos.y > ROOM.y0 - margin &&
    pos.y < ROOM.y1 + margin &&
    pos.z > ROOM.z0 - margin &&
    pos.z < ROOM.z1 + margin
  );
}
/** 로컬 좌표의 점에서 부품 표면까지의 거리(안쪽이면 음수) */
function gap(col, local) {
  let point = local;
  if (col.pos) point = [local[0] - col.pos[0], local[1] - col.pos[1], local[2] - col.pos[2]];
  if (col.rot) point = Q.rot([-col.rot[0], -col.rot[1], -col.rot[2], col.rot[3]], point);
  if (col.shape === 'ball') return V.len(point) - col.r;
  if (col.shape === 'cyl') {
    const radial = Math.hypot(point[0], point[2]) - col.r,
      axial = Math.abs(point[1]) - col.h / 2;
    return Math.min(Math.max(radial, axial), 0) + Math.hypot(Math.max(radial, 0), Math.max(axial, 0));
  }
  const size = col.size ?? [2, 2, 2],
    gapX = Math.abs(point[0]) - size[0] / 2,
    gapY = Math.abs(point[1]) - size[1] / 2,
    gapZ = Math.abs(point[2]) - size[2] / 2;
  return Math.min(Math.max(gapX, gapY, gapZ), 0) + Math.hypot(Math.max(gapX, 0), Math.max(gapY, 0), Math.max(gapZ, 0));
}
