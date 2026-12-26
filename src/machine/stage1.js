// 제1장면: 쇠구슬과 황동 레일(나선 → 징 → 루프 → 오르막)
import { V, Q, rad } from './vec.js';
import { Track } from './track.js';
import { G0 } from '../gravity.js';

export function railPair(
  builder,
  name,
  track,
  { mu: friction = 0.35, e: bounce = 0.2, crr = 0.0016, ties = 5.2, skip = [], trim = 0 } = {},
) {
  builder.wire(`${name}L`, track.left, track.r, { mu: friction, e: bounce, crr, trim });
  builder.wire(`${name}R`, track.right, track.r, { mu: friction, e: bounce, crr, trim });
  // 침목: 철사 2가닥을 아래에서 잇는 U자 모양의 가는 막대
  const out = [];
  for (let arc = 1.2; arc < track.length - 0.6; arc += ties) {
    if (skip.some(([skipFrom, skipTo]) => arc > skipFrom && arc < skipTo)) continue;
    const frame = track.at(arc),
      halfGauge = track.gauge / 2,
      depth = 0.55,
      pts = [];
    for (let seg = 0; seg <= 12; seg++) {
      const angle = Math.PI * (seg / 12);
      pts.push(
        V.add(
          V.mad(track.pts[frame.i], frame.b, -halfGauge * Math.cos(angle)),
          V.mul(frame.n, -depth * Math.sin(angle) - 0.02),
        ),
      );
    }
    builder.look({ kind: 'tube', r: 0.065, pts: pts.flat(), mat: 'brass', id: `${name}-tie` });
    out.push({ s: arc, p: V.mad(track.pts[frame.i], frame.n, -depth - 0.02), n: frame.n, t: frame.t });
  }
  return out;
}

/** 바닥에서 세운 황동 기둥. top 높이까지. foot 은 받침대의 반지름 */
export function post(builder, x, z, top, { r: radius = 0.16, mat = 'brass', base = 0, foot = 1.1 } = {}) {
  builder.look({ kind: 'cyl', r: radius, h: top - base, pos: [x, (top + base) / 2, z], mat });
  builder.look({
    kind: 'lathe',
    profile: [0, 0, foot, 0, foot, 0.22, foot - 0.12, 0.34, radius + 0.35, 0.42, radius + 0.12, 0.8, radius, 0.85],
    pos: [x, base, z],
    mat,
  });
}

export function stage1(builder) {
  const gravity = G0;
  const start = [-108, 44, -20],
    helixR = 7.6,
    turns = 3,
    loopR = 6.6;

  // --- 상단: 완만한 직선에서 3바퀴 나선으로 ---
  const upperTrack = new Track({ p: start, yaw: 0, pitch: rad(-2.6), g: gravity });
  upperTrack.line(15).mark('helixIn');
  upperTrack.pitchTo(rad(-4.0), 40, 3);
  upperTrack.turn(turns * 2 * Math.PI, helixR, 5).mark('helixOut');
  upperTrack.line(7);
  upperTrack.build();
  const tiesA = railPair(builder, 'railA', upperTrack);
  const endA = upperTrack.at(upperTrack.length);

  // 출발점: 황동 핀이 공을 받치고 있다가, 내려가면 구르기 시작한다
  const startAt = upperTrack.at(3.2);
  builder.ball('ballA', { pos: V.add(startAt.c, [0, 0.002, 0]), r: 0.8, mat: 'steel', canSleep: false });
  const pin = V.add(upperTrack.at(4.35).c, [0, 0.1, 0]);
  builder.body('pin', {
    type: 'kinematic',
    pos: pin,
    sound: 'brass',
    parts: [{ kind: 'cyl', r: 0.16, h: 2.6, pos: [0, -0.7, 0], mat: 'brass', mu: 0.2, e: 0 }],
  });
  builder.movers.push({ body: 'pin', t0: 1.0, dur: 0.12, from: pin, to: V.add(pin, [0, -2.2, 0]) });
  builder.mark('start', startAt.c);

  // --- 징: 실에 매단 황동 원판. 공이 부딪혀 기세를 잃고 바로 아래 레일로 떨어진다 ---
  const gongZ = endA.c[2],
    gongX = endA.c[0] + 2.3,
    gongY = endA.c[1] + 0.1,
    hang = 5.2;
  builder.body('gong', {
    pos: [gongX, gongY, gongZ],
    canSleep: true,
    asleep: true,
    angDamp: 0.35,
    sound: 'gong',
    parts: [
      {
        kind: 'cyl',
        r: 3.3,
        h: 0.24,
        rot: Q.axis([0, 0, 1], Math.PI / 2),
        mat: 'brass',
        look: 'gong',
        sound: 'gong',
        e: 0.45,
        mu: 0.3,
      },
    ],
  });
  builder.joint({
    type: 'revolute',
    a: 'world',
    b: 'gong',
    anchorA: [gongX, gongY + hang, gongZ],
    anchorB: [0, hang, 0],
    axis: [0, 0, 1],
  });
  builder.mark('gong', [gongX, gongY, gongZ]);

  // --- 하단: 받침 접시 → 급강하 → 루프 → 오르막 ---
  const lowerTrack = new Track({ p: [gongX - 7.2, gongY - 6.6, gongZ], yaw: 0, pitch: rad(-6), g: gravity, v0: 5 });
  lowerTrack.line(12);
  lowerTrack.pitchTo(rad(-52), 9, 3);
  const loopY = 2.0;
  const probe = new Track({ p: [0, 0, 0], pitch: rad(-52), g: gravity });
  probe.pitchTo(0, 12, 4);
  lowerTrack.line((lowerTrack.p[1] - loopY + probe.p[1]) / Math.sin(rad(52)));
  lowerTrack.pitchTo(0, 12, 4).mark('loopIn');
  lowerTrack.loop(loopR, -3.4, 3).mark('loopOut');
  lowerTrack.line(1.5);
  const deckY = 17.6; // 계단 맨 위의 높이
  const climbProbe = new Track({ p: [0, 0, 0], pitch: rad(48), g: gravity });
  lowerTrack.pitchTo(rad(48), 9, 3);
  climbProbe.pitchTo(rad(0), 13, 5);
  lowerTrack.line((deckY + 3.0 - lowerTrack.p[1] - climbProbe.p[1]) / Math.sin(rad(48)));
  lowerTrack.pitchTo(0, 13, 5).mark('top');
  // 꼭대기 너머를 얕은 골로 만들어 두면, 도미노에 맞고 튕겨 나온 공이 비탈을 거슬러 가지 않는다
  lowerTrack.pitchTo(rad(-5), 16, 2).line(1.5);
  lowerTrack.pitchTo(0, 9, 1).mark('hit');
  lowerTrack.pitchTo(rad(42), 1.9, 0.6);
  lowerTrack.build();
  const tiesB = railPair(builder, 'railB', lowerTrack, { ties: 5.2 });

  // 받침 접시의 옆판(나무). 떨어진 공이 옆으로 빠지지 않도록
  const trayAt = lowerTrack.at(5.4),
    trayRot = Q.axis([0, 0, 1], rad(-6));
  for (const sign of [-1, 1])
    builder.fixed({
      kind: 'box',
      size: [9.5, 2.6, 0.5],
      round: 0.08,
      pos: [trayAt.p[0], trayAt.p[1] + 0.95, gongZ + sign * 1.32],
      rot: trayRot,
      mat: 'wood',
      tone: 'walnut',
      e: 0.1,
      mu: 0.25,
    });
  builder.fixed({
    kind: 'box',
    size: [0.5, 2.6, 3.14],
    round: 0.08,
    pos: [trayAt.p[0] - 4.95, trayAt.p[1] + 1.48, gongZ],
    rot: trayRot,
    mat: 'wood',
    tone: 'walnut',
    e: 0.1,
  });

  const hit = lowerTrack.at(lowerTrack.S[lowerTrack.marks.hit]);
  builder.mark('loop', [lowerTrack.pts[lowerTrack.marks.loopIn][0], loopY + loopR, gongZ - 1.7]);
  return { A: upperTrack, t2: lowerTrack, tiesA, tiesB, hit, deckY, gong: [gongX, gongY, gongZ] };
}
