// 9개의 장면을 하나의 장치로 조립한다(설계 시에 Node 로 실행하고 결과를 world.json 에 써낸다)
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { Sim } from '../physics/sim.js';
import { Builder } from './builder.js';
import { stage1 } from './stage1.js';
import { stage2 } from './stage2.js';
import { stage3 } from './stage3.js';
import { stage4, LAND_Y } from './stage4.js';
import { stage5 } from './stage5.js';
import { stage7 } from './stage7.js';
import { stage8, placeBars, solveBars } from './stage8.js';
import { stage9 } from './stage9.js';

export const DESK = { w: 232, d: 82, h: 3.6 };

/** land: 빨간 공의 착지점, bars: 음판의 배치, bowl: 접시의 위치(모두 실제로 돌려 구한 값) */
export function assemble({ land, bars, bowl, dress, tune } = {}) {
  const builder = new Builder();
  builder.fixed({
    kind: 'box',
    size: [DESK.w, DESK.h, DESK.d],
    round: 0.35,
    pos: [0, -DESK.h / 2, 0],
    mat: 'desk',
    id: 'desk',
  });
  const machine = { B: builder };
  machine.s1 = stage1(builder);
  machine.s2 = stage2(builder, machine.s1);
  machine.s3 = stage3(builder, machine.s2);
  let extra = {};
  if (land) {
    machine.s4 = stage4(builder, machine.s3, land);
    machine.s5 = stage5(builder, machine.s4, land, tune);
    machine.s7 = stage7(builder, machine.s5, tune);
    machine.s8 = stage8(builder, machine.s7);
    machine.s7.scrollX = machine.s8.x + 17.5;
    machine.s7.scrollY = machine.s7.deck - 1.4;
    machine.s7.scrollZ = machine.s7.z + 7.4;
    if (bars) placeBars(builder, machine.s8.x, bars);
    if (bowl) {
      extra = stage9(builder, bowl, machine.s7);
      machine.scroll = extra.scroll;
      machine.s9ready = !!bars;
    }
  }
  if (dress) dress(builder, machine);
  machine.world = builder.finish(extra);
  return machine;
}

export async function makeSim(world, opts) {
  await RAPIER.init();
  return new Sim(RAPIER, world, opts);
}

/** 전체를 돌려 가면서 하류 부품의 위치를 정해 나간다 */
export async function design({ log = () => {}, dress } = {}) {
  // 1. 쏘아 올린 빨간 공의 착지점
  let machine = assemble();
  let sim = await makeSim(machine.world),
    prev = null,
    land = null;
  const red = sim.byId.get('red').body;
  while (sim.time < 16 && !land) {
    sim.step();
    const pos = red.translation();
    if (prev && prev.y > LAND_Y && pos.y <= LAND_Y) land = { x: pos.x, z: pos.z, funnelX: 66 };
    prev = { y: pos.y };
  }
  if (!land) throw new Error('빨간 공이 탑에 닿지 않음');
  log(`착지점 x=${land.x.toFixed(2)} z=${land.z.toFixed(2)} t=${sim.time.toFixed(2)}`);
  sim.free();

  // 2. 실로폰: 공이 홈을 벗어난 순간의 상태에서부터 음판을 늘어놓는다.
  //    부품을 더하면 계산 순서가 조금 바뀌므로, 상태가 더는 변하지 않을 때까지 반복한다
  const capture = async (cfg) => {
    const machine = assemble({ land, dress, ...cfg }),
      sim = await makeSim(machine.world),
      body = sim.byId.get('ballB').body;
    let exitState = null;
    while (sim.time < 40 && !exitState) {
      sim.step();
      const pos = body.translation();
      if (pos.y < 5) throw new Error('공이 홈에 들어가지 않음');
      // 가장자리에서 완전히 벗어나 자유 낙하에 들어선 곳
      if (pos.z > machine.s8.exitZ && pos.y < machine.s8.exitY) {
        const vel = body.linvel(),
          angVel = body.angvel();
        exitState = {
          p: [pos.x, pos.y, pos.z],
          v: [vel.x, vel.y, vel.z],
          w: [angVel.x, angVel.y, angVel.z],
          t: sim.time,
        };
      }
    }
    if (!exitState) throw new Error('공 B 가 홈을 벗어나지 않음');
    sim.free();
    return { o: machine, st: exitState };
  };
  let cfg = {},
    before = null;
  for (let pass = 0; pass < 5; pass++) {
    const { o: machine, st: exitState } = await capture(cfg);
    const diff = before
      ? Math.hypot(...exitState.p.map((v, i) => v - before.p[i]), ...exitState.v.map((v, i) => v - before.v[i]))
      : Infinity;
    log(
      `음판 설계 ${pass + 1}회차: 홈을 벗어나는 시각 ${exitState.t.toFixed(3)}s 속력 ${exitState.v[2].toFixed(2)}cm/s 차이 ${diff.toExponential(1)}`,
    );
    if (diff < 0.05) return { o: machine, land, ...cfg };
    before = exitState;
    const solved = await solveBars(makeSim, Builder, exitState, machine.s8.x);
    cfg = { bars: solved.bars, bowl: [solved.last.p[0], 0, solved.last.p[2] + 0.35] };
  }
  log('경고: 음판 설계가 5회 안에 수렴하지 않았다. 마지막 결과를 그대로 쓴다');
  return { o: assemble({ land, dress, ...cfg }), land, ...cfg };
}
