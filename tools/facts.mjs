// 해설에 싣는 "이론값"과 "이 장치에서 측정한 값"을 실제로 돌려서 구한다
//   node tools/facts.mjs            … src/app/facts.json 에 내보낸다
import fs from 'node:fs';
import { makeSim } from '../src/machine/world.js';
import { MELODY, freq, barLength, BAR } from '../src/machine/stage8.js';

const at = (relPath) => new URL(relPath, import.meta.url),
  w = JSON.parse(fs.readFileSync(at('../public/assets/world.json')));
const s = await makeSim(w),
  g = w.gravity,
  N = 27500,
  W = 13;
const ids = [
    'ballA',
    'red',
    ...[0, 1, 2, 3, 4, 5].map((i) => `marble${i}`),
    'bucket',
    'stopper',
    ...[0, 1, 2, 3, 4].map((i) => `cradle${i}`),
    'ballB',
    'seesaw',
  ],
  col = new Map(ids.map((id, column) => [id, column]));
const A = new Float64Array((N + 1) * ids.length * W),
  T = new Float64Array(N + 1),
  RF = new Float64Array(N + 1),
  RED = new Float64Array(N + 1),
  SC = new Float64Array(N + 1),
  bodies = ids.map((id) => s.byId.get(id));
const cap = (i) => {
  bodies.forEach((rec, column) => {
    const body = rec.body,
      pos = body.translation(),
      vel = body.linvel(),
      angVel = body.angvel(),
      quat = body.rotation();
    A.set(
      [pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, angVel.x, angVel.y, angVel.z, quat.x, quat.y, quat.z, quat.w],
      (i * ids.length + column) * W,
    );
  });
  T[i] = s.lamp.T;
  SC[i] = s.scroll.s;
  RF[i] = s.byId.get('ballA').ball.railForce ?? 0;
  RED[i] = s.byId.get('red').ball.force ?? 0;
};
cap(0);
const ev = [];
let steps = 0,
  kinds = 0;
for (let i = 1; i <= N; i++) {
  s.step();
  steps++;
  cap(i);
  for (const simEvent of s.events.splice(0)) ev.push({ ...simEvent, t: simEvent.t * 1000 });
}
void kinds;
const st = (id, ms) => {
  const offset = (Math.round(ms) * ids.length + col.get(id)) * W,
    row = A.subarray(offset, offset + W);
  return { p: row.slice(0, 3), v: row.slice(3, 6), w: row.slice(6, 9), q: row.slice(9, 13) };
};
const len = (vec) => Math.hypot(...vec),
  sub = (vecA, vecB) => vecA.map((x, i) => x - vecB[i]),
  dot = (vecA, vecB) => vecA.reduce((sum, x, i) => sum + x * vecB[i], 0),
  deg = Math.PI / 180,
  r = (x, digits = 2) => +x.toFixed(digits),
  mass = (id) => s.byId.get(id).body.mass(),
  at0 = (matches) => ev.find(matches).t;
const F = {},
  speed = (id, ms) => len(st(id, ms).v);

// 1. 레일을 구르는 쇠구슬
{
  const radius = 0.8,
    cosA = Math.sqrt(1 - (0.55 / 0.9) ** 2),
    roll = 1 + 0.4 / cosA ** 2,
    ballMass = mass('ballA'),
    startMs = 1000,
    endMs = Math.floor(at0((simEvent) => simEvent.sb === 'gong' || simEvent.sa === 'gong')) - 3,
    startState = st('ballA', startMs),
    endState = st('ballA', endMs),
    dropHeight = startState.p[1] - endState.p[1],
    endSpeed = len(endState.v),
    inertia = 0.4 * ballMass * radius * radius;
  const pot = ballMass * g * dropHeight,
    transEnergy = 0.5 * ballMass * endSpeed * endSpeed,
    spinEnergy = 0.5 * inertia * dot(endState.w, endState.w);
  F.rail = {
    h: r(dropHeight, 1),
    v: r(endSpeed, 1),
    ideal: r(Math.sqrt((2 * g * dropHeight) / roll), 1),
    slide: r(Math.sqrt(2 * g * dropHeight), 1),
    m: r(ballMass, 1),
    pot: r(pot / 1e4),
    trans: r(transEnergy / 1e4),
    spin: r(spinEnergy / 1e4),
    loss: r((pot - transEnergy - spinEnergy) / 1e4),
    roll: r(roll, 3),
    spinShare: r(spinEnergy / (transEnergy + spinEnergy), 3),
    spinTheory: r((roll - 1) / roll, 3),
    rps: r(len(endState.w) / 2 / Math.PI, 1),
  };
}

// 2. 루프. 공이 느끼는 무게 = |가속도 − 중력|
{
  const feel = (ms) => {
    const velBefore = st('ballA', ms - 4).v,
      velAfter = st('ballA', ms + 4).v;
    return (
      Math.hypot(
        (velAfter[0] - velBefore[0]) / 0.008,
        (velAfter[1] - velBefore[1]) / 0.008 + g,
        (velAfter[2] - velBefore[2]) / 0.008,
      ) / g
    );
  };
  let top = 0,
    bot = 0,
    bot2 = 0,
    topY = -1,
    lowY = 99,
    lowY2 = 99;
  for (let ms = 4600; ms < 5250; ms++) {
    const state = st('ballA', ms);
    if (state.v[0] < 0 && state.p[1] > topY) {
      topY = state.p[1];
      top = ms;
    }
  }
  for (let ms = top - 200; ms < top; ms++)
    if (st('ballA', ms).p[1] < lowY) {
      lowY = st('ballA', ms).p[1];
      bot = ms;
    }
  for (let ms = top; ms < top + 200; ms++)
    if (st('ballA', ms).p[1] < lowY2) {
      lowY2 = st('ballA', ms).p[1];
      bot2 = ms;
    }
  const radius = (topY - lowY) / 2,
    topSpeed = speed('ballA', top),
    bottomSpeed = speed('ballA', bot);
  let peak = 0;
  for (let ms = bot - 60; ms < bot2 + 60; ms++) peak = Math.max(peak, feel(ms));
  F.loop = {
    top,
    bot,
    R: r(radius, 2),
    vTop: r(topSpeed, 1),
    vBot: r(bottomSpeed, 1),
    vMin: r(Math.sqrt(g * radius), 1),
    gTop: r(feel(top)),
    gTopT: r((topSpeed * topSpeed) / g / radius - 1),
    gBot: r(feel(bot)),
    gBotT: r((bottomSpeed * bottomSpeed) / g / radius + 1),
    gPeak: r(peak),
    y: r(topY, 1),
  };
}

// 3. 도미노의 파동
{
  const { Tape } = await import('../src/tape/tape.js'),
    zlib = await import('node:zlib'),
    { wavefront } = await import('../src/app/director.js'),
    gzipped = zlib.gunzipSync(fs.readFileSync(at('../public/assets/motion.bin'))),
    tape = new Tape(gzipped.buffer.slice(gzipped.byteOffset, gzipped.byteOffset + gzipped.length)),
    front = wavefront(tape, w).filter((point) => point[2] < 3 && point[2] > 2),
    dominoCount = w.bodies.filter((bodyDef) => /^dom\d/.test(bodyDef.id)).length;
  const startPoint = front[12],
    endPoint = front.at(-3);
  let pathLength = 0;
  for (let i = 13; i < front.length - 2; i++)
    pathLength += Math.hypot(front[i][1] - front[i - 1][1], front[i][3] - front[i - 1][3]);
  F.domino = {
    n: dominoCount,
    total: dominoCount + 6,
    length: r(pathLength, 0),
    time: r(endPoint[0] - startPoint[0]),
    v: r(pathLength / (endPoint[0] - startPoint[0]), 1),
    unit: r(Math.sqrt(g * 4.8), 1),
    ratio: r(pathLength / (endPoint[0] - startPoint[0]) / Math.sqrt(g * 4.8)),
  };
}

// 4. 점점 커지는 도미노와 시소
{
  const need = (id) => {
    const collider = w.bodies.find((bodyDef) => bodyDef.id === id).colliders[0],
      bodyMass = mass(id),
      [x, height] = collider.size;
    return {
      h: height,
      m: r(bodyMass, 2),
      push: (bodyMass * g * (Math.hypot(height, x) - height)) / 2e4,
      gain: (bodyMass * g * (height - x)) / 2e4,
    };
  };
  const steps_ = ['dom60', 'grow0', 'grow1', 'grow2', 'grow3', 'grow4', 'grow5']
    .map(need)
    .map((step) => ({ ...step, push: r(step.push, 4), gain: r(step.gain, 2) }));
  let liftoffMs = 10322;
  while (RED[liftoffMs] > 0 || RED[liftoffMs + 1] > 0 || RED[liftoffMs + 2] > 0) liftoffMs++;
  const land =
      Math.floor(at0((simEvent) => simEvent.t > liftoffMs + 60 && (simEvent.a === 'red' || simEvent.b === 'red'))) - 1,
    launchState = st('red', liftoffMs + 1),
    landState = st('red', land);
  let apexY = 0,
    apexMs = 0;
  for (let ms = liftoffMs; ms < land; ms++)
    if (st('red', ms).p[1] > apexY) {
      apexY = st('red', ms).p[1];
      apexMs = ms;
    }
  const flightTime = (land - liftoffMs - 1) / 1000;
  F.seesaw = {
    steps: steps_,
    amp: r(steps_[6].gain / ((mass('dom60') * g * (Math.hypot(4.8, 0.75) - 4.8)) / 2e4), 0),
    v0: r(len(launchState.v), 1),
    angle: r(Math.atan2(launchState.v[1], Math.hypot(launchState.v[0], launchState.v[2])) / deg, 1),
    apex: r(apexY, 1),
    apexT: r(launchState.p[1] + launchState.v[1] ** 2 / 2 / g, 1),
    flight: r(flightTime, 3),
    launch: liftoffMs + 1,
    land,
    top: apexMs,
    dist: r(Math.hypot(landState.p[0] - launchState.p[0], landState.p[2] - launchState.p[2]), 1),
    distT: r(Math.hypot(launchState.v[0], launchState.v[2]) * flightTime, 1),
    m: r(mass('red'), 2),
  };
}

// 5. V자 홈을 구르는 유리구슬(2 단)
{
  const cos2 = 1 / (1 + (0.68 / 0.95) ** 2),
    roll = 1 + 0.4 / cos2,
    rollingMs = [];
  for (let ms = 11600; ms < 12700; ms++) {
    const state = st('marble0', ms);
    if (state.v[0] > 8 && state.p[0] > 76 && state.p[0] < 94) rollingMs.push(ms);
  }
  const fromMs = rollingMs[0],
    toMs = rollingMs.at(-1),
    acc = (speed('marble0', toMs) - speed('marble0', fromMs)) / ((toMs - fromMs) / 1000),
    slope = 5 * deg;
  F.groove = {
    from: fromMs,
    to: toMs,
    a: r(acc, 1),
    theory: r((g * Math.sin(slope)) / roll, 1),
    withRoll: r((g * Math.sin(slope) - (0.003 * g * Math.cos(slope)) / cos2) / roll, 1),
    slide: r(g * Math.sin(slope), 1),
    roll: r(roll, 3),
    v: r(speed('marble0', toMs), 1),
  };
}

// 6. 깔때기: 1 바퀴마다 평균 반지름과 주기를 잰다. 면의 높이가 −k/ρ 이므로 원 궤도라면 7/5·v²/ρ = g·k/ρ² → T² = (7/5)(4π²/gk)·ρ³(케플러 제3법칙)
{
  const [funnelX, , funnelZ] = w.marks.funnel,
    funnelK = 10,
    laps = [];
  for (let marbleIndex = 0; marbleIndex < 6; marbleIndex++) {
    let turn = 0,
      prev = null,
      last = 0,
      sum = 0,
      samples = 0,
      dir = 0,
      minRadius = 99,
      maxRadius = 0;
    for (let ms = 13000; ms < 19300; ms++) {
      const pos = st(`marble${marbleIndex}`, ms).p,
        x = pos[0] - funnelX,
        z = pos[2] - funnelZ,
        radius = Math.hypot(x, z);
      if (radius > 9.4 || radius < 2.1 || pos[1] < w.marks.funnel[1] - 6 || pos[1] > w.marks.funnel[1] + 5) {
        prev = null;
        turn = 0;
        last = 0;
        sum = samples = 0;
        minRadius = 99;
        maxRadius = 0;
        continue;
      }
      const angle = Math.atan2(z, x);
      if (prev !== null) {
        let delta = angle - prev;
        if (delta > Math.PI) delta -= 2 * Math.PI;
        if (delta < -Math.PI) delta += 2 * Math.PI;
        turn += delta;
        dir ||= Math.sign(turn);
      } else last = ms;
      prev = angle;
      sum += radius;
      samples++;
      minRadius = Math.min(minRadius, radius);
      maxRadius = Math.max(maxRadius, radius);
      if (Math.abs(turn) >= 2 * Math.PI) {
        laps.push({
          m: marbleIndex,
          at: ms,
          R: r(sum / samples, 2),
          T: r((ms - last) / 1000, 3),
          ecc: r((maxRadius - minRadius) / (maxRadius + minRadius), 2),
        });
        turn = 0;
        last = ms;
        sum = samples = 0;
        minRadius = 99;
        maxRadius = 0;
      }
    }
  }
  const round = laps.filter((lap) => lap.R < 6.4 && lap.ecc < 0.45),
    circularPeriod = (radius) => Math.sqrt((7 / 5) * ((4 * Math.PI ** 2) / (g * funnelK)) * radius ** 3);
  F.funnel = {
    k: funnelK,
    laps,
    round: round.length,
    ratio: r(round.reduce((sum, lap) => sum + lap.T / circularPeriod(lap.R), 0) / (round.length || 1), 3),
    circular: [2.5, 3.5, 4.5].map((radius) => [radius, r(circularPeriod(radius), 3)]),
  };
}

// 7. 도르래
{
  const marbleMass = mass('marble0'),
    bucketMass = mass('bucket'),
    stopperMass = mass('stopper'),
    releaseMs = s.flags.release * 1000,
    releaseStep = Math.round(releaseMs),
    down = (fromMs, toMs) => -(st('bucket', toMs).v[1] - st('bucket', fromMs).v[1]) / ((toMs - fromMs) / 1000);
  let start = releaseStep;
  while (st('stopper', start).v[1] > 0.6) start--;
  F.pulley = {
    bucket: r(bucketMass, 1),
    marble: r(marbleMass),
    stopper: r(stopperMass, 1),
    five: r(bucketMass + 5 * marbleMass, 1),
    six: r(bucketMass + 6 * marbleMass, 1),
    theory: r((g * (bucketMass + 6 * marbleMass - stopperMass)) / (bucketMass + 6 * marbleMass + stopperMass), 1),
    a: r(down(start + 40, releaseStep + 120), 1),
    release: releaseStep,
    start,
    v: r(-st('bucket', releaseStep + 150).v[1], 1),
  };
}

// 8. 요람
{
  const hit = ev.find((simEvent) => simEvent.cradle).t,
    hitStep = Math.round(hit),
    cradleMass = mass('cradle0'),
    stringLen = w.cradles[0].L,
    swingAngle = 2 * Math.asin(Math.abs(st('cradle0', 0).q[2])),
    vin = speed('cradle0', hitStep - 1);
  let out = 0;
  for (let ms = hitStep; ms < hitStep + 24; ms++) out = Math.max(out, speed('cradle4', ms));
  const ballHitMs = Math.round(
    ev.find((simEvent) => (simEvent.a === 'ballB' || simEvent.b === 'ballB') && simEvent.t > hit).t,
  );
  let ballSpeed = 0,
    mid = 0;
  for (let ms = ballHitMs; ms < ballHitMs + 12; ms++) ballSpeed = Math.max(ballSpeed, speed('ballB', ms));
  for (let ms = hitStep; ms < ballHitMs; ms++)
    for (const cradleIndex of [1, 2, 3]) mid = Math.max(mid, speed(`cradle${cradleIndex}`, ms));
  F.cradle = {
    m: r(cradleMass, 1),
    L: stringLen,
    angle: r(swingAngle / deg, 1),
    vin: r(vin, 1),
    theory: r(Math.sqrt(2 * g * stringLen * (1 - Math.cos(swingAngle))), 1),
    vout: r(out, 1),
    mid: r(mid, 1),
    pin: r(cradleMass * vin, 0),
    pout: r(cradleMass * out, 0),
    hits: s.cradles[0].hits,
    hit: hitStep,
    ball: ballHitMs,
    vb: r(ballSpeed, 1),
    mb: r(mass('ballB'), 1),
    period: r(2 * Math.PI * Math.sqrt(stringLen / g), 3),
  };
}

// 9. 자석 브레이크와 실로폰
{
  const field = w.fields[0],
    cos2 = 1 / (1 + (0.68 / 0.95) ** 2),
    roll = 1 + 0.4 / cos2;
  let peak = 0,
    exit = 0;
  for (let ms = 19950; ms < 21200; ms++) {
    const state = st('ballB', ms);
    if (ms < 20150) peak = Math.max(peak, len(state.v));
    if (state.p[2] > field.lo[2] && state.p[2] < field.hi[2] && state.p[1] < field.hi[1]) exit = ms;
  }
  const bars = ev.filter((e) => e.type === 'hit' && (e.na !== undefined || e.nb !== undefined)).map((e) => e.t),
    gap = bars.slice(1).map((barMs, i) => barMs - bars[i]),
    hops = [];
  for (let i = 0; i < 12; i++) {
    let peakY = -1;
    for (let ms = Math.ceil(bars[i]); ms < bars[i + 1]; ms++) peakY = Math.max(peakY, st('ballB', ms).p[1]);
    hops.push(peakY - st('ballB', bars[i]).p[1]);
  }
  F.brake = {
    vIn: r(peak, 1),
    exit,
    v: r(speed('ballB', exit - 60), 2),
    theory: r((g * Math.sin(9 * deg)) / (field.rate * roll), 2),
    rate: field.rate,
  };
  F.bars = {
    n: bars.length,
    first: r(bars[0], 0),
    gap: r(gap.reduce((sum, gapMs) => sum + gapMs) / gap.length, 2),
    jitter: r(Math.max(...gap.map((gapMs) => Math.abs(gapMs - 210))), 2),
    hop: r(hops.reduce((sum, hop) => sum + hop) / 12, 2),
    hopT: r(((g * 0.21 * 0.9) / 1.9) ** 2 / 2 / g, 2),
    notes: [...new Set(MELODY)]
      .sort((a, b) => freq(a) - freq(b))
      .map((note) => ({ n: note, f: r(freq(note), 0), L: r(barLength(freq(note)), 2) })),
    melody: MELODY,
    t: BAR.t,
  };
}

// 10. 전구와 두루마리
{
  const circuitEvents = ev.filter((simEvent) => simEvent.type === 'circuit'),
    lit = s.flags.lit * 1000,
    first = circuitEvents.find((simEvent) => simEvent.on).t;
  let hot = 0;
  for (let ms = Math.round(first); ms < N; ms++)
    if (T[ms] > 2565) {
      hot = ms;
      break;
    }
  const stable = circuitEvents.at(-1).t;
  let scrollStart = 0;
  for (let ms = 0; ms < N; ms++)
    if (SC[ms] > 0) {
      scrollStart = ms;
      break;
    }
  let end = 0;
  for (let ms = scrollStart; ms < N; ms++)
    if (SC[ms] >= s.scroll.len - 1e-6) {
      end = ms;
      break;
    }
  F.lamp = {
    first: r(first, 0),
    stable: r(stable, 0),
    flicker: circuitEvents.length,
    lit: r(lit, 0),
    hot,
    T: r(T[N], 0),
    scrollGo: scrollStart,
    scrollEnd: end,
    scrollTime: r((end - scrollStart) / 1000, 3),
    len: s.scroll.len,
    fall: r(Math.sqrt((2 * s.scroll.len) / g), 3),
  };
}

F.all = {
  bodies: w.bodies.length - 1,
  colliders: w.bodies.reduce((sum, bodyDef) => sum + bodyDef.colliders.length, 0),
  steps,
  dt: w.dt,
  events: ev.filter((simEvent) => simEvent.type === 'hit' && simEvent.t > 100).length,
};
if (!process.argv.includes('--print')) fs.writeFileSync(at('../src/app/facts.json'), JSON.stringify(F, null, 1));
console.log(JSON.stringify(F, null, 1).replace(/\n\s{3,}/g, ' '));
