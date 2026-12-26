// 제5·6장면: 구리 깔때기(중력 우물)와, 구슬의 무게로 움직이는 도르래
import { V, Q, rad } from './vec.js';
import { groove, hopper } from './stage4.js';

/** 깔때기의 단면. y = -k/ρ 로 해 두면, 구르는 공의 궤적은 태양 주위를 도는 행성과 같은 모양이 된다 */
export function funnelProfile({ rim = 9.6, hole = 2.05, k: wellStrength = 10, top = 0 }) {
  const heightAt = (radial) => -wellStrength / radial + (radial > 7 ? 2.6 * ((radial - 7) / 2.6) ** 3 : 0),
    rimHeight = heightAt(rim),
    pts = [];
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps,
      radial = hole + (rim - hole) * frac ** 1.7;
    pts.push(radial, top + heightAt(radial) - rimHeight);
  }
  const holeY = pts[1];
  // 아래는 짧은 목, 위는 바깥으로 말린 테두리
  const neck = [];
  for (let i = 3; i >= 1; i--) neck.push(hole - 0.02 * i, holeY - i * 0.2);
  const lip = [];
  for (let i = 1; i <= 7; i++) {
    const angle = (i / 7) * Math.PI * 0.9;
    lip.push(rim + 0.35 * Math.sin(angle), top + 0.35 * (1 - Math.cos(angle)) * -0.35 + 0.12 * Math.sin(angle));
  }
  return { profile: [...neck, ...pts, ...lip], bottom: holeY - 0.6 };
}

export function stage5(builder, stage4Out, land, { crr = 0.01 } = {}) {
  const funnelX = land.funnelX,
    rho = 7.9,
    funnelZ = stage4Out.z - rho,
    top = stage4Out.c1[1] - 0.15;
  const { profile, bottom } = funnelProfile({ top });
  builder.revolves.push({ id: 'funnel', x: funnelX, z: funnelZ, r: 0.06, profile, mu: 0.22, e: 0.25, crr });
  builder.look({ kind: 'revolve', profile, r: 0.06, pos: [funnelX, 0, funnelZ], mat: 'copper', id: 'funnel' });
  builder.mark('funnel', [funnelX, top - 3, funnelZ]);

  // --- 목 아래의 물받이 홈통. 구슬을 왼쪽 양동이로 흘려 보낸다 ---
  // 천장 없는 큰 V자 홈이라, 한꺼번에 몇 개가 떨어져도 구슬이 아치를 이루지 않는다.
  // 기울기는 3.5°로 완만하게 한다. 구슬의 옆 방향 기세가 그대로 양동이를 흔들기 때문
  const bx = funnelX - 13.4,
    grade = Math.tan(rad(3.5)),
    chuteY = bottom - 5.15,
    line = (x) => chuteY + (x - funnelX + 1.75) * grade;
  hopper(builder, funnelX, bottom - 1.75, funnelZ, 1.75, 2.5, 1.6, 0.3); // 구멍에서 튀어나온 구슬의 옆 방향 기세를 죽이는 받이 상자
  const chuteStart = [funnelX + 2.0, line(funnelX + 2.0), funnelZ],
    chuteEnd = [bx + 1.9, line(bx + 1.9), funnelZ];
  groove(builder, chuteStart, chuteEnd, { w: 4.5, h: 0.7, g: 1.9, d: 1.9, tone: 'maple', id: 'chute' });
  builder.fixed({
    kind: 'box',
    size: [0.35, 2.9, 4.5],
    round: 0.06,
    pos: [chuteStart[0] + 0.02, chuteStart[1] + 0.75, funnelZ],
    mat: 'wood',
    tone: 'maple',
    e: 0.05,
  });

  // --- 도르래와 양동이 ---
  // 두께 0.3mm 양철(밀도 7.3)로 약 19g. 충돌체는 빠른 구슬이 뚫고 지나가지 않도록 바깥쪽으로 두껍게 잡는다
  const bucketR = 2.6,
    hgt = 4.4,
    wallN = 14,
    bucketTop = chuteEnd[1] - 1.05,
    skin = 0.03 * 7.3;
  const bucketY = bucketTop - hgt / 2,
    wallThick = 0.4,
    floor = 0.5,
    parts = [];
  for (let i = 0; i < wallN; i++) {
    const angle = (i / wallN) * 2 * Math.PI,
      midR = bucketR - 0.07 + wallThick / 2,
      panelWidth = 2 * midR * Math.tan(Math.PI / wallN) + 0.02;
    parts.push({
      kind: 'box',
      size: [panelWidth, hgt, wallThick],
      pos: [midR * Math.sin(angle), 0, midR * Math.cos(angle)],
      rot: Q.axis([0, 1, 0], angle),
      mat: 'brass',
      density: (skin * bucketR) / (midR * wallThick),
      visible: false,
      mu: 0.2,
      e: 0.1,
      sound: 'tin',
    });
  }
  parts.push({
    kind: 'cyl',
    r: bucketR,
    h: floor,
    pos: [0, (floor - hgt) / 2, 0],
    mat: 'brass',
    density: skin / floor,
    visible: false,
    mu: 0.3,
    e: 0.05,
    sound: 'tin',
  });
  parts.push({ kind: 'bucket', r: bucketR, h: hgt, mat: 'tin', phys: false });
  builder.body('bucket', {
    pos: [bx, bucketY, funnelZ],
    canSleep: false,
    parts,
    sound: 'tin',
    angDamp: 1.2,
    linDamp: 0.15,
  });

  const wheelR = 2.7,
    wx = bx - wheelR,
    wy = 41;
  builder.mark('pulley', [wx, wy, funnelZ]);
  builder.mark('bucket', [bx, bucketY, funnelZ]);
  return { fx: funnelX, fz: funnelZ, bx, by: bucketY, wx, wy, wheelR, bucketTop, hgt, R: bucketR, bottom, top };
}
