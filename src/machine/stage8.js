// 제8장면: 실로폰 계단. 튀어 오르는 쇠구슬이 선율을 연주한다
import { V, Q, rad } from './vec.js';
import { groove } from './stage4.js';
import { G0 } from '../gravity.js';

/** 선율(오리지널). I - ii - V7 - I 의 분산화음. 마지막 한 음에서 해결된다 */
export const MELODY = ['E6', 'G6', 'C7', 'G6', 'F6', 'A6', 'D7', 'A6', 'G6', 'B6', 'D7', 'F7', 'E7'];
const SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
export const freq = (note) => 440 * 2 ** ((SEMI[note[0]] + (+note[1] - 4) * 12) / 12);

/** 양끝이 자유로운 균일 보의 기본 진동 f = 1.0279 (t/L²) √(E/ρ) 를 길이 L 에 대해 푼다 */
export const BAR = { t: 0.3, w: 1.62, E: 2.0e12, rho: 7.85 }; // 강철(dyn/cm², g/cm³)
export const barLength = (pitchHz) => Math.sqrt((1.0279 * BAR.t * Math.sqrt(BAR.E / BAR.rho)) / pitchHz);

/** 종과, 공의 속력을 맞추는 와전류 브레이크 */
export function stage8(builder, stage7Out) {
  const railEnd = stage7Out.end.c,
    x = railEnd[0],
    endZ = railEnd[2];
  const bellR = 2.1,
    bell = [x, railEnd[1] + 0.75, endZ + 0.8 + bellR + 0.9];
  builder.fixed({ kind: 'ball', r: bellR, pos: bell, mat: 'brass', visible: false, sound: 'bell', e: 0.3, mu: 0.2 });
  builder.look({ kind: 'bell', r: bellR, pos: bell, mat: 'brass', id: 'bell' });
  builder.mark('bell', bell);
  // 와전류 브레이크가 달린 홈. 상류에서 어떤 기세가 붙었든 출구에서는 같은 종단 속도가 된다
  const grooveY = railEnd[1] - 3.7,
    slope = rad(9),
    grooveStart = [x, grooveY, endZ - 2.4],
    grooveEnd = [x, grooveY - 9.6 * Math.tan(slope), endZ + 7.2];
  groove(builder, grooveStart, grooveEnd, { w: 3.0, h: 1.1, tone: 'maple', id: 'tray', e: 0.05, mu: 0.35 });
  builder.fixed({
    kind: 'box',
    size: [3.0, 2.4, 0.4],
    round: 0.08,
    pos: [x, grooveY + 0.5, grooveStart[2] - 0.15],
    mat: 'wood',
    tone: 'walnut',
    e: 0.05,
  });
  for (const sign of [-1, 1])
    builder.fixed({
      kind: 'box',
      size: [0.3, 1.5, 7.8],
      round: 0.06,
      pos: [x + sign * 1.3, grooveY + 0.75 - 1.1 * Math.tan(slope), endZ + 1.4],
      rot: Q.axis([1, 0, 0], slope),
      mat: 'wood',
      tone: 'walnut',
      e: 0.05,
      mu: 0.2,
    });
  // 바깥으로 벌어진 받이판. 종에서 튄 공이 옆으로 빗나가도 홈 바닥으로 이끈다
  const flapLen = 2.9,
    flapAngle = rad(42);
  for (const sign of [-1, 1]) {
    const flapX = sign * (1.2 + (flapLen / 2) * Math.sin(flapAngle) + 0.1),
      flapY = grooveY + 1.42 + (flapLen / 2) * Math.cos(flapAngle);
    const flapRot = Q.mul(Q.axis([1, 0, 0], slope), Q.axis([0, 0, 1], -sign * flapAngle));
    builder.fixed({
      kind: 'box',
      size: [0.24, flapLen, 5.6],
      round: 0.06,
      pos: [x + flapX, flapY, endZ + 0.3],
      rot: flapRot,
      mat: 'wood',
      tone: 'maple',
      grain: 'z',
      e: 0.05,
      mu: 0.12,
    });
  }
  builder.fixed({
    kind: 'box',
    size: [4.4, 1.0, 0.3],
    round: 0.08,
    pos: [x, grooveY + 1.72, grooveStart[2] - 0.12],
    mat: 'wood',
    tone: 'maple',
    grain: 'x',
    e: 0.05,
    mu: 0.15,
  });
  builder.fields.push({
    id: 'eddy',
    rate: 19,
    lo: [x - 1.6, grooveEnd[1] - 0.5, grooveStart[2]],
    hi: [x + 1.6, grooveY + 1.9, grooveEnd[2] + 0.2],
  });
  for (let i = 0; i < 8; i++) {
    // 홈 양옆에 묻은 네오디뮴 자석
    const magnetZ = grooveStart[2] + 1.5 + i * 1.05,
      magnetY = grooveY - (magnetZ - grooveStart[2]) * Math.tan(slope);
    for (const sign of [-1, 1])
      builder.look({
        kind: 'cyl',
        r: 0.4,
        h: 0.3,
        pos: [x + sign * 1.42, magnetY - 0.42, magnetZ],
        rot: Q.axis([0, 0, 1], Math.PI / 2),
        mat: 'nickel',
      });
  }
  builder.mark('eddy', [x, grooveY + 0.5, endZ + 1]);
  return { x, tray: grooveEnd, exitZ: grooveEnd[2], exitY: grooveEnd[1] };
}

export function placeBars(builder, x, bars, { visible = true } = {}) {
  bars.forEach((bar, i) => {
    builder.fixed({
      kind: 'box',
      size: [bar.L, BAR.t, BAR.w],
      round: 0.05,
      pos: [x, bar.y, bar.z],
      rot: Q.axis([1, 0, 0], bar.tilt),
      mat: 'steel',
      look: 'temper',
      step: i,
      tilt: bar.tilt,
      note: i,
      sound: 'bar',
      e: bar.e,
      eMax: true,
      mu: 0.25,
      id: `bar${i}`,
      visible,
    });
  });
}

/**
 * 음판의 배치를 탄도에서 역산한다.
 *   1. 직전까지의 음판만으로 공을 날려, 노린 시각 t 에 공이 있는 곳에 다음 음판을 놓는다
 *   2. 그 음판의 기울기를, 다음 한 박자에 pitch 만큼 앞으로 나아가는 값이 될 때까지 좁혀 간다
 */
export async function solveBars(
  makeSim,
  Builder,
  ball0,
  x,
  { beat = 0.21, pitch = 2.25, e: bounce = 0.9, vHit = 108 } = {},
) {
  const bars = [];
  const simulate = async (barCount) => {
    const builder = new Builder();
    placeBars(builder, x, bars.slice(0, barCount));
    builder.ball('ballB', { pos: ball0.p, r: 0.8, mat: 'bronze', canSleep: false });
    const world = builder.finish();
    const sim = await makeSim(world),
      body = sim.byId.get('ballB').body;
    body.setLinvel({ x: ball0.v[0], y: ball0.v[1], z: ball0.v[2] }, true);
    body.setAngvel({ x: ball0.w[0], y: ball0.w[1], z: ball0.w[2] }, true);
    return { s: sim, b: body };
  };
  const state = (body) => {
    const pos = body.translation(),
      vel = body.linvel();
    return { p: [pos.x, pos.y, pos.z], v: [vel.x, vel.y, vel.z] };
  };
  // 첫 음판: 낙하 속도가 vHit 에 도달한 곳
  let { s: sim, b: body } = await simulate(0);
  for (let stepCount = 0; body.linvel().y > -vHit; stepCount++) {
    if (stepCount > 20000)
      throw new Error(`공의 낙하 속도가 ${vHit}cm/s 에 닿지 않는다(첫 음판의 위치를 정할 수 없다)`);
    sim.step();
  }
  let time = sim.time;
  for (let noteIdx = 0; noteIdx < MELODY.length; noteIdx++) {
    const run = await simulate(noteIdx);
    while (run.s.time < time - 1e-9) run.s.step();
    const hitState = state(run.b);
    run.s.free();
    // 받침의 단단함(반발 계수)을 음판마다 맞춰, 튀어 오르는 속력을 일정하게 유지한다
    const upSpeed = (G0 * beat * bounce) / (1 + bounce);
    const bar = {
      L: barLength(freq(MELODY[noteIdx])),
      note: MELODY[noteIdx],
      e: Math.min(0.97, upSpeed / -hitState.v[1]),
      tilt: 0,
      t: time,
    };
    const put = (tilt) => {
      bar.tilt = tilt;
      const normal = [0, Math.cos(tilt), Math.sin(tilt)];
      const center = V.mad(hitState.p, normal, -(0.8 + BAR.t / 2)); // 윗면이 공 바로 아래에서 딱 닿는다
      bar.y = center[1];
      bar.z = center[2];
    };
    bars.push(bar);
    const want = noteIdx === MELODY.length - 1 ? 15 : pitch / beat;
    const vz = async (tilt) => {
      put(tilt);
      const trial = await simulate(noteIdx + 1);
      while (trial.s.time < time + beat * 0.5) trial.s.step();
      const speedZ = trial.b.linvel().z;
      trial.s.free();
      return speedZ;
    };
    let tiltPrev = 0,
      errPrev = (await vz(tiltPrev)) - want,
      tiltCur = errPrev > 0 ? -0.02 : 0.02,
      errCur = (await vz(tiltCur)) - want;
    for (let iter = 0; iter < 8 && Math.abs(errCur) > 0.02; iter++) {
      const tiltNext = tiltCur - (errCur * (tiltCur - tiltPrev)) / (errCur - errPrev || 1e-9);
      tiltPrev = tiltCur;
      errPrev = errCur;
      tiltCur = Math.max(-0.12, Math.min(0.12, tiltNext));
      errCur = (await vz(tiltCur)) - want;
    }
    time += beat;
  }
  // 마지막 음판 이후, 책상의 접시에 떨어질 때까지
  const finalRun = await simulate(bars.length);
  let guard = 0;
  while ((finalRun.b.translation().y > 3.2 || finalRun.s.time < time) && guard++ < 6000) finalRun.s.step();
  const last = state(finalRun.b);
  last.t = finalRun.s.time;
  return { bars, last };
}
