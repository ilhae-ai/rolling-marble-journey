// 배포하는 world.json 을 그대로 돌려, 첫 번째 공부터 마지막 두루마리까지 완주하는지 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Tape } from '../src/tape/tape.js';
import { makeSim } from './helpers.js';

const world = JSON.parse(fs.readFileSync(new URL('../public/assets/world.json', import.meta.url)));
const gz = zlib.gunzipSync(fs.readFileSync(new URL('../public/assets/motion.bin', import.meta.url))),
  tape = new Tape(gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.length));

test('장치는 사람 손을 빌리지 않고 완주한다', async (ctx) => {
  const sim = await makeSim(world),
    log = [],
    posOf = (id) => sim.byId.get(id).body.translation();
  const marbles = [0, 1, 2, 3, 4, 5].map((i) => `marble${i}`),
    begin = marbles.map((id) => ({ ...posOf(id) })),
    leak = [],
    inBucket = new Map();
  const moving = sim.bodies.filter((rec) => tape.byId.has(rec.id)),
    tapePos = [0, 0, 0];
  let stepCount = 0,
    worst = 0,
    who = '';
  while (sim.time < 26.5) {
    sim.step();
    stepCount++;
    if (sim.events.length) log.push(...sim.events.splice(0));
    if (stepCount % 20 === 0)
      for (const rec of moving) {
        const pos = rec.body.translation();
        tape.position(tape.byId.get(rec.id), stepCount, tapePos);
        const drift = Math.hypot(pos.x - tapePos[0], pos.y - tapePos[1], pos.z - tapePos[2]);
        if (drift > worst) {
          worst = drift;
          who = `${rec.id}@${stepCount}ms`;
        }
      }
    const landed = log.some(
        (ev) => ev.type === 'hit' && (ev.a === 'red' || ev.b === 'red') && (ev.a === 'latch' || ev.b === 'latch'),
      ),
      bucketPos = posOf('bucket');
    marbles.forEach((id, i) => {
      const pos = posOf(id);
      if (!landed && Math.abs(pos.x - begin[i].x) > 0.2) leak.push(id);
      if (
        !inBucket.has(id) &&
        Math.hypot(pos.x - bucketPos.x, pos.z - bucketPos.z) < 2.6 &&
        Math.abs(pos.y - bucketPos.y) < 2.2
      )
        inBucket.set(id, sim.time);
    });
  }
  const hits = (matches) => log.filter((ev) => ev.type === 'hit' && matches(ev));

  await ctx.test('징이 울린다', () => assert.ok(hits((ev) => ev.sb === 'gong' || ev.sa === 'gong').length >= 1));
  await ctx.test('도미노가 전부 쓰러진다', () => {
    const dominoes = sim.bodies.filter((rec) => /^(d|grow)\d/.test(rec.id) || rec.def.freeze);
    assert.ok(dominoes.length > 120, `도미노 수 ${dominoes.length}`);
    const standing = dominoes.filter((rec) => {
      const quat = rec.body.rotation();
      return 1 - 2 * (quat.x * quat.x + quat.z * quat.z) > 0.9;
    });
    assert.equal(standing.length, 0, `서 있는 채인 패:${standing.map((rec) => rec.id).join(' ')}`);
  });
  await ctx.test('문(게이트)은 빨간 공이 떨어질 때까지 유리구슬 6 개를 모두 막고 있다', () =>
    assert.deepEqual([...new Set(leak)], []),
  );
  await ctx.test('6 번째 유리구슬에서 비로소 도르래가 움직이고, 구슬은 모두 양동이 안에 남는다', () => {
    const times = [...inBucket.values()].sort((a, b) => a - b),
      bucketPos = posOf('bucket');
    assert.equal(times.length, 6);
    assert.ok(
      sim.flags.release > times[5] && sim.flags.release < times[5] + 0.6,
      `마지막 구슬 ${times[5]}s / 마개가 빠짐 ${sim.flags.release}s`,
    );
    for (const id of marbles) {
      const pos = posOf(id);
      assert.ok(Math.hypot(pos.x - bucketPos.x, pos.z - bucketPos.z) < 2.6 && pos.y > 0.8, `${id} 가 양동이 밖에 있다`);
    }
  });
  await ctx.test('요람이 부딪친다', () => assert.ok(log.some((ev) => ev.cradle)));
  await ctx.test('실로폰이 13 음을 0.21 초 간격으로 정확히 새긴다', () => {
    const bars = hits((ev) => ev.sa === 'bar' || ev.sb === 'bar');
    assert.deepEqual(
      bars.map((ev) => ev.na ?? ev.nb),
      [...Array(13).keys()],
    );
    for (let i = 1; i < bars.length; i++)
      assert.ok(
        Math.abs(bars[i].t - bars[i - 1].t - 0.21) < 0.004,
        `${i} 번째 음의 간격${(bars[i].t - bars[i - 1].t).toFixed(3)}s`,
      );
  });
  await ctx.test('전구가 켜지고, 두루마리가 끝까지 풀린다', () => {
    assert.ok(sim.lamp.lit && sim.lamp.T > 2600, `필라멘트${sim.lamp.T.toFixed(0)}K`);
    assert.ok(sim.scroll.done && sim.scroll.s === world.scroll.len);
  });
  await ctx.test('배포하는 궤적 테이프는 지금의 장치를 다시 계산한 결과와 같다', () => {
    assert.ok(moving.length > 100, `테이프와 맞춰 본 물체 ${moving.length} 개`);
    assert.ok(
      worst < 0.05,
      `가장 큰 어긋남 ${(worst * 10).toFixed(3)}mm (${who}). 장치를 고쳤다면 npm run world 로 테이프를 다시 만든다`,
    );
    assert.ok(
      Math.abs(tape.meta.lit - sim.flags.lit) <= 0.002,
      `불이 켜지는 시각: 테이프 ${tape.meta.lit} / 다시 계산 ${sim.flags.lit}`,
    );
  });
  await ctx.test('책상에서 아무것도 떨어지지 않는다', () => {
    for (const rec of sim.bodies) assert.ok(rec.body.translation().y > -1, `${rec.id} 가 떨어졌다`);
  });
});
