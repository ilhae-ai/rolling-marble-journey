// 장치를 받치는 뼈대와 방·소품. 물리에는 관여하지 않는 "겉모습만 있는" 부품.
// 실제 공작물로 성립하도록, 레일은 기둥에, 실은 가로대에, 반드시 어딘가에 이어져 있다.
import { V, Q, rad, rng } from './vec.js';
import { post } from './stage1.js';
import { BAR } from './stage8.js';

const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];

export function dress(builder, machine) {
  if (!machine.s9ready) return;
  const { s1: stage1Out, s4: stage4Out, s5: stage5Out, s7: stage7Out, s8: stage8Out } = machine;
  const look = (part) => builder.look(part);
  const beam = (size, pos, tone, extra = {}) =>
    look({ kind: 'box', size, pos, round: 0.09, mat: 'wood', tone, ...extra });
  /** 두 점을 잇는 둥근 막대 */
  const rod = (fromPt, toPt, radius = 0.13, mat = 'brass', extra = {}) => {
    const delta = V.sub(toPt, fromPt);
    look({ kind: 'cyl', r: radius, h: V.len(delta), pos: V.lerp(fromPt, toPt, 0.5), rot: Q.yTo(delta), mat, ...extra });
  };
  const nut = (pos, axis, radius = 0.3, height = 0.24, mat = 'brass') =>
    look({ kind: 'cyl', r: radius, h: height, pos: pos, rot: Q.yTo(axis), mat });
  const wire = (pts, radius, mat, id) => look({ kind: 'tube', r: radius, pts: smooth(pts).flat(), mat, id });

  // ================================================================ 제1장면
  // 나선: 중심에 호두나무 둥근 기둥을 세우고, 레일의 침목으로 황동 팔을 뻗는다
  const helixCenter = [-86.85, 0, -12.4];
  look({
    kind: 'lathe',
    profile: [
      0, 0, 5.2, 0, 5.2, 0.9, 4.9, 1.2, 2.0, 1.5, 1.3, 2.1, 0.95, 3.2, 0.95, 46.2, 1.25, 46.6, 1.25, 47.1, 0.9, 47.6, 0,
      47.8,
    ],
    pos: helixCenter,
    mat: 'wood',
    tone: 'walnut',
    grain: 'y',
  });
  stage1Out.tiesA.forEach((tie, i) => {
    const dist = Math.hypot(tie.p[0] - helixCenter[0], tie.p[2] - helixCenter[2]);
    if (dist > 10 || i % 2) return;
    const armRoot = [
        helixCenter[0] + ((tie.p[0] - helixCenter[0]) / dist) * 0.9,
        tie.p[1] - 2.1,
        helixCenter[2] + ((tie.p[2] - helixCenter[2]) / dist) * 0.9,
      ],
      armTip = V.mad(tie.p, tie.n, -0.12);
    rod(armRoot, armTip, 0.11);
    nut(armRoot, V.sub(armTip, armRoot), 0.26, 0.3);
  });
  const under = (tie, x = tie.p[0], z = tie.p[2]) => post(builder, x, z, tie.p[1], { r: 0.17 });
  under(stage1Out.tiesA[0]);
  under(stage1Out.tiesA[2]);
  under(stage1Out.tiesA[stage1Out.tiesA.length - 1]);
  // 출발점의 핀이 내려앉는 통
  const pin = builder.movers[0].from;
  look({ kind: 'cyl', r: 0.34, h: 3.2, pos: [pin[0], pin[1] - 3.3, pin[2]], mat: 'brass' });
  rod([pin[0], pin[1] - 3.6, pin[2]], [stage1Out.tiesA[0].p[0] + 0.1, pin[1] - 3.6, pin[2]], 0.13);

  // 징의 문틀
  const [gongX, gongY, gongZ] = stage1Out.gong,
    hang = 5.2;
  for (const sign of [-1, 1]) {
    beam([1.3, gongY + hang + 1.4, 1.3], [gongX, (gongY + hang + 1.4) / 2, gongZ + sign * 5.6], 'walnut', {
      grain: 'y',
    });
    beam([7.5, 1.0, 2.2], [gongX, 0.5, gongZ + sign * 5.6], 'walnut', { grain: 'x' });
    look({ kind: 'tube', body: 'gong', r: 0.045, pts: [0, 2.95, sign * 1.5, 0, hang, sign * 1.5], mat: 'thread' });
    nut([gongX, gongY + hang, gongZ + sign * 1.5], Z, 0.16, 0.5);
  }
  beam([1.5, 1.5, 14.4], [gongX, gongY + hang + 0.72, gongZ], 'walnut', { grain: 'z' });

  // 하단 레일
  const ties = stage1Out.tiesB;
  for (const i of [0, 2, 3, 4, 5, 6]) under(ties[i]);
  // 루프 양옆: 바깥에서 팔로 받친다
  const side = (tie, dx, dz) => {
    const postPos = [tie.p[0] + dx, tie.p[1], tie.p[2] + dz];
    post(builder, postPos[0], postPos[2], postPos[1] + 0.4, { r: 0.2 });
    rod(tie.p, postPos, 0.12);
    nut(postPos, X, 0.3, 0.5);
  };
  side(ties[12], 1.9, 0.2);
  side(ties[16], -1.9, -0.2);
  const crown = ties[14],
    arch = 17.6;
  look({
    kind: 'tube',
    r: 0.2,
    pts: smooth(
      [
        [-50.6, 0, -21.9],
        [-50.6, 9, -21.9],
        [-47, arch - 1.4, -21.9],
        [-41.3, arch, -21.9],
        [-35.6, arch - 1.4, -21.9],
        [-32, 9, -21.9],
        [-32, 0, -21.9],
      ],
      10,
    ).flat(),
    mat: 'brass',
  });
  for (const x of [-50.6, -32])
    look({
      kind: 'lathe',
      profile: [0, 0, 1.3, 0, 1.3, 0.25, 1.15, 0.38, 0.45, 0.5, 0.25, 1.0],
      pos: [x, 0, -21.9],
      mat: 'brass',
    });
  rod(crown.p, [crown.p[0], arch, -21.9], 0.12);
  for (const i of [20, 21, 22, 24]) if (ties[i]) under(ties[i]);

  // ================================================================ 제4장면의 망루
  const { pivot, xL: leftX } = stage4Out,
    backZ = stage4Out.z - 3.35,
    postXs = [pivot[0], 80.6];
  const top = pivot[1] + 5.2;
  for (const x of postXs) {
    beam([1.6, top, 1.6], [x, top / 2, backZ], 'oak', { grain: 'y' });
    beam([1.6, 1.4, 11], [x, 0.7, backZ + 1.5], 'oak', { grain: 'z' });
  }
  beam([postXs[0] - postXs[1] + 6, 1.4, 1.2], [(postXs[0] + postXs[1]) / 2, 4.6, backZ], 'oak', { grain: 'x' });
  beam([postXs[0] - postXs[1] + 9, 1.4, 1.2], [(postXs[0] + postXs[1]) / 2 + 0.5, top - 1.2, backZ], 'oak', {
    grain: 'x',
  });
  // 홈을 뒤에서 받치는 가로 팔
  for (const ramp of builder.visuals.filter(
    (visual) => visual.kind === 'extrude' && /^ramp/.test(visual.id ?? '') && visual.depth > 12,
  )) {
    const ax = Q.rot(ramp.rot, Z),
      upDir = Q.rot(ramp.rot, Y);
    for (const x of postXs) {
      const along = (x - ramp.pos[0]) / ax[0];
      if (Math.abs(along) > ramp.depth / 2 - 0.4) continue;
      const center = V.mad(ramp.pos, ax, along);
      beam([1.3, 1.0, 1.3], [center[0], center[1] - upDir[1] * 0.7, stage4Out.z - 1.5 - 0.6], 'oak', {
        grain: 'z',
        round: 0.07,
      });
      nut([center[0], center[1] - 0.7, backZ - 0.9], Z, 0.28, 0.25);
    }
  }
  // 저울대의 축받이, 받이 입구, 아래 받침대
  look({
    kind: 'cyl',
    r: 0.16,
    h: 2.4,
    pos: [pivot[0], pivot[1], stage4Out.z - 1.6],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'brass',
  });
  const cupX = builder.marks.cup[0],
    cupY = builder.marks.cup[1] - 1;
  beam([cupX - pivot[0] + 3.4, 1.1, 1.1], [(cupX + pivot[0]) / 2 + 1.7, cupY + 3.3, backZ], 'oak', { grain: 'x' });
  beam([1.1, 1.1, 0.9], [cupX, cupY + 3.3, backZ + 0.62], 'oak', { grain: 'x' });
  beam([cupX - pivot[0] + 1.8, 0.9, 1.0], [(cupX + pivot[0]) / 2 + 0.4, pivot[1] - 3.1, backZ], 'oak', { grain: 'x' });
  beam([1.8, 0.8, 4.2], [cupX, pivot[1] - 3.05, stage4Out.z - 1.7], 'oak', { grain: 'z' });
  // 저울대 받침을 뒤에서 받치는 가로대
  beam([1.0, 0.5, 2.0], [stage4Out.gateX + 2.4, pivot[1] - 0.475, stage4Out.z - 2.26], 'oak', {
    grain: 'x',
    round: 0.06,
  });
  beam([postXs[0] - postXs[1] + 2.6, 0.9, 0.9], [(postXs[0] + postXs[1]) / 2, pivot[1] - 0.475, backZ], 'oak', {
    grain: 'x',
  });

  // ================================================================ 제5장면: 깔때기 받침대
  const funnel = builder.visuals.find((visual) => visual.id === 'funnel'),
    profile = funnel.profile,
    rim = profile[profile.length - 16] ?? 9.6;
  const rimY = Math.max(...profile.filter((_, i) => i % 2)) - 0.5,
    { fx: funnelX, fz: funnelZ } = stage5Out;
  const ring = (radius, y, tubeR, mat = 'brass') => {
    const pts = [];
    for (let i = 0; i <= 72; i++) {
      const angle = (i / 72) * 2 * Math.PI;
      pts.push(funnelX + radius * Math.sin(angle), y, funnelZ + radius * Math.cos(angle));
    }
    look({ kind: 'tube', r: tubeR, pts, mat, closed: true });
  };
  const ringR = 10.15;
  ring(ringR, rimY - 0.4, 0.17);
  for (const legDeg of [70, 205, 325]) {
    const sinA = Math.sin(rad(legDeg)),
      cosA = Math.cos(rad(legDeg)),
      legPos = [funnelX + ringR * sinA, 0, funnelZ + ringR * cosA];
    post(builder, legPos[0], legPos[2], rimY - 0.4, { r: 0.2, foot: 1.2 });
    const y = stage5Out.bottom - 1.1;
    rod([legPos[0], y, legPos[2]], [funnelX + 2.75 * sinA, y, funnelZ + 2.75 * cosA], 0.12);
  }
  void rim;
  ring(2.75, stage5Out.bottom - 1.1, 0.13);
  // 홈통을 받치는 짧은 기둥
  const chute = builder.visuals.find((visual) => visual.id === 'chute'),
    chx = chute.pos[0] - 1.5;
  beam([1.3, chute.pos[1] - 0.7, 1.3], [chx, (chute.pos[1] - 0.7) / 2, funnelZ], 'maple', { grain: 'y' });
  look({
    kind: 'lathe',
    profile: [0, 0, 2.2, 0, 2.2, 0.5, 2.0, 0.7, 0, 0.7],
    pos: [chx, 0, funnelZ],
    mat: 'wood',
    tone: 'walnut',
  });

  // ================================================================ 제6장면: 도르래 탑과 양동이의 실
  const { wx, wy, bx, hgt, R: bucketR, wheelR } = stage5Out,
    towerZ = funnelZ - 5.6;
  beam([1.8, wy + 4.4, 1.8], [wx, (wy + 4.4) / 2, towerZ], 'walnut', { grain: 'y' });
  beam([9, 1.1, 5], [wx, 0.55, towerZ], 'walnut', { grain: 'x' });
  beam([1.5, 1.4, 8.4], [wx, wy + 4.0, towerZ + 3.6], 'walnut', { grain: 'z' });
  for (const sign of [-1, 1])
    look({
      kind: 'box',
      size: [0.9, 5.0, 0.16],
      round: 0.05,
      pos: [wx, wy + 1.4, funnelZ + sign * 0.72],
      mat: 'brass',
    });
  look({ kind: 'cyl', r: 0.2, h: 2.2, pos: [wx, wy, funnelZ], rot: Q.axis(X, Math.PI / 2), mat: 'steel' });
  // 도르래(회전은 실 길이에서 정해진다)
  const spokes = 6,
    wheelPart = (part) => look({ ...part, body: '~wheel' });
  builder.marks.wheel = [wx, wy, funnelZ, wheelR];
  wheelPart({
    kind: 'lathe',
    profile: [
      wheelR - 0.62,
      -0.34,
      wheelR + 0.1,
      -0.4,
      wheelR + 0.16,
      -0.3,
      wheelR - 0.05,
      0,
      wheelR + 0.16,
      0.3,
      wheelR + 0.1,
      0.4,
      wheelR - 0.62,
      0.34,
      wheelR - 0.62,
      -0.34,
    ],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'wood',
    tone: 'cherry',
    grain: 'y',
  });
  wheelPart({ kind: 'cyl', r: 0.55, h: 0.85, rot: Q.axis(X, Math.PI / 2), mat: 'brass' });
  for (let i = 0; i < spokes; i++) {
    const angle = (i / spokes) * 2 * Math.PI,
      dir = [Math.cos(angle), Math.sin(angle), 0];
    wheelPart({
      kind: 'cyl',
      r: 0.13,
      h: wheelR - 1.0,
      pos: V.mul(dir, wheelR / 2 - 0.05),
      rot: Q.yTo(dir),
      mat: 'brass',
    });
  }
  // 양동이 손잡이와, 마개 끝의 고리
  const arc = [];
  for (let i = 0; i <= 20; i++) {
    const angle = (i / 20) * Math.PI;
    arc.push(0, hgt / 2 - 0.3 + Math.sin(angle) * 2.35, -Math.cos(angle) * bucketR);
  }
  look({ kind: 'tube', body: 'bucket', r: 0.075, pts: arc, mat: 'steel' });
  for (const sign of [-1, 1])
    look({
      kind: 'cyl',
      body: 'bucket',
      r: 0.2,
      h: 0.4,
      pos: [0, hgt / 2 - 0.3, sign * bucketR],
      rot: Q.axis(X, Math.PI / 2),
      mat: 'steel',
    });
  const eye = [];
  for (let i = 0; i <= 20; i++) {
    const angle = (i / 20) * 2 * Math.PI;
    eye.push(0.22 * Math.sin(angle), stage7Out.stopH / 2 + 0.24 - 0.24 * Math.cos(angle), 0);
  }
  look({ kind: 'tube', body: 'stopper', r: 0.05, pts: eye, mat: 'brass', closed: true });
  // 마개가 지나는 길
  const stopper = builder.bodies.find((body) => body.id === 'stopper');
  {
    const y = stopper.pos[1] + 1.95;
    look({
      kind: 'lathe',
      profile: [0.66, -0.35, 0.95, -0.35, 0.95, 0.35, 0.66, 0.35, 0.66, -0.35],
      pos: [stopper.pos[0], y, stopper.pos[2]],
      mat: 'brass',
    });
    rod([stopper.pos[0] + 0.55, y, funnelZ - 0.75], [wx - 0.2, y, towerZ + 0.8], 0.16);
  }

  // ================================================================ 제7장면: 다리와 요람의 틀
  const { deck, z, yc: restY, L: stringLen, pivots, r: ballR } = stage7Out,
    bridgeX0 = 23.4,
    bridgeX1 = 50.7;
  beam([bridgeX1 - bridgeX0, 1.1, 8.6], [(bridgeX0 + bridgeX1) / 2, deck - 0.55, z], 'cherry', {
    grain: 'x',
    round: 0.14,
  });
  for (const x of [bridgeX0 + 2.2, bridgeX1 - 7.4]) {
    for (const sign of [-1, 1])
      beam([1.5, deck - 1.1, 1.5], [x, (deck - 1.1) / 2, z + sign * 2.9], 'cherry', { grain: 'y' });
    beam([1.2, 1.1, 5.8], [x, 5.4, z], 'cherry', { grain: 'z' });
    beam([2.4, 0.9, 9.6], [x, 0.45, z], 'walnut', { grain: 'z' });
  }
  beam([bridgeX1 - bridgeX0 - 9.6, 1.0, 1.0], [(bridgeX0 + bridgeX1) / 2 - 2.6, 5.4, z], 'cherry', { grain: 'x' });
  const hangY = restY + stringLen,
    frameHalfW = 3.6,
    fxa = pivots[4][0] - 6.6,
    fxb = bridgeX1 - 0.9;
  for (const sign of [-1, 1]) {
    rod([fxa - 0.8, hangY, z + sign * frameHalfW], [fxb + 0.6, hangY, z + sign * frameHalfW], 0.24);
    for (const x of [fxa, fxb]) {
      rod([x, deck, z + sign * frameHalfW], [x, hangY + 0.7, z + sign * frameHalfW], 0.28);
      look({ kind: 'ball', r: 0.42, pos: [x, hangY + 0.95, z + sign * frameHalfW], mat: 'brass' });
      nut([x, deck + 0.12, z + sign * frameHalfW], Y, 0.7, 0.26);
    }
    for (let i = 0; i < 5; i++) {
      look({
        kind: 'tube',
        body: `cradle${i}`,
        r: 0.03,
        pts: [0, ballR + 0.08, 0, 0, stringLen, sign * frameHalfW],
        mat: 'thread',
      });
      nut([pivots[i][0], hangY, z + sign * frameHalfW], X, 0.33, 0.22);
    }
  }
  for (const x of [fxa, fxb]) rod([x, hangY + 0.35, z - frameHalfW], [x, hangY + 0.35, z + frameHalfW], 0.2);
  for (let i = 0; i < 5; i++)
    look({ kind: 'cyl', body: `cradle${i}`, r: 0.16, h: 0.3, pos: [0, ballR + 0.04, 0], mat: 'steel' });
  // 레일 C 의 다리
  for (const railArc of [1.4, 6.4, 13.2]) {
    const frame = stage7Out.t.at(Math.min(railArc, stage7Out.t.length - 0.6)),
      footPos = V.mad(frame.p, frame.n, -0.6);
    const onBridge = footPos[0] > bridgeX0 && Math.abs(footPos[2] - z) < 4.2;
    if (onBridge) rod([footPos[0], deck, footPos[2]], footPos, 0.13);
    else post(builder, footPos[0], footPos[2], footPos[1], { r: 0.18 });
  }

  // ================================================================ 제8장면: 종, 홈, 실로폰 받침대
  const bell = builder.marks.bell,
    bellPost = [bell[0] + 4.6, 0, bell[2] + 0.2];
  post(builder, bellPost[0], bellPost[2], bell[1] + 5.2, { r: 0.22, foot: 1.4 });
  wire(
    [
      [bellPost[0], bell[1] + 5.0, bellPost[2]],
      [bellPost[0] - 0.4, bell[1] + 6.2, bellPost[2]],
      [bell[0] + 1.6, bell[1] + 6.4, bell[2]],
      [bell[0], bell[1] + 5.2, bell[2]],
      [bell[0], bell[1] + 1.62, bell[2]],
    ],
    0.17,
    'brass',
  );
  nut([bell[0], bell[1] + 1.86, bell[2]], Y, 0.36, 0.3);
  const tray = builder.visuals.find((visual) => visual.id === 'tray');
  for (const sign of [-1, 1]) {
    const legZ = tray.pos[2] + sign * 3.2,
      legY = tray.pos[1] - 0.95 - sign * 3.2 * Math.tan(rad(9));
    beam([1.4, legY, 1.4], [tray.pos[0], legY / 2, legZ], 'maple', { grain: 'y' });
  }
  beam([3.4, 0.9, 10], [tray.pos[0], 0.45, tray.pos[2]], 'walnut', { grain: 'z' });
  // 실로폰: 마디(양끝에서 0.224L)를 2개의 도리 위 펠트로 받친다
  const bars = builder.visuals.filter((visual) => /^bar\d/.test(visual.id ?? ''));
  const firstBar = bars[0],
    lastBar = bars[bars.length - 1],
    half = 0.276 * 8.9;
  const slope = Math.atan2(lastBar.pos[1] - firstBar.pos[1], lastBar.pos[2] - firstBar.pos[2]),
    len = Math.hypot(lastBar.pos[1] - firstBar.pos[1], lastBar.pos[2] - firstBar.pos[2]) + 3.6;
  for (const sign of [-1, 1]) {
    const railX = stage8Out.x + sign * half,
      mid = [railX, (firstBar.pos[1] + lastBar.pos[1]) / 2 - 1.55, (firstBar.pos[2] + lastBar.pos[2]) / 2];
    beam([0.9, 1.5, len], mid, 'walnut', { rot: Q.axis(X, -slope), grain: 'z', round: 0.1 });
    for (const bar of bars) {
      look({
        kind: 'cyl',
        r: 0.3,
        h: 0.62,
        pos: [railX, bar.pos[1] - BAR.t / 2 - 0.3, bar.pos[2]],
        mat: 'felt',
        look: 'feltRed',
      });
      look({
        kind: 'cyl',
        r: 0.15,
        h: 0.1,
        pos: [railX, bar.pos[1] + BAR.t / 2 + 0.03, bar.pos[2]],
        rot: Q.axis(X, bar.tilt ?? 0),
        mat: 'brass',
      });
    }
    for (const frac of [0.12, 0.52, 0.86]) {
      const legZ = firstBar.pos[2] + (lastBar.pos[2] - firstBar.pos[2]) * frac,
        legY = firstBar.pos[1] + (lastBar.pos[1] - firstBar.pos[1]) * frac - 2.3;
      if (legY > 1.2) beam([0.9, legY, 1.1], [railX, legY / 2, legZ], 'walnut', { grain: 'y' });
    }
  }
  for (const frac of [0.12, 0.52]) {
    const tieZ = firstBar.pos[2] + (lastBar.pos[2] - firstBar.pos[2]) * frac;
    beam([half * 2, 0.8, 0.8], [stage8Out.x, 1.6, tieZ], 'walnut', { grain: 'x' });
  }

  // ================================================================ 제9장면: 접시 다리, 전구, 전지, 배선, 두루마리 축
  const bowl = builder.marks.bowl;
  for (const [dx, dz] of [
    [1.7, 1.2],
    [1.7, -1.2],
    [-1.7, 1.2],
    [-1.7, -1.2],
  ])
    look({
      kind: 'lathe',
      profile: [0, 0, 0.42, 0, 0.42, 0.14, 0.3, 0.3, 0.42, 0.48, 0.42, 0.62, 0, 0.62],
      pos: [bowl[0] + dx, 0, bowl[2] + dz],
      mat: 'ceramic',
      tone: 'white',
    });
  const lamp = [32.4, 0, 3.4];
  builder.marks.bulb = [lamp[0], 11.6, lamp[2]];
  look({
    kind: 'lathe',
    profile: [0, 0, 3.7, 0, 3.7, 1.0, 3.45, 1.35, 2.2, 1.6, 1.0, 2.0, 0.62, 2.8, 0.55, 5.6, 0.62, 5.8, 0, 5.8],
    pos: lamp,
    mat: 'wood',
    tone: 'walnut',
    grain: 'y',
  });
  look({
    kind: 'lathe',
    profile: [0, 5.6, 1.15, 5.6, 1.35, 5.8, 1.35, 7.3, 1.5, 7.4, 1.5, 7.7, 1.2, 7.85, 0, 7.85],
    pos: lamp,
    mat: 'brass',
  });
  look({ kind: 'cyl', r: 0.16, h: 0.9, pos: [lamp[0] + 1.6, 6.5, lamp[2]], rot: Q.axis(Z, Math.PI / 2), mat: 'brass' });
  look({ kind: 'bulb', pos: [lamp[0], 7.7, lamp[2]], mat: 'bulb', id: 'bulb' });
  const cell = [40.6, 0, 6.2];
  beam([4.4, 0.8, 9.0], [cell[0], 0.4, cell[2]], 'beech', { grain: 'z' });
  for (const sign of [-1, 1]) beam([4.4, 2.4, 0.6], [cell[0], 1.7, cell[2] + sign * 4.1], 'beech', { grain: 'x' });
  look({
    kind: 'cyl',
    r: 1.55,
    h: 6.4,
    bevel: 0.12,
    pos: [cell[0], 2.45, cell[2]],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'cell',
  });
  look({
    kind: 'cyl',
    r: 1.57,
    h: 1.5,
    bevel: 0.1,
    pos: [cell[0], 2.45, cell[2] + 2.5],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'copper',
  });
  look({
    kind: 'cyl',
    r: 0.55,
    h: 0.6,
    pos: [cell[0], 2.45, cell[2] + 3.5],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'brass',
  });
  const cordR = 0.11;
  wire(
    [
      [bowl[0] + 2.9, 1.9, bowl[2] - 2.2],
      [bowl[0] + 4.6, 0.7, bowl[2] - 3.6],
      [bowl[0] + 6.0, cordR, bowl[2] - 6.5],
      [bowl[0] + 6.8, cordR, bowl[2] - 12],
      [bowl[0] + 9.0, cordR, bowl[2] - 16.5],
      [lamp[0] - 1.6, 0.5, lamp[2] + 3.6],
      [lamp[0] - 0.5, 1.5, lamp[2] + 2.5],
    ],
    cordR,
    'cord',
  );
  wire(
    [
      [lamp[0] + 2.6, 1.2, lamp[2] + 1.4],
      [lamp[0] + 4.2, 0.3, lamp[2] + 2.2],
      [lamp[0] + 5.6, cordR, lamp[2] + 1.4],
      [cell[0] - 1.6, cordR, cell[2] - 5.2],
      [cell[0], 1.0, cell[2] - 4.9],
      [cell[0], 2.3, cell[2] - 4.3],
    ],
    cordR,
    'cord',
  );
  wire(
    [
      [cell[0], 2.3, cell[2] + 4.3],
      [cell[0], 1.0, cell[2] + 5.0],
      [cell[0] - 1.8, cordR, cell[2] + 6.2],
      [cell[0] - 7, cordR, cell[2] + 7.6],
      [bowl[0] + 9.8, cordR, bowl[2] - 9.0],
      [bowl[0] + 2.4, cordR, bowl[2] - 6.6],
      [bowl[0] - 2.6, 0.5, bowl[2] - 4.6],
      [bowl[0] - 2.9, 1.9, bowl[2] - 2.2],
    ],
    cordR,
    'cord',
  );
  const scroll = machine.scroll,
    scrollW = scroll.w;
  look({
    kind: 'cyl',
    r: 0.42,
    h: scrollW + 2.2,
    pos: [scroll.x, scroll.y, scroll.z],
    rot: Q.axis(Z, Math.PI / 2),
    mat: 'wood',
    tone: 'walnut',
    grain: 'y',
  });
  // 떨어져 내려가는 쪽의 축(양끝에 축머리). 자세는 풀린 길이에서 정해진다
  look({
    kind: 'cyl',
    body: '~roll',
    r: scroll.core - 0.06,
    h: scrollW + 1.0,
    rot: Q.axis(Z, Math.PI / 2),
    mat: 'wood',
    tone: 'walnut',
    grain: 'y',
  });
  for (const sign of [-1, 1])
    look({
      kind: 'lathe',
      body: '~roll',
      profile: [0, 0, 0.5, 0, 0.62, 0.12, 0.62, 0.62, 0.7, 0.72, 0.7, 0.86, 0.55, 0.98, 0, 1.02],
      pos: [sign * (scrollW / 2 + 0.12), 0, 0],
      rot: Q.axis(Z, (-sign * Math.PI) / 2),
      mat: 'wood',
      look: 'lacquerRed',
    });
  for (const sign of [-1, 1]) {
    look({ kind: 'ball', r: 0.62, pos: [scroll.x + sign * (scrollW / 2 + 1.25), scroll.y, scroll.z], mat: 'brass' });
    look({
      kind: 'box',
      size: [0.55, 0.9, scroll.z - (z + 4.3) + 0.9],
      round: 0.08,
      pos: [scroll.x + sign * (scrollW / 2 + 0.55), scroll.y + 0.75, (scroll.z + z + 4.3) / 2 + 0.1],
      mat: 'wood',
      tone: 'walnut',
      grain: 'z',
    });
  }

  props(builder, machine, { look, beam, rod, wire });
  room(builder, machine, { look, beam, rod, wire });
}

/** 통과점을 부드럽게 잇는다(Catmull-Rom) */
export function smooth(pts, steps = 8) {
  const out = [],
    count = pts.length;
  for (let i = 0; i < count - 1; i++) {
    const prev = pts[Math.max(0, i - 1)],
      cur = pts[i],
      next = pts[i + 1],
      after = pts[Math.min(count - 1, i + 2)];
    for (let j = 0; j < steps; j++) {
      const t = j / steps,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1, 2].map(
          (axis) =>
            0.5 *
            (2 * cur[axis] +
              (next[axis] - prev[axis]) * t +
              (2 * prev[axis] - 5 * cur[axis] + 4 * next[axis] - after[axis]) * t2 +
              (3 * cur[axis] - prev[axis] - 3 * next[axis] + after[axis]) * t3),
        ),
      );
    }
  }
  out.push(pts[count - 1]);
  return out;
}

// ------------------------------------------------------------------ 책상 위의 소품
function props(builder, machine, { look, beam }) {
  // 머그컵
  const mug = [-101, 0, 22];
  look({
    kind: 'lathe',
    profile: [0, 0, 3.0, 0, 3.4, 0.25, 3.75, 1.2, 3.9, 4, 3.85, 8.4, 3.75, 8.6, 3.6, 8.5, 3.5, 4, 3.3, 1.2, 0, 0.8],
    pos: mug,
    mat: 'ceramic',
    tone: 'celadon',
  });
  const handle = [];
  for (let i = 0; i <= 20; i++) {
    const angle = -1.35 + (i / 20) * 2.7;
    handle.push(3.6 + 2.5 * Math.cos(angle), 4.4 + 2.6 * Math.sin(angle), 0);
  }
  look({ kind: 'tube', r: 0.48, pts: handle, pos: mug, rot: Q.axis(Y, -0.7), mat: 'ceramic', tone: 'celadon' });
  look({ kind: 'cyl', r: 3.52, h: 0.1, pos: [mug[0], 6.2, mug[2]], mat: 'coffee' });
  // 스케치북, 자, 연필
  const bookPos = [-82, 0, 26],
    bookRot = Q.axis(Y, 0.24);
  look({
    kind: 'box',
    size: [21, 0.3, 14.8],
    round: 0.08,
    pos: [bookPos[0], 0.15, bookPos[2]],
    rot: bookRot,
    mat: 'cloth',
    tone: 'indigo',
  });
  look({
    kind: 'box',
    size: [20.4, 0.9, 14.4],
    round: 0.05,
    pos: V.add([bookPos[0], 0.75, bookPos[2]], Q.rot(bookRot, [0.1, 0, 0])),
    rot: bookRot,
    mat: 'paper',
  });
  look({
    kind: 'box',
    size: [19.9, 0.03, 13.9],
    round: 0.01,
    pos: V.add([bookPos[0], 1.215, bookPos[2]], Q.rot(bookRot, [0.2, 0, 0.1])),
    rot: bookRot,
    mat: 'plan',
    id: 'sketch',
  });
  pencil(look, [-79, 1.62, 28.5], Q.mul(Q.axis(Y, 0.62), Q.axis(X, 0)), 15.5, 'ochre');
  pencil(look, [-66.5, 0.37, 34.6], Q.axis(Y, -0.12), 13.5, 'teal');
  look({
    kind: 'box',
    size: [22, 0.22, 2.6],
    round: 0.03,
    pos: [-86, 0.11, 37.2],
    rot: Q.axis(Y, 0.03),
    mat: 'wood',
    tone: 'maple',
    grain: 'x',
    id: 'ruler',
  });
  // 남은 도미노 상자
  const boxPos = [-104.5, 0, 34],
    boxRot = Q.axis(Y, 0.1),
    box = (size, offset, extra) =>
      look({
        kind: 'box',
        size,
        round: 0.08,
        pos: V.add(boxPos, Q.rot(boxRot, offset)),
        rot: boxRot,
        mat: 'wood',
        tone: 'beech',
        ...extra,
      });
  box([12, 0.6, 8.4], [0, 0.3, 0]);
  for (const sign of [-1, 1]) {
    box([12, 3.4, 0.5], [0, 1.9, sign * 3.95], { grain: 'x' });
    box([0.5, 3.4, 7.4], [sign * 5.75, 1.9, 0], { grain: 'z' });
  }
  const rand = rng(77);
  for (let i = 0; i < 9; i++)
    look({
      kind: 'box',
      size: [0.78, 4.8, 2.4],
      round: 0.09,
      pos: V.add(boxPos, Q.rot(boxRot, [-4.4 + i * 1.02, 2.95 + rand() * 0.1, (rand() - 0.5) * 0.5])),
      rot: Q.mul(boxRot, Q.axis(Z, (i === 8 ? -0.5 : -0.06) + rand() * 0.04)),
      mat: 'wood',
      tone: 'paint',
      hue: rand(),
      grain: 'y',
    });
  // 여분의 유리구슬을 담은 작은 접시
  const dish = [62, 0, 27];
  look({
    kind: 'lathe',
    profile: [0, 0, 2.4, 0, 2.6, 0.3, 4.6, 1.7, 4.9, 2.0, 4.75, 2.1, 4.4, 1.95, 2.4, 0.6, 0, 0.45],
    pos: dish,
    mat: 'ceramic',
    tone: 'white',
  });
  [
    [-1.5, 0.3, 1],
    [0.9, 1.3, 3],
    [1.2, -1.1, 0],
    [-0.7, -1.4, 5],
  ].forEach(([dx, dz, colorIdx]) => {
    const dist = Math.hypot(dx, dz);
    look({
      kind: 'ball',
      r: 0.8,
      pos: [dish[0] + dx, 0.62 + 0.8 + dist * dist * 0.045, dish[2] + dz],
      mat: 'glass',
      look: ['cobalt', 'amber', 'emerald', 'ruby', 'ice', 'violet'][colorIdx],
      id: 'spare',
    });
  });
  // 오른쪽 앞에, 쓰고 남은 나무토막과 황동 나사
  look({
    kind: 'box',
    size: [5.4, 1.6, 3.0],
    round: 0.1,
    pos: [84, 0.8, 30],
    rot: Q.axis(Y, 0.5),
    mat: 'wood',
    tone: 'cherry',
    grain: 'x',
  });
  look({
    kind: 'box',
    size: [4.2, 1.6, 2.2],
    round: 0.1,
    pos: [84.4, 2.4, 29.8],
    rot: Q.axis(Y, -0.3),
    mat: 'wood',
    tone: 'ash',
    grain: 'x',
  });
  for (const [x, z, yaw] of [
    [74, 33.5, 0.4],
    [76.2, 34.6, 2.0],
    [73.2, 35.6, 1.1],
  ]) {
    look({
      kind: 'cyl',
      r: 0.17,
      h: 1.9,
      pos: [x, 0.33, z],
      rot: Q.mul(Q.axis(Y, yaw), Q.axis(Z, Math.PI / 2 + 0.08)),
      mat: 'brass',
    });
    look({
      kind: 'cyl',
      r: 0.36,
      h: 0.2,
      pos: V.add([x, 0.4, z], Q.rot(Q.axis(Y, yaw), [-1.0, 0, 0])),
      rot: Q.mul(Q.axis(Y, yaw), Q.axis(Z, Math.PI / 2 + 0.08)),
      mat: 'brass',
    });
  }
  void beam;
}

function pencil(look, pos, rot, len, tone) {
  const hex = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * 2 * Math.PI + Math.PI / 6;
    hex.push(0.37 * Math.cos(angle), 0.37 * Math.sin(angle));
  }
  const axisRot = Q.mul(rot, Q.axis(Y, Math.PI / 2)),
    pointAt = (offset) => V.add(pos, Q.rot(axisRot, [0, 0, offset]));
  look({ kind: 'extrude', pts: hex, depth: len, pos, rot: axisRot, bevel: 0.03, mat: 'lacquer', tone });
  look({
    kind: 'lathe',
    profile: [0.36, 0, 0.11, 1.7],
    pos: pointAt(len / 2),
    rot: Q.mul(axisRot, Q.axis(X, Math.PI / 2)),
    mat: 'wood',
    tone: 'maple',
    grain: 'y',
  });
  look({
    kind: 'lathe',
    profile: [0.11, 0, 0, 0.45],
    pos: pointAt(len / 2 + 1.7),
    rot: Q.mul(axisRot, Q.axis(X, Math.PI / 2)),
    mat: 'rubber',
  });
}

// ------------------------------------------------------------------ 방
export const ROOM = {
  x0: -190,
  x1: 230,
  y0: -74,
  y1: 176,
  z0: -150,
  z1: 230,
  win: { z0: -112, z1: 48, y0: 14, y1: 158 },
};

function room(builder, machine, { look, wire }) {
  const { x0: minX, x1: maxX, y0: minY, y1: maxY, z0: minZ, z1: maxZ, win } = ROOM,
    roomStyle = { room: 1, round: 0.3 },
    rand = rng(4242);
  const box = (size, pos, mat, extra) => look({ kind: 'box', size, pos, mat, ...roomStyle, ...extra });
  const wood = (size, pos, tone, extra) => box(size, pos, 'wood', { tone, ...extra });
  const roomW = maxX - minX,
    roomH = maxY - minY,
    roomD = maxZ - minZ,
    midX = (minX + maxX) / 2,
    midY = (minY + maxY) / 2,
    midZ = (minZ + maxZ) / 2,
    wallThick = 12;
  // 바닥·천장·벽
  box([roomW + 2 * wallThick, wallThick, roomD + 2 * wallThick], [midX, minY - wallThick / 2, midZ], 'floor', {
    grain: 'x',
  });
  box([roomW + 2 * wallThick, wallThick, roomD + 2 * wallThick], [midX, maxY + wallThick / 2, midZ], 'plaster', {
    tone: 'ceiling',
  });
  box([roomW + 2 * wallThick, roomH, wallThick], [midX, midY, minZ - wallThick / 2], 'plaster');
  box([roomW + 2 * wallThick, roomH, wallThick], [midX, midY, maxZ + wallThick / 2], 'plaster');
  box([wallThick, roomH, roomD], [maxX + wallThick / 2, midY, midZ], 'plaster');
  // 창이 있는 왼쪽 벽
  const wx = minX - wallThick / 2;
  box([wallThick, win.y0 - minY, roomD], [wx, (win.y0 + minY) / 2, midZ], 'plaster');
  box([wallThick, maxY - win.y1, roomD], [wx, (maxY + win.y1) / 2, midZ], 'plaster');
  box([wallThick, win.y1 - win.y0, win.z0 - minZ], [wx, (win.y0 + win.y1) / 2, (minZ + win.z0) / 2], 'plaster');
  box([wallThick, win.y1 - win.y0, maxZ - win.z1], [wx, (win.y0 + win.y1) / 2, (maxZ + win.z1) / 2], 'plaster');
  const winH = win.y1 - win.y0,
    winW = win.z1 - win.z0,
    winMidY = (win.y0 + win.y1) / 2,
    winMidZ = (win.z0 + win.z1) / 2,
    frameStyle = { tone: 'white', round: 0.4 };
  for (const sign of [-1, 1]) {
    box([7, winH, 5], [wx + 2, winMidY, winMidZ + sign * (winW / 2 - 2.5)], 'enamel', frameStyle);
    box([7, 5, winW], [wx + 2, winMidY + sign * (winH / 2 - 2.5), winMidZ], 'enamel', frameStyle);
  }
  for (const frac of [1 / 3, 2 / 3]) box([5, winH, 3.6], [wx + 2, winMidY, win.z0 + winW * frac], 'enamel', frameStyle);
  box([5, 3.2, winW], [wx + 2, win.y0 + winH * 0.62, winMidZ], 'enamel', frameStyle);
  wood([20, 3, winW + 14], [minX + 5, win.y0 - 1.5, winMidZ], 'oak', { grain: 'z', round: 0.6 });
  look({
    kind: 'box',
    size: [1, winH + 60, winW + 80],
    pos: [minX - 34, winMidY + 10, winMidZ],
    mat: 'sky',
    room: 1,
    id: 'sky',
    round: 0.1,
  });
  // 얇은 리넨 커튼
  for (const [curtainZ, width, phase] of [
    [win.z0 - 8, 30, 0],
    [win.z1 + 6, 34, 2],
  ])
    look({
      kind: 'curtain',
      room: 1,
      pos: [minX + 7, win.y0 - 34, curtainZ],
      size: [width, winH + 52],
      phase: phase,
      mat: 'linen',
    });
  look({
    kind: 'cyl',
    r: 0.9,
    h: winW + 84,
    pos: [minX + 7, win.y1 + 18.5, winMidZ],
    rot: Q.axis(X, Math.PI / 2),
    mat: 'brass',
    room: 1,
  });
  // 걸레받이
  wood([roomW, 9, 1.6], [midX, minY + 4.5, minZ + 0.8], 'white', { mat: 'enamel' });
  wood([1.6, 9, roomD], [maxX - 0.8, minY + 4.5, midZ], 'white', { mat: 'enamel' });

  // 책상 다리와 막판
  for (const signX of [-1, 1])
    for (const signZ of [-1, 1])
      wood([6.4, 70.4, 6.4], [signX * 109, minY + 35.2, signZ * 34], 'walnut', { grain: 'y' });
  for (const sign of [-1, 1]) {
    wood([212, 8, 2.4], [0, -7.6, sign * 35], 'walnut', { grain: 'x' });
    wood([2.4, 8, 62], [sign * 110, -7.6, 0], 'walnut', { grain: 'z' });
  }

  // 안쪽 벽가의 장식장
  const sideboard = { x: -6, w: 236, z: minZ + 21, d: 38, top: -6 };
  wood([sideboard.w, 3.2, sideboard.d], [sideboard.x, sideboard.top - 1.6, sideboard.z], 'oak', {
    grain: 'x',
    round: 0.5,
  });
  wood([sideboard.w - 6, 58, sideboard.d - 4], [sideboard.x, sideboard.top - 32.4, sideboard.z - 1], 'oak', {
    grain: 'x',
  });
  for (let i = 0; i < 5; i++) {
    const doorW = (sideboard.w - 10) / 5;
    wood(
      [doorW - 1.2, 54, 1.8],
      [
        sideboard.x - sideboard.w / 2 + 5 + doorW * (i + 0.5),
        sideboard.top - 32.4,
        sideboard.z + sideboard.d / 2 - 2.4,
      ],
      'oak',
      {
        grain: 'x',
      },
    );
    look({
      kind: 'ball',
      r: 1.5,
      pos: [
        sideboard.x - sideboard.w / 2 + 5 + doorW * (i + 0.5) + (i % 2 ? -1 : 1) * (doorW / 2 - 6),
        sideboard.top - 26,
        sideboard.z + sideboard.d / 2 + 0.4,
      ],
      mat: 'brass',
      room: 1,
    });
  }
  // 책
  const books = (x, z, count, lean) => {
    let cursor = x;
    for (let i = 0; i < count; i++) {
      const width = 2 + rand() * 3.4,
        height = 19 + rand() * 9,
        depth = 14 + rand() * 5,
        leanAngle = lean && i === count - 1 ? 0.24 : 0,
        tone = Math.floor(rand() * 6),
        y = sideboard.top;
      const rot = Q.axis(Z, leanAngle),
        center = [cursor + width / 2 + (leanAngle ? height * 0.12 : 0), y + height / 2 + (leanAngle ? 0.3 : 0), z];
      look({
        kind: 'box',
        size: [width, height, depth],
        round: 0.35,
        pos: center,
        rot: rot,
        mat: 'book',
        step: tone,
        room: 1,
      });
      look({
        kind: 'box',
        size: [width - 0.7, height - 0.5, depth - 0.4],
        round: 0.1,
        pos: V.add(center, Q.rot(rot, [0, 0.35, -0.45])),
        rot: rot,
        mat: 'paper',
        room: 1,
      });
      cursor += width + 0.15 + (leanAngle ? 6 : 0);
    }
    return cursor;
  };
  books(-96, sideboard.z, 9, true);
  books(44, sideboard.z - 2, 11, false);
  for (let i = 0, y = sideboard.top; i < 4; i++) {
    const height = 2.4 + rand() * 2;
    look({
      kind: 'box',
      size: [27 - i * 2, height, 19 - i],
      round: 0.35,
      pos: [92 + rand() * 2, y + height / 2, sideboard.z],
      rot: Q.axis(Y, (rand() - 0.5) * 0.25),
      mat: 'book',
      step: (i * 2 + 1) % 6,
      room: 1,
    });
    y += height;
  }
  // 꽃병과 나뭇가지, 화분
  look({
    kind: 'lathe',
    room: 1,
    profile: [
      0, 0, 5.5, 0, 6.4, 0.8, 9.4, 8, 9.8, 13, 7.8, 19, 4.2, 23, 3.6, 26, 4.4, 28.6, 4.0, 28.8, 3.2, 26, 3.2, 20, 0, 18,
    ],
    pos: [-36, sideboard.top, sideboard.z + 1],
    mat: 'ceramic',
    tone: 'celadon',
  });
  const twig = (startPt, dir, count, len, seed) => {
    const twigRand = rng(seed),
      pts = [startPt];
    let heading = V.norm(dir);
    for (let i = 0; i < count; i++) {
      heading = V.norm(V.add(heading, [(twigRand() - 0.5) * 0.5, (twigRand() - 0.3) * 0.35, (twigRand() - 0.5) * 0.4]));
      pts.push(V.mad(pts[pts.length - 1], heading, len));
    }
    look({ kind: 'tube', r: 0.42, pts: smooth(pts, 4).flat(), mat: 'bark', room: 1 });
    return pts;
  };
  const leafs = (pts, seed, size, perSeg) => {
    const leafRand = rng(seed);
    for (let i = 2; i < pts.length; i++)
      for (let j = 0; j < perSeg; j++) {
        const angle = leafRand() * 6.28,
          upTilt = 0.2 + leafRand() * 0.9,
          dir = V.norm([Math.cos(angle), upTilt, Math.sin(angle) * 0.8 + 0.35]);
        look({
          kind: 'leaf',
          room: 1,
          pos: V.lerp(pts[i - 1], pts[i], leafRand()),
          dir: dir,
          size: size * (0.7 + leafRand() * 0.6),
          mat: 'leaf',
        });
      }
  };
  for (const [dir, seed] of [
    [[-0.45, 1, 0.1], 5],
    [[0.35, 1, 0.2], 8],
    [[0.05, 1, -0.1], 13],
  ])
    leafs(twig([-36, sideboard.top + 20, sideboard.z + 1], dir, 7, 6.2, seed), seed * 3, 6.4, 3);
  const pot = [18, sideboard.top, sideboard.z + 3];
  look({
    kind: 'lathe',
    room: 1,
    profile: [0, 0, 6.4, 0, 6.8, 0.6, 8.8, 12.4, 9.8, 12.6, 9.8, 15.4, 9.2, 15.6, 8.6, 15, 8.4, 13.6, 0, 13.4],
    pos: pot,
    mat: 'terracotta',
  });
  {
    const bladeRand = rng(9);
    for (let i = 0; i < 26; i++) {
      const angle = bladeRand() * 6.28,
        tilt = 0.25 + bladeRand() * 1.0,
        len = 16 + bladeRand() * 18,
        basePt = [pot[0] + Math.cos(angle) * 2, pot[1] + 13, pot[2] + Math.sin(angle) * 2],
        dir = V.norm([Math.cos(angle) * Math.sin(tilt), Math.cos(tilt), Math.sin(angle) * Math.sin(tilt)]);
      look({ kind: 'leaf', room: 1, pos: basePt, dir: dir, size: len, blade: 1, mat: 'leaf' });
    }
  }

  // 벽의 액자. 가운데는 이 장치의 설계도
  const frame = (x, y, width, height, mat, step, tone = 'walnut') => {
    const frameW = 2.4,
      z = minZ + 1.6;
    for (const sign of [-1, 1]) {
      wood([width + 2 * frameW, frameW, 2.8], [x, y + sign * (height / 2 + frameW / 2), z], tone, { grain: 'x' });
      wood([frameW, height, 2.8], [x + sign * (width / 2 + frameW / 2), y, z], tone, { grain: 'y' });
    }
    look({
      kind: 'box',
      size: [width, height, 1.2],
      round: 0.05,
      pos: [x, y, z - 0.6],
      mat,
      step,
      room: 1,
      id: `frame${step}`,
    });
  };
  frame(6, 62, 104, 52, 'blueprint', 0);
  frame(-104, 60, 44, 58, 'print', 1, 'oak');
  frame(104, 64, 40, 40, 'print', 2, 'oak');
  // 오른쪽 안의 책장과 뒤쪽의 문(광낸 금속에 비치는 반사용)
  for (let i = 0; i < 5; i++) wood([30, 3, 120], [maxX - 15, minY + 30 + i * 44, 70], 'oak', { grain: 'z' });
  for (const sign of [-1, 1]) wood([30, 200, 3], [maxX - 15, minY + 100, 70 + sign * 60], 'oak', { grain: 'y' });
  for (let i = 0; i < 4; i++) {
    let cursor = 14;
    while (cursor < 118) {
      const width = 6 + rand() * 12,
        height = 22 + rand() * 12;
      look({
        kind: 'box',
        size: [20, height, width],
        round: 0.4,
        pos: [maxX - 16, minY + 31.5 + i * 44 + height / 2, cursor + width / 2],
        mat: 'book',
        step: Math.floor(rand() * 6),
        room: 1,
      });
      cursor += width + 0.4 + (rand() < 0.15 ? 9 : 0);
    }
  }
  box([92, 208, 4], [-70, minY + 104, maxZ - 1], 'enamel', { tone: 'sage', round: 0.6 });
  box([72, 82, 2], [-70, minY + 154, maxZ - 3.4], 'enamel', { tone: 'sage', round: 1 });
  box([72, 84, 2], [-70, minY + 60, maxZ - 3.4], 'enamel', { tone: 'sage', round: 1 });
  look({ kind: 'cyl', r: 95, h: 1.2, pos: [30, minY + 0.6, 110], mat: 'rug', room: 1, bevel: 0.5 });
  void machine;
  void wire;
}
