// 제4장면: 빨간 공이 받침 접시에 떨어져 저울대의 문을 올리고, 유리구슬이 지그재그 홈을 내려간다
import { V, Q, rad } from './vec.js';

/** V자 홈을 판 각재. a → b 는 홈 바닥의 선 */
export function groove(
  builder,
  startPt,
  endPt,
  {
    w: width = 3.0,
    h: below = 1.5,
    g: halfOpen = 0.95,
    d: depth = 0.68,
    tone = 'cherry',
    mu: friction = 0.3,
    e: bounce = 0.15,
    id,
  } = {},
) {
  const along = V.norm(V.sub(endPt, startPt)),
    side = V.norm(V.cross(along, [0, 1, 0])),
    upDir = V.cross(side, along);
  const len = V.len(V.sub(endPt, startPt)),
    center = V.lerp(startPt, endPt, 0.5),
    rot = Q.basis(side, upDir, V.mul(along, -1));
  const half = (sign) => [
    0,
    -below,
    (sign * width) / 2,
    -below,
    (sign * width) / 2,
    depth,
    sign * halfOpen,
    depth,
    0,
    0,
  ];
  for (const sign of [-1, 1])
    builder.fixed({
      kind: 'prism',
      pts: half(sign),
      depth: len,
      pos: center,
      rot,
      mat: 'wood',
      mu: friction,
      e: bounce,
      visible: false,
    });
  builder.look({
    kind: 'extrude',
    pts: [
      -width / 2,
      -below,
      width / 2,
      -below,
      width / 2,
      depth,
      halfOpen,
      depth,
      0,
      0,
      -halfOpen,
      depth,
      -width / 2,
      depth,
    ],
    depth: len,
    pos: center,
    rot,
    mat: 'wood',
    tone,
    grain: 'z',
    bevel: 0.07,
    id,
  });
  return { t: along, up: upDir, side };
}

/** 사방의 비스듬한 판으로 만든 받이 입구 */
export function hopper(builder, centerX, y, centerZ, bottom, top, height, thick = 0.35) {
  const slope = Math.atan2(top - bottom, height),
    len = Math.hypot(top - bottom, height);
  for (let quarter = 0; quarter < 4; quarter++) {
    const rot = Q.mul(Q.axis([0, 1, 0], (quarter * Math.PI) / 2), Q.axis([1, 0, 0], slope));
    const mid = (bottom + top) / 2 + (thick / 2) * Math.cos(slope);
    const pos = V.add(
      [centerX, y + height / 2 - (thick / 2) * Math.sin(slope), centerZ],
      Q.rot(Q.axis([0, 1, 0], (quarter * Math.PI) / 2), [0, 0, mid]),
    );
    const plate = (margin) => [
      -bottom - margin,
      -len / 2,
      bottom + margin,
      -len / 2,
      top + margin,
      len / 2,
      -top - margin,
      len / 2,
    ];
    builder.fixed({
      kind: 'prism',
      pts: plate(0),
      depth: thick,
      pos: pos,
      rot: rot,
      mat: 'wood',
      e: 0.15,
      mu: 0.3,
      visible: false,
    });
    builder.look({
      kind: 'prism',
      pts: plate(0.22),
      depth: thick,
      pos: pos,
      rot: rot,
      mat: 'wood',
      tone: 'maple',
      bevel: 0.06,
    }); // 겉모습은 옆 판에 파고들게 해서 모서리의 틈을 막는다
  }
}

/** 빨간 공을 받는 높이(받이 입구보다 약간 위) */
export const LAND_Y = 43.8;

export const MARBLES = ['cobalt', 'amber', 'emerald', 'ruby', 'ice', 'violet'];

export function stage4(builder, stage3Out, land) {
  const z = land.z,
    cupX = land.x;
  // --- 받이 입구와 저울대 ---
  const cupY = LAND_Y - 4.4;
  hopper(builder, cupX, cupY + 2.6, z, 2.1, 4.6, 4.2);
  const pivot = [cupX - 6.4, cupY - 0.2, z],
    gateX = cupX - 15.2,
    armL = pivot[0] - gateX,
    armR = cupX - pivot[0];
  const floorAt = (x) => cupY - 3 + (x - gateX) * Math.tan(rad(4.5)); // 대기 홈의 바닥
  const gateLen = pivot[1] - floorAt(gateX) - 0.55;
  builder.body('latch', {
    pos: pivot,
    canSleep: false,
    sound: 'wood',
    angDamp: 0.6,
    parts: [
      {
        kind: 'box',
        size: [armL + armR - 1.8, 0.45, 0.9],
        round: 0.08,
        pos: [(armR - armL - 1.8) / 2, 0, 0],
        mat: 'wood',
        tone: 'walnut',
        grain: 'x',
        density: 0.6,
      },
      {
        kind: 'box',
        size: [0.28, gateLen, 1.7],
        round: 0.06,
        pos: [-armL, -gateLen / 2, 0],
        mat: 'brass',
        density: 3.4,
        mu: 0.12,
        e: 0.05,
      },
      {
        kind: 'box',
        size: [3.7, 0.3, 3.7],
        round: 0.06,
        pos: [armR, 0, 0],
        mat: 'wood',
        tone: 'walnut',
        density: 0.5,
        e: 0.05,
        sound: 'cup',
      },
      ...[0, 1, 2, 3].map((wallIdx) => {
        const sign = wallIdx < 2 ? 1 : -1,
          isXWall = wallIdx % 2 === 0;
        return {
          kind: 'box',
          size: isXWall ? [0.25, 2.1, 3.7] : [3.2, 2.1, 0.25],
          round: 0.05,
          pos: [armR + (isXWall ? sign * 1.72 : 0), 1.1, isXWall ? 0 : sign * 1.72],
          mat: 'wood',
          tone: 'walnut',
          density: 0.4,
          e: 0.05,
          sound: 'cup',
        };
      }),
    ],
  });
  builder.joint({ type: 'revolute', a: 'world', b: 'latch', anchorA: pivot, anchorB: [0, 0, 0], axis: [0, 0, 1] });
  builder.look({ kind: 'cyl', r: 0.16, h: 4.6, pos: pivot, rot: Q.axis([1, 0, 0], Math.PI / 2), mat: 'brass' });
  // 문 쪽 받침(초기 자세로 멈추는 위치)과, 받침 접시 쪽의 하한
  builder.fixed({
    kind: 'box',
    size: [1.0, 0.5, 2.6],
    round: 0.08,
    pos: [gateX + 2.4, pivot[1] - 0.225 - 0.25, z],
    mat: 'wood',
    tone: 'oak',
    e: 0.05,
    visible: true,
  });
  builder.fixed({
    kind: 'box',
    size: [2.4, 0.6, 2.4],
    round: 0.1,
    pos: [cupX, pivot[1] - 2.35, z],
    mat: 'felt',
    look: 'feltGreen',
    e: 0.02,
  });

  // --- 대기 홈~1단(왼쪽 내리막) ---
  const leftX = 71,
    rightX = cupX - 4.6;
  const ramp1Start = [pivot[0] + 1.15, floorAt(pivot[0] + 1.15), z],
    ramp1End = [leftX + 1.6, floorAt(leftX + 1.6), z];
  groove(builder, ramp1Start, ramp1End, { id: 'ramp1' });
  builder.fixed({
    kind: 'box',
    size: [0.4, 2.2, 3.0],
    round: 0.08,
    pos: [ramp1Start[0] + 0.2, ramp1Start[1] - 0.25, z],
    mat: 'wood',
    tone: 'cherry',
  });
  const count = 6,
    radius = 0.8,
    lift = radius / Math.cos(Math.atan2(0.68, 0.95));
  for (let i = 0; i < count; i++) {
    const x = gateX + 0.14 + radius + 0.012 + i * (2 * radius * Math.cos(rad(4.5)) + 0.004);
    builder.ball(`marble${i}`, {
      pos: [x, floorAt(x) + lift + 0.004, z],
      r: radius,
      mat: 'glass',
      look: MARBLES[i],
      mu: 0.22,
      e: 0.5,
      canSleep: false,
    });
  }
  builder.mark('gate', [gateX, floorAt(gateX) + 1, z]);
  builder.mark('cup', [cupX, cupY + 1, z]);

  // --- 2단(오른쪽 내리막), 3단(왼쪽 내리막) ---
  // 떨어진 구슬은 40° 급경사로 받는다. 바닥이 완만하면 다음 구슬이 위에 올라타 막혀 버린다
  // 수직 통로의 너비(벽에서 윗단 끝까지)는 구슬 1개 반. 2개가 나란히 들어갈 너비면 구슬끼리 아치를 이뤄 막힌다
  const drop = 3.0,
    grade = Math.tan(rad(5)),
    steep = rad(40),
    shaft = 2.3,
    kneeRun = shaft - 0.11;
  const knee = (x, y, dir) => [
    [x - dir * kneeRun, y + kneeRun * Math.tan(steep), z],
    [x, y, z],
  ];
  const k1x = leftX + 1.4,
    ramp2Y = ramp1End[1] - drop - 1.1,
    [ramp2Top, ramp2Knee] = knee(k1x, ramp2Y, 1),
    ramp2End = [rightX, ramp2Y - (rightX - k1x) * grade, z];
  groove(builder, ramp2Top, ramp2Knee, { id: 'ramp2' });
  groove(builder, ramp2Knee, ramp2End, { id: 'ramp2' });
  const k2x = rightX + 0.2,
    ramp3Y = ramp2End[1] - drop - 1.1,
    [ramp3Top, ramp3Knee] = knee(k2x, ramp3Y, -1),
    ramp3End = [land.funnelX + 1.0, ramp3Y - (k2x - land.funnelX - 1) * grade, z];
  groove(builder, ramp3Top, ramp3Knee, { id: 'ramp3' });
  groove(builder, ramp3Knee, ramp3End, { id: 'ramp3' });
  // 되돌아가는 지점의 칸막이
  const box = (x, y, dir, top) => {
    const height = top - y;
    builder.fixed({
      kind: 'box',
      size: [0.45, height, 2.7],
      round: 0.08,
      pos: [x + dir * 0.22, y + height / 2, z],
      mat: 'wood',
      tone: 'walnut',
      e: 0.05,
    });
    builder.fixed({
      kind: 'box',
      size: [0.14, 2.2, 1.9],
      round: 0.04,
      pos: [x - dir * 0.07, top - 1.5, z],
      mat: 'felt',
      look: 'feltRed',
      e: 0.02,
      mu: 0.3,
    });
    for (const sign of [-1, 1])
      builder.fixed({
        kind: 'box',
        size: [5.2, height - 1.2, 0.3],
        round: 0.06,
        pos: [x - dir * 2.6, y + (height - 1.2) / 2, z + sign * 1.17],
        mat: sign > 0 ? 'glassPlate' : 'wood',
        tone: 'walnut',
        e: 0.1,
        mu: 0.12,
      });
  };
  box(ramp2Top[0] - 0.05, ramp2Knee[1] - 0.2, -1, ramp1End[1] + 1.9);
  box(ramp3Top[0] + 0.05, ramp3Knee[1] - 0.2, 1, ramp2End[1] + 1.9);
  builder.mark('zigzag', [(leftX + rightX) / 2, (ramp1Start[1] + ramp3End[1]) / 2, z]);
  return { c1: ramp3End, gateX, pivot, z, xL: leftX, xR: rightX };
}
