// 물리 엔진이 교과서의 정답과 맞는지 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, ball } from './helpers.js';

const g = 980.665;
const rotZ = (angle) => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
const within = (value, theory, tol, what) =>
  assert.ok(
    Math.abs(value / theory - 1) <= tol,
    `${what}: 계산 ${value.toFixed(4)} / 이론 ${theory.toFixed(4)}(오차 ${((value / theory - 1) * 100).toFixed(2)}%, 허용 ${tol * 100}%)`,
  );

const R = 0.8,
  r = 0.1,
  G = 1.1; // 공의 반지름, 레일의 반지름, 레일 간격
const cosA = Math.sqrt(1 - (G / 2 / (R + r)) ** 2),
  rho = R * cosA; // 구름의 유효 반지름
const rollFactor = 1 + 0.4 * (R / rho) ** 2; // 1 + I/(mρ²)

function rails(path, extra = {}) {
  const pts = (offsetZ) => path.flatMap((point) => [point[0], point[1], (point[2] ?? 0) + offsetZ]);
  const base = { r, mu: 0.8, crr: 0, e: 0, spin: 0, ...extra };
  return [
    { id: 'l', pts: pts(-G / 2), ...base },
    { id: 'r', pts: pts(G / 2), ...base },
  ];
}
function slope(incline, runLength = 200) {
  const centerHeight = (R + r) * cosA,
    startDist = 2,
    path = [];
  for (let i = 0; i <= 800; i++) {
    const dist = (i * runLength) / 800;
    path.push([dist * Math.cos(incline), -dist * Math.sin(incline)]);
  }
  return {
    path,
    start: [
      startDist * Math.cos(incline) + centerHeight * Math.sin(incline),
      -startDist * Math.sin(incline) + centerHeight * Math.cos(incline),
      0,
    ],
  };
}
const speed = (sim, id = 'b') => {
  const vel = sim.byId.get(id).body.linvel();
  return Math.hypot(vel.x, vel.y, vel.z);
};

test('레일 2 가닥의 비탈을 구르는 공의 가속도는 g·sinθ / (1 + I/mρ²) 이다', async () => {
  const incline = 0.2,
    ramp = slope(incline);
  const sim = await makeSim({ bodies: [ball('b', ramp.start)], wires: rails(ramp.path) }, { air: false });
  while (sim.time < 0.2) sim.step();
  const startSpeed = speed(sim),
    startTime = sim.time;
  while (sim.time < 0.8) sim.step();
  within((speed(sim) - startSpeed) / (sim.time - startTime), (g * Math.sin(incline)) / rollFactor, 0.002, '가속도');
});

test('평평한 비탈을 구르는 공의 가속도는 (5/7)·g·sinθ 이다', async () => {
  const incline = 0.15;
  const sim = await makeSim(
    {
      bodies: [
        {
          id: 'f',
          type: 'fixed',
          rot: rotZ(-incline),
          colliders: [{ shape: 'box', size: [300, 2, 20], mu: 0.6, e: 0 }],
        },
        ball('b', [
          -50 * Math.cos(incline) + 1.8 * Math.sin(incline),
          50 * Math.sin(incline) + 1.8 * Math.cos(incline),
          0,
        ]),
      ],
    },
    { air: false },
  );
  while (sim.time < 0.2) sim.step();
  const startSpeed = speed(sim),
    startTime = sim.time;
  while (sim.time < 0.8) sim.step();
  within((speed(sim) - startSpeed) / (sim.time - startTime), (5 / 7) * g * Math.sin(incline), 0.006, '가속도');
});

function loopTrack() {
  const rad = 6,
    path = [];
  for (let i = 0; i < 300; i++) {
    const frac = i / 300;
    path.push([-50 + frac * 50, 40 * (1 - frac) ** 2, 0]);
  }
  for (let i = 0; i <= 600; i++) {
    const angle = (i / 600) * 2 * Math.PI;
    path.push([rad * Math.sin(angle), rad - rad * Math.cos(angle), (3 * angle) / (2 * Math.PI)]);
  }
  for (let i = 1; i < 400; i++) path.push([i * 0.25, 0, 3]);
  return path;
}
test('마찰이 없는 이상적인 레일이라면 루프 전후에 에너지가 보존된다', async () => {
  const sim = await makeSim({ bodies: [ball('b', [-49, 40.2, 0])], wires: rails(loopTrack()) }, { air: false });
  while (sim.time < 0.1) sim.step();
  const startEnergy = sim.energy().total;
  let top = 0;
  while (sim.time < 1.3) {
    sim.step();
    const pos = sim.byId.get('b').body.translation();
    if (Math.abs(pos.x) < 6.5) top = Math.max(top, pos.y);
  }
  assert.ok(top > 11, `루프의 꼭대기에 도달하지 못했다(${top.toFixed(1)}cm)`);
  assert.ok(sim.byId.get('b').body.translation().x > 20, '루프를 빠져나오지 못했다');
  within(sim.energy().total, startEnergy, 0.02, '에너지');
});

test('중력을 바꾸면 궤적은 그대로이고 시간만 √(g0/g) 배가 된다(상사 법칙)', async () => {
  const runUnder = async (gravity) => {
    const sim = await makeSim({
      gravity,
      dt: 0.001 * Math.sqrt(g / gravity),
      contactHz: 120 * Math.sqrt(gravity / g),
      bodies: [ball('b', [-49, 40.2, 0])],
      wires: rails(loopTrack()),
    });
    for (let i = 0; i < 1200; i++) sim.step();
    const pos = sim.byId.get('b').body.translation(),
      elapsed = sim.time;
    return { p: pos, t: elapsed };
  };
  const earth = await runUnder(g),
    moon = await runUnder(g / 6);
  within(moon.t, earth.t * Math.sqrt(6), 1e-9, '시간');
  assert.ok(
    Math.hypot(moon.p.x - earth.p.x, moon.p.y - earth.p.y, moon.p.z - earth.p.z) < 0.05,
    '같은 곳에 도착하지 않았다',
  );
});

for (const restitution of [0.5, 0.8, 0.9]) {
  test(`반발 계수 ${restitution} 인 공이 튀어 오르는 높이는 e² 배이다`, async () => {
    const sim = await makeSim(
      {
        bodies: [
          {
            id: 'f',
            type: 'fixed',
            colliders: [{ shape: 'box', size: [20, 2, 20], mu: 0.4, e: restitution, eMax: true }],
          },
          ball('b', [0, 21.8, 0]),
        ],
      },
      { air: false },
    );
    const body = sim.byId.get('b').body;
    let prev = -1,
      peak = 0;
    while (sim.time < 1.2 && !peak) {
      sim.step();
      const velY = body.linvel().y;
      if (prev > 0 && velY <= 0) peak = body.translation().y - 1.8;
      prev = velY;
    }
    within(peak / 20, restitution * restitution, 0.025, '높이의 비');
  });
}

test('낙하하는 공은 공기 저항을 포함한 엄밀해 v = v∞·tanh(gt/v∞) 를 따른다', async () => {
  const sim = await makeSim({ bodies: [ball('b', [0, 0, 0], 1, 0.015)] }); // 스티로폼 공
  const terminal = Math.sqrt((2 * 0.015 * (4 / 3) * g) / (0.0012 * 0.47));
  while (sim.time < 0.9999) sim.step();
  within(speed(sim), terminal * Math.tanh((g * sim.time) / terminal), 0.002, '속력');
});

test('도르래로 연결한 추 2 개의 가속도는 g·(m1−m2)/(m1+m2) 이다', async () => {
  const box = (id, x, density) => ({
    id,
    type: 'dynamic',
    canSleep: false,
    pos: [x, 0, 0],
    colliders: [{ shape: 'box', size: [2, 2, 2], density }],
  });
  const sim = await makeSim({
    bodies: [box('a', -3, 1.3), box('b', 3, 1)],
    ropes: [
      {
        id: 'r',
        a: { body: 'a', at: [0, 1, 0] },
        b: { body: 'b', at: [0, 1, 0] },
        via: [
          [-3, 60, 0],
          [3, 60, 0],
        ],
      },
    ],
  });
  while (sim.time < 0.1) sim.step();
  const startVelY = sim.byId.get('b').body.linvel().y,
    startTime = sim.time;
  while (sim.time < 0.6) sim.step();
  within((sim.byId.get('b').body.linvel().y - startVelY) / (sim.time - startTime), (g * 0.3) / 2.3, 0.01, '가속도');
});

test('와전류 브레이크 구간의 종단 속도는 g·sinθ / (λ(1 + I/mρ²)) 이다', async () => {
  const incline = 0.2,
    ramp = slope(incline),
    rate = 12;
  const sim = await makeSim(
    {
      bodies: [{ ...ball('b', ramp.start), eddy: 1 }],
      wires: rails(ramp.path),
      fields: [{ rate, lo: [-50, -90, -9], hi: [300, 50, 9] }],
    },
    { air: false },
  );
  while (sim.time < 1) sim.step();
  within(speed(sim), (g * Math.sin(incline)) / (rate * rollFactor), 0.01, '종단 속도');
});

test('뉴턴의 요람은 1 개를 부딪치면 반대쪽 1 개만 튀어 나간다', async () => {
  const stringLen = 12,
    rad = 1,
    gap = 0.003,
    swing = 0.6,
    bodies = [{ id: 'f', type: 'fixed', colliders: [] }],
    joints = [],
    pivots = [];
  for (let i = 0; i < 5; i++) {
    const x = i * (2 * rad + gap),
      angle = i === 0 ? -swing : 0;
    pivots.push([x, 0]);
    bodies.push({
      id: `c${i}`,
      type: 'dynamic',
      canSleep: false,
      pos: [x + stringLen * Math.sin(angle), -stringLen * Math.cos(angle), 0],
      rot: rotZ(angle),
      colliders: [{ shape: 'ball', r: rad, density: 7.85, mu: 0.05, e: 0.9, groups: (2 << 16) | 1 }],
    });
    joints.push({
      type: 'revolute',
      a: 'f',
      b: `c${i}`,
      anchorA: [x, 0, 0],
      anchorB: [0, stringLen, 0],
      axis: [0, 0, 1],
    });
  }
  const sim = await makeSim({
    bodies,
    joints,
    cradles: [{ balls: [0, 1, 2, 3, 4].map((i) => `c${i}`), pivots, L: stringLen, r: rad, e: 0.99 }],
  });
  const angle = (i) => {
    const quat = sim.byId.get(`c${i}`).body.rotation();
    return 2 * Math.atan2(quat.z, quat.w);
  };
  const max = [0, 0, 0, 0, 0];
  while (sim.time < 0.55) {
    sim.step();
    for (let i = 0; i < 5; i++) max[i] = Math.max(max[i], angle(i));
  }
  assert.ok(max[4] > 0.9 * swing, `반대쪽 끝의 진폭 각 ${max[4].toFixed(3)}(처음 ${swing})`);
  for (const i of [1, 2, 3]) assert.ok(max[i] < 0.12 * swing, `${i} 번째도 움직여 버렸다(${max[i].toFixed(3)})`);
});

test('도미노는 끝까지 쓰러지고, 파동의 속력은 √(gh) 정도가 된다', async () => {
  const count = 40,
    gap = 2.1,
    height = 4.8,
    bodies = [
      { id: 'f', type: 'fixed', colliders: [{ shape: 'box', size: [400, 2, 40], pos: [100, -1, 0], mu: 0.5, e: 0.1 }] },
    ];
  for (let i = 0; i < count; i++)
    bodies.push({
      id: `d${i}`,
      type: 'dynamic',
      pos: [i * gap, height / 2, 0],
      asleep: i > 0,
      colliders: [{ shape: 'box', size: [0.75, height, 2.4], density: 0.7, mu: 0.35, e: 0.15 }],
    });
  const sim = await makeSim({ bodies });
  sim.byId.get('d0').body.applyImpulseAtPoint({ x: 150, y: 0, z: 0 }, { x: 0, y: 4.5, z: 0 }, true);
  const fallTimes = new Array(count).fill(0);
  while (sim.time < 1.7) {
    sim.step();
    for (let i = 0; i < count; i++)
      if (!fallTimes[i] && Math.abs(sim.byId.get(`d${i}`).body.rotation().z) > 0.12) fallTimes[i] = sim.time;
  }
  assert.equal(fallTimes.filter(Boolean).length, count, '중간에 멈췄다');
  const waveSpeed = ((count - 1 - 15) * gap) / (fallTimes[count - 1] - fallTimes[15]),
    unit = Math.sqrt(g * height);
  assert.ok(
    waveSpeed > 0.9 * unit && waveSpeed < 1.7 * unit,
    `파동의 속력${waveSpeed.toFixed(0)}cm/s, √(gh) = ${unit.toFixed(0)}cm/s`,
  );
});

test('같은 조건으로 돌리면 마지막 1 비트까지 같은 결과가 나온다', async () => {
  const run = async () => {
    const sim = await makeSim({
      bodies: [
        { id: 'f', type: 'fixed', colliders: [{ shape: 'box', size: [90, 2, 40], pos: [0, -21, 0], mu: 0.5, e: 0.4 }] },
        ball('b', [-49, 40.2, 0]),
        ball('c', [30, -19.2, 3]),
      ],
      wires: rails(loopTrack()),
    });
    for (let i = 0; i < 2000; i++) sim.step();
    return sim.bodies.flatMap((rec) => [
      ...Object.values(rec.body.translation()),
      ...Object.values(rec.body.rotation()),
    ]);
  };
  assert.deepEqual(await run(), await run());
});

test('장치가 쓰는 방식(기준 중력으로 풀고 시간만 바꾼다)은 중력을 실제로 바꿔 푼 것과 같은 답을 낸다', async () => {
  const moon = 162.5,
    drop = () => [ball('b', [0, 120, 0], 0.8, 2.5)]; // 유리구슬
  const real = await makeSim({ gravity: moon, dt: 0.001 * Math.sqrt(g / moon), bodies: drop() }),
    scaled = await makeSim({ gravity: g, bodies: drop() }, { gravity: moon });
  for (let i = 0; i < 400; i++) {
    real.step();
    scaled.step();
  }
  const realPos = real.byId.get('b').body.translation(),
    scaledPos = scaled.byId.get('b').body.translation();
  within(scaled.time, real.time, 1e-9, '흐른 시간');
  assert.ok(real.time > 0.9, `달에서는 같은 길에 더 오래 걸린다(${real.time.toFixed(3)}초)`);
  assert.ok(Math.abs(realPos.y - scaledPos.y) < 1e-3 && realPos.y < 60, `떨어진 높이 ${realPos.y} / ${scaledPos.y}`);
});
