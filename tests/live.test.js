// 만지며 놀기 모드: 떨어뜨리기·집기·톡 치기·움직이기·다시 세우기가 모두 깨지지 않고 동작하는지 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Live } from '../src/live/live.js';
import { KINDS, HEAD, STRIDE, MAX, AT } from '../src/live/kinds.js';
import { Tape } from '../src/tape/tape.js';
import { voicesOf } from '../src/app/sound.js';
import { Director, overview } from '../src/app/director.js';
import { ROOM } from '../src/machine/dress.js';

const file = (fileName) => fs.readFileSync(new URL(`../public/assets/${fileName}`, import.meta.url)),
  raw = file('world.json').toString(),
  b = zlib.gunzipSync(file('motion.bin')),
  tape = new Tape(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
await RAPIER.init();
const world = JSON.parse(raw),
  fresh = () => new Live(RAPIER, JSON.parse(raw), tape, { adaptive: false }),
  D = (id) => world.bodies.find((x) => x.id === id).pos,
  M = world.marks;
/** 눈 o 에서 점 a 를 가리키는 광선. 1 픽셀 크기는 스마트폰 세로 화면에서 책상 전체를 볼 때에 해당 */
const look = (target, eye = [-120, 150, 0]) => {
    const dir = target.map((x, i) => x - eye[i]),
      len = Math.hypot(...dir);
    return [eye, dir.map((x) => x / len), 0.001];
  },
  above = (x, z) => look([x, 0, z], [x, 90, z]);
const run = (live, sec, until = () => false) => {
    for (let ms = 0; ms < sec * 1000 && !until(); ms += 16) live.advance(16, 1e9);
  },
  lit = (live) => live.sim.lamp.lit,
  up = (live, id) => {
    const quat = live.sim.byId.get(id).body.rotation();
    return 1 - 2 * (quat.x * quat.x + quat.z * quat.z);
  };
const shape = (live) => {
  const out = live.write(new Float32Array(live.size()));
  return {
    head: out.slice(0, HEAD),
    parts: out.slice(HEAD, HEAD + live.n * STRIDE),
    balls: out.slice(HEAD + live.n * STRIDE),
  };
};
const apart = (before, after) => {
  let maxDist = 0;
  for (let i = 0; i < before.length; i += STRIDE)
    maxDist = Math.max(
      maxDist,
      Math.hypot(before[i] - after[i], before[i + 1] - after[i + 1], before[i + 2] - after[i + 2]),
    );
  return maxDist;
};

test('만지기 전에는 아무것도 움직이지 않는다', () => {
  const live = fresh(),
    before = shape(live).parts;
  run(live, 3);
  const state = shape(live);
  assert.ok(apart(before, state.parts) < 1e-4, `어긋남 ${apart(before, state.parts)}cm`);
  assert.equal(state.head[AT.resting], 1);
  assert.equal(state.head[AT.leading], 0);
  assert.equal(live.take().length, 0);
});

test('“움직이기”만 누르면 본편과 똑같이 움직이고, 같은 시각에 불이 켜진다', () => {
  const live = fresh();
  assert.ok(live.start());
  let worst = 0;
  const pos = [0, 0, 0];
  for (let round = 0; round < 25; round++) {
    run(live, 1);
    const parts = shape(live).parts,
      tapeMs = live.parts[0].free ? null : live.sim.tau * 1000;
    if (tapeMs === null || tapeMs > tape.ms) break;
    live.machine.forEach((rec, i) => {
      if (!rec.track || rec.def.type !== 'dynamic') return;
      tape.position(rec.track, tapeMs, pos);
      worst = Math.max(
        worst,
        Math.hypot(pos[0] - parts[i * STRIDE], pos[1] - parts[i * STRIDE + 1], pos[2] - parts[i * STRIDE + 2]),
      );
    });
  }
  assert.ok(worst < 0.02, `본편과의 어긋남 ${worst.toFixed(3)}cm`);
  assert.ok(lit(live));
  assert.ok(Math.abs(live.litAt - tape.meta.lit * 1000) < 40, `켜진 시각 ${live.litAt} / 본편${tape.meta.lit * 1000}`);
});

test('중간의 패에 공을 떨어뜨리면 거기서부터 연쇄가 움직여 불이 켜진다', () => {
  for (const [id, kind] of [
    ['dom60', 0],
    ['dom100', 2],
  ]) {
    const live = fresh(),
      pos = D(id);
    live.tap(...look([pos[0], pos[1] + 1, pos[2]]), kind, 14);
    run(live, 24, () => lit(live));
    assert.ok(lit(live), `${id} 에 ${KINDS[kind].id} 를 떨어뜨려도 불이 켜지지 않는다`);
  }
});

test('접시에 쇠구슬을 떨어뜨리면 전기가 통하고, 유리구슬로는 통하지 않는다', () => {
  for (const [kind, want] of [
    [0, true],
    [1, false],
  ]) {
    const live = fresh();
    live.tap(...above(M.bowl[0], M.bowl[2]), kind, 14);
    run(live, 4, () => lit(live));
    assert.equal(lit(live), want, KINDS[kind].id);
  }
});

test('어떤 공이든 어디에 떨어뜨려도 바닥 아래나 방 밖으로는 나가지 않는다', () => {
  const spots = [
      [-30, 30],
      [40, -10],
      [112, 38],
      [-150, 100],
      [30, 90],
      [-90, -128],
      [-187, -30],
      [M.funnel[0] + 3, M.funnel[2]],
      [M.wheel[0], M.wheel[2]],
    ],
    live = fresh();
  for (let i = 0; i < spots.length * 2; i++) {
    const [x, z] = spots[i % spots.length];
    live.tap([x, 95, z], [0, -1, 0], 0.001, (i * 2 + (i >= spots.length ? 1 : 0)) % 5, 14);
    run(live, 0.3);
  }
  run(live, 5);
  for (const ball of live.balls) {
    const pos = ball.body.translation(),
      radius = KINDS[ball.kind].r;
    assert.ok(
      pos.y > ROOM.y0 + radius * 0.9 && pos.x > ROOM.x0 - 4 && pos.x < ROOM.x1 && pos.z > ROOM.z0 && pos.z < ROOM.z1,
      `${KINDS[ball.kind].id} 가 (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) 에 있다`,
    );
  }
});

test('놓은 공은 결국 멈춘다', () => {
  const live = fresh();
  for (let kind = 0; kind < 5; kind++) live.tap(...above(-40 + kind * 7, 14 + kind * 3), kind, 10);
  run(live, 40, () => live.resting);
  assert.ok(live.resting, '언제까지고 잠잠해지지 않는다');
  for (const ball of live.balls) {
    const y = ball.body.translation().y;
    assert.ok(Math.abs(y - KINDS[ball.kind].r) < 0.05 || y < -70, `${KINDS[ball.kind].id} 의 높이${y.toFixed(3)}`);
  }
});

test('패를 집어 옮겨 세운 채로 놓을 수 있다. 옆의 패는 쓰러지지 않는다', () => {
  const live = fresh(),
    pos = D('dom70'),
    dest = [pos[0] - 12, 0, pos[2] - 11];
  assert.equal(live.pinch(...look([pos[0], pos[1], pos[2]]), 14), 'part');
  const from = [pos[0], 0, pos[2]];
  for (let i = 1; i <= 20; i++) {
    live.move(...look(from.map((x, axis) => x + ((dest[axis] - x) * i) / 20)));
    run(live, 0.06);
  }
  run(live, 1.2);
  live.release();
  run(live, 2.5);
  const landed = live.sim.byId.get('dom70').body.translation();
  assert.ok(
    Math.hypot(landed.x - dest[0], landed.z - dest[2]) < 1.5,
    `놓은 곳 (${landed.x.toFixed(1)}, ${landed.z.toFixed(1)}) / 겨눈 곳(${dest[0].toFixed(1)}, ${dest[2].toFixed(1)})`,
  );
  for (const id of ['dom69', 'dom70', 'dom71']) assert.ok(up(live, id) > 0.99, `${id} 가 쓰러졌다`);
});

test('손에 든 공은 놓기 전까지 떨어지지 않고, 그만두면 사라진다', () => {
  const live = fresh();
  assert.equal(live.hold(...above(-20, 18), 0, 12), 'new');
  run(live, 1.5);
  const y = live.balls[0].body.translation().y;
  assert.ok(y > 9, `높이 ${y.toFixed(1)}`);
  assert.equal(shape(live).head[AT.hand], 2);
  live.move(...above(-14, 20));
  run(live, 0.8);
  const pos = live.balls[0].body.translation();
  assert.ok(Math.hypot(pos.x + 14, pos.z - 20) < 0.6, `(${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`);
  live.release();
  run(live, 1.5);
  assert.ok(live.balls[0].body.translation().y < 2);
  live.hold(...above(-20, 18), 1, 12);
  live.cancel();
  run(live, 0.6);
  assert.equal(live.balls.length, 1);
});

test('실로폰·종·징은 손가락으로 두드리면 울린다. 서 있는 패는 톡 치면 쓰러지며 연쇄가 시작된다', () => {
  const live = fresh(),
    bars = world.bodies[0].colliders.filter((collider) => collider.sound === 'bar'),
    bell = world.bodies[0].colliders.find((collider) => collider.sound === 'bell'),
    pokeAt = (pos) => {
      live.poke(...look(pos, [pos[0], pos[1] + 60, pos[2] + 30]));
      return live.take()[0];
    };
  bars.forEach((bar) => {
    const ev = pokeAt(bar.pos);
    assert.equal(ev.sa, 'bar');
    assert.equal(voicesOf(ev)[0].v, `bar${bar.note}`);
  });
  assert.equal(pokeAt(bell.pos).sa, 'bell');
  live.poke(...look(D('gong')));
  assert.equal(live.take()[0].sa, 'gong');
  live.reset(false);
  const domPos = D('dom30'),
    nextPos = D('dom31');
  live.poke(
    ...look(
      [domPos[0], domPos[1] + 2, domPos[2]],
      [
        2 * domPos[0] - nextPos[0] + (domPos[0] - nextPos[0]) * 20,
        30,
        2 * domPos[2] - nextPos[2] + (domPos[2] - nextPos[2]) * 20,
      ],
    ),
  );
  run(live, 3);
  assert.ok(up(live, 'dom30') < 0.9 && up(live, 'dom45') < 0.9, '연쇄가 시작되지 않는다');
});

test('다시 세우면 공이 치워지고 모든 부품이 원래 자리로 돌아간다', () => {
  const live = fresh(),
    before = shape(live).parts;
  for (const id of ['dom40', 'dom90', 'grow2']) live.tap(...look(D(id)), 0, 14);
  live.start();
  run(live, 7);
  assert.ok(apart(before, shape(live).parts) > 3);
  live.reset(true);
  run(live, 1.5);
  const state = shape(live);
  assert.ok(apart(before, state.parts) < 1e-3, `어긋남 ${apart(before, state.parts)}cm`);
  assert.equal(live.balls.length, 0);
  assert.equal(state.head[AT.resting], 1);
  assert.equal(state.head[AT.lit], 0);
  live.start();
  run(live, 26, () => lit(live));
  assert.ok(lit(live), '다시 세운 뒤에 완주하지 못한다');
});

test('아무렇게나 계속 만져도 깨진 값이 나오지 않고, 공의 수도 지나치게 늘지 않는다', () => {
  let seed = 20250;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    live = fresh(),
    any = () => {
      const pos =
        rnd() < 0.6 ? live.machine[Math.floor(rnd() * live.n)].def.pos : [-110 + rnd() * 220, 0, -40 + rnd() * 85];
      return look([pos[0] + rnd() * 2, pos[1], pos[2]], [-120 + rnd() * 240, 90, 120]);
    },
    anyKind = () => Math.floor(rnd() * 5);
  const acts = [
    () => live.tap(...any(), anyKind(), 14),
    () => live.tap(...any(), anyKind(), 14),
    () => live.tap(...any(), anyKind(), 14),
    () => live.poke(...any()),
    () => live.pinch(...any(), 14),
    () => live.hold(...any(), anyKind(), 14),
    () => live.move(...any()),
    () => live.move(...any()),
    () => live.release(),
    () => live.cancel(),
    () => live.start(),
    () => {
      if (rnd() < 0.15) live.reset(rnd() < 0.5);
    },
  ];
  for (let i = 0; i < 700; i++) {
    if (rnd() < 0.2) acts[Math.floor(rnd() * acts.length)]();
    live.advance(rnd() < 0.06 ? 0 : 16, 1e9, 16);
    const state = shape(live);
    for (const x of [state.head, state.parts, state.balls])
      assert.ok(x.every(Number.isFinite), `${i} 번째 프레임에 깨진 값`);
    assert.ok(live.balls.length <= MAX);
    for (const ev of live.take())
      for (const voice of voicesOf(ev)) assert.ok(voice.g > 0 && voice.g < 2.5 && voice.v, JSON.stringify(ev));
  }
});

test('추가한 공이 부딪치는 소리에는 모두 울리는 방법이 있다', () => {
  const sounds = new Set(
    [
      ...world.bodies.flatMap((x) => (x.colliders ?? []).map((collider) => collider.sound ?? x.sound)),
      'ceramic',
      'book',
      'felt',
      'pane',
      'floor',
      'wall',
      'rug',
      'rail',
      'funnel',
      'copper',
    ].filter(Boolean),
  );
  for (const { sound } of KINDS)
    for (const other of sounds)
      assert.ok(
        voicesOf({ sa: sound, sb: other, j: 900, nb: 3 }).length,
        `${sound} 와 ${other} 가 부딪쳐도 울리지 않는다`,
      );
});

test('전체 조망은 어떤 화면비에서도 방 안에 있고, 주요 장치가 화면에 들어온다', () => {
  const sub = (vecA, vecB) => vecA.map((x, i) => x - vecB[i]),
    dot = (vecA, vecB) => vecA[0] * vecB[0] + vecA[1] * vecB[1] + vecA[2] * vecB[2],
    norm = (vec) => vec.map((x) => x / Math.hypot(...vec)),
    ids = ['dom0', 'dom60', 'dom100', 'grow4', 'red', 'bucket', 'marble0'];
  for (let aspect = 0.42; aspect < 2.6; aspect += 0.04) {
    const cam = overview(aspect),
      eye = Director.eye(cam),
      forward = norm(sub(cam.at, eye)),
      right = norm([-forward[2], 0, forward[0]]),
      upDir = [
        right[1] * forward[2] - right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1] - right[1] * forward[0],
      ],
      tanHalfFov = Math.tan((cam.fov * Math.PI) / 360),
      where = `화면비 ${aspect.toFixed(2)}`;
    assert.ok(
      eye[0] > ROOM.x0 + 10 &&
        eye[0] < ROOM.x1 - 10 &&
        eye[1] > 40 &&
        eye[1] < ROOM.y1 - 10 &&
        eye[2] > ROOM.z0 + 10 &&
        eye[2] < ROOM.z1 - 10,
      `${where}: 방 밖 ${eye.map((x) => x.toFixed(0))}`,
    );
    assert.ok(cam.fov < 62, `${where}: 화각${cam.fov}`);
    for (const id of ids) {
      const toBody = sub(D(id), eye),
        z = dot(toBody, forward),
        x = dot(toBody, right) / (z * tanHalfFov * aspect),
        y = dot(toBody, upDir) / (z * tanHalfFov);
      assert.ok(
        z > 5 && Math.abs(x) < 1 && Math.abs(y) < 1.02,
        `${where}: ${id} 가 (${x.toFixed(2)}, ${y.toFixed(2)})`,
      );
    }
  }
});

test('구간이 이어지는 시각은 손으로 적어 두지 않고 기록에서 읽는다', async () => {
  await RAPIER.init();
  const { READY, PULL, LINKS, TOSS, SWING } = new Live(RAPIER, JSON.parse(raw), tape).schedule;
  assert.ok(READY < PULL && PULL < LINKS[0].at, '출발 핀은 첫 구간이 이어지기 전에 내려간다');
  LINKS.forEach((link, i) => {
    assert.ok(Number.isFinite(link.at) && link.at > 0 && link.at < tape.ms, `${link.from}→${link.to} ${link.at}`);
    assert.ok((link.hit ?? link.at) >= link.at);
    if (i) assert.ok(link.at > LINKS[i - 1].at, '구간은 순서대로 이어진다');
  });
  assert.ok(TOSS > LINKS[2].at && TOSS < LINKS[3].at && SWING > LINKS[4].at && SWING < tape.ms);
});
