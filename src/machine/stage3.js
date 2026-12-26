// 제3장면: 1.25배씩 커지는 도미노 → 시소로 빨간 공을 쏘아 올린다
import { V, Q, rad } from './vec.js';
import { domino } from './stage2.js';

export function stage3(builder, stage2Out, opt = {}) {
  // --- 자라나는 도미노. 높이가 1.25배 될 때마다 저장된 위치 에너지는 약 2.4배가 된다 ---
  let x = stage2Out.end.x,
    prevH = 4.8,
    prevT = 0.78;
  const z = stage2Out.end.z,
    list = [];
  const sizes = [6.0, 7.5, 9.4, 11.7, 14.6, 18.3];
  sizes.forEach((height, i) => {
    const thick = height * 0.152,
      width = i === 5 ? 8.6 : height * 0.5;
    x += prevT / 2 + prevH * 0.36 + thick / 2;
    const id = `grow${i}`;
    domino(builder, id, {
      x,
      y: 0,
      z,
      yaw: 0,
      size: [thick, height, width],
      look: { tone: 'grow', step: i },
      density: 0.68,
    });
    list.push(id);
    prevH = height;
    prevT = thick;
  });
  const bigX = x + prevT / 2;
  if (opt.hinge !== false) {
    // 마지막 판은 밑동을 경첩으로 고정한다. 충돌 반동으로 밑동이 미끄러지면 쏘아 올리는 세기가 매번 달라지기 때문
    const thick = sizes[5] * 0.152,
      body = builder.bodies[builder.bodies.length - 1],
      height = sizes[5];
    body.freeze = false;
    builder.joint({
      type: 'revolute',
      a: 'world',
      b: 'grow5',
      anchorA: [bigX, 0.02, z],
      anchorB: [thick / 2, -height / 2 + 0.02, 0],
      axis: [0, 0, 1],
      contacts: true,
    });
    for (const sign of [-1, 1]) {
      builder.look({
        kind: 'box',
        size: [2.2, 0.08, 1.6],
        round: 0.02,
        pos: [bigX + 1.25, 0.04, z + sign * 2.4],
        mat: 'brass',
      });
      builder.look({
        kind: 'cyl',
        r: 0.17,
        h: 1.6,
        pos: [bigX + 0.1, 0.17, z + sign * 2.4],
        rot: Q.axis([1, 0, 0], Math.PI / 2),
        mat: 'brass',
      });
    }
  }
  builder.mark('grow', [x - 12, 6, z]);

  // --- 시소(앞뒤 방향으로 놓는다). 짧은 팔 위로 큰 판이 쓰러진다 ---
  const seesaw = {
    reach: 13.5,
    pivotH: 5.4,
    short: 8.2,
    long: 18,
    th: 0.6,
    w: 3.0,
    stop: 3.2,
    beamRho: 0.45,
    R: 1.05,
    rho: 0.62,
    ...opt,
  };
  const { pivotH, short, long, th: beamThick, w: beamWidth } = seesaw;
  const pivotX = bigX + seesaw.reach;
  const pivotZ = z - 1.0 + short,
    tilt = Math.asin((pivotH - beamThick / 2 - 0.02) / long);
  const beamL = short + long,
    off = (long - short) / 2;
  const tiltRot = Q.axis([1, 0, 0], tilt); // 뒤(짧은 팔)가 올라가고 앞(긴 팔)이 책상에 닿는다
  const beamAt = (zz, yy = 0, xx = 0) => [xx, yy, zz];
  builder.body('seesaw', {
    pos: [pivotX, pivotH, pivotZ],
    rot: tiltRot,
    canSleep: true,
    asleep: true,
    sound: 'plank',
    parts: [
      {
        kind: 'box',
        size: [beamWidth, beamThick, beamL],
        round: 0.1,
        pos: beamAt(off),
        mat: 'wood',
        tone: 'maple',
        grain: 'z',
        density: seesaw.beamRho,
        mu: 0.4,
        e: 0.15,
      },
      // 공을 받는 테두리
      {
        kind: 'box',
        size: [beamWidth, 1.1, 0.35],
        round: 0.06,
        pos: beamAt(long - 0.18, 0.75),
        mat: 'wood',
        tone: 'walnut',
        density: seesaw.beamRho,
        mu: 0.2,
        e: 0.05,
      },
      {
        kind: 'box',
        size: [0.3, 0.8, 2.8],
        round: 0.06,
        pos: beamAt(long - 1.7, 0.65, -1.35),
        mat: 'wood',
        tone: 'walnut',
        density: seesaw.beamRho,
        mu: 0.2,
        e: 0.05,
      },
      {
        kind: 'box',
        size: [0.3, 0.8, 2.8],
        round: 0.06,
        pos: beamAt(long - 1.7, 0.65, 1.35),
        mat: 'wood',
        tone: 'walnut',
        density: seesaw.beamRho,
        mu: 0.2,
        e: 0.05,
      },
      // 짧은 팔 끝의 받침판
      {
        kind: 'box',
        size: [beamWidth + 0.6, 0.25, 3.0],
        round: 0.08,
        pos: beamAt(-short + 1.6, beamThick / 2 + 0.12),
        mat: 'felt',
        look: 'feltRed',
        density: 0.3,
        mu: 0.5,
        e: 0.05,
      },
    ],
  });
  builder.joint({
    type: 'revolute',
    a: 'world',
    b: 'seesaw',
    anchorA: [pivotX, pivotH, pivotZ],
    anchorB: [0, 0, 0],
    axis: [1, 0, 0],
  });
  // 팔이 너무 내려가지 않게 막는 나무토막(쏘아 내는 각도를 정한다)
  if (seesaw.stop > 0)
    builder.fixed({
      kind: 'box',
      size: [beamWidth + 1.2, seesaw.stop, 2.2],
      round: 0.12,
      pos: [pivotX, seesaw.stop / 2, pivotZ - short + 1.6],
      mat: 'wood',
      tone: 'walnut',
      e: 0.1,
    });
  // 받침점의 삼각 받침대
  for (const sign of [-1, 1])
    builder.look({
      kind: 'prism',
      pts: [-2.2, 0, 2.2, 0, 0.45, pivotH + 0.35, -0.45, pivotH + 0.35],
      depth: 0.7,
      pos: [pivotX + sign * 2.1, 0, pivotZ],
      rot: Q.axis([0, 1, 0], Math.PI / 2),
      mat: 'wood',
      tone: 'walnut',
    });
  builder.look({
    kind: 'cyl',
    r: 0.22,
    h: 5.4,
    pos: [pivotX, pivotH, pivotZ],
    rot: Q.axis([0, 0, 1], Math.PI / 2),
    mat: 'brass',
  });

  const radius = seesaw.R;
  const ballPos = V.add([pivotX, pivotH, pivotZ], Q.rot(tiltRot, [0, beamThick / 2 + radius, long - 0.36 - radius]));
  builder.ball('red', {
    pos: V.add(ballPos, [0, 0.01, 0]),
    r: radius,
    mat: 'wood',
    density: seesaw.rho,
    look: 'lacquerRed',
    mu: 0.3,
    e: 0.2,
  });
  builder.mark('launch', ballPos);
  return { px: pivotX, zp: pivotZ, launch: ballPos, list, long, pivotH };
}
