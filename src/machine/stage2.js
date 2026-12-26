// 제2장면: 계단을 달려 내려와 책상을 한 바퀴 도는 도미노
import { V, Q, rad, rng } from './vec.js';

/** 평면 위의 경로. 직선과 원호를 이어 등간격으로 점을 뽑아낸다 */
export class PlanPath {
  constructor(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.s = 0;
    this.pts = [[x, z, yaw, 0]];
  }
  #adv(stepLen, dyaw) {
    this.yaw += dyaw / 2;
    this.x += Math.cos(this.yaw) * stepLen;
    this.z += Math.sin(this.yaw) * stepLen;
    this.yaw += dyaw / 2;
    this.s += stepLen;
    this.pts.push([this.x, this.z, this.yaw, this.s]);
  }
  line(len) {
    const count = Math.ceil(len / 0.05);
    for (let i = 0; i < count; i++) this.#adv(len / count, 0);
    return this;
  }
  turn(angle, radius) {
    const arcLen = Math.abs(angle) * radius,
      count = Math.ceil(arcLen / 0.05);
    for (let i = 0; i < count; i++) this.#adv(arcLen / count, angle / count);
    return this;
  }
  at(arc) {
    const count = this.pts.length;
    let low = 0,
      high = count - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (this.pts[mid][3] <= arc) low = mid;
      else high = mid;
    }
    const fromPt = this.pts[low],
      toPt = this.pts[high],
      frac = Math.min(1, Math.max(0, (arc - fromPt[3]) / (toPt[3] - fromPt[3] || 1)));
    return {
      x: fromPt[0] + (toPt[0] - fromPt[0]) * frac,
      z: fromPt[1] + (toPt[1] - fromPt[1]) * frac,
      yaw: fromPt[2] + (toPt[2] - fromPt[2]) * frac,
    };
  }
}

export const DOMINO = [0.78, 4.8, 2.4]; // 두께·높이·너비

export function domino(builder, id, { x, y, z, yaw, size = DOMINO, look, density = 0.68, ...rest }) {
  return builder.body(id, {
    pos: [x, y + size[1] / 2 + 0.0005, z],
    rot: Q.axis([0, 1, 0], -yaw),
    asleep: true,
    freeze: true,
    parts: [
      {
        kind: 'box',
        size,
        round: Math.min(0.09, size[0] * 0.12),
        mat: 'wood',
        density,
        mu: 0.32,
        e: 0.12,
        sound: size[1] > 5 ? 'block' : 'domino',
        ...look,
      },
    ],
    ...rest,
  });
}

export function stage2(builder, stage1Out) {
  const rand = rng(2718);
  const [hitX, , hitZ] = stage1Out.hit.c;
  const top = stage1Out.deckY;
  const list = [];

  // --- 첫 번째 패는 조금 무겁게. 쇠구슬의 기세를 거의 다 받아 쓰러진다 ---
  const big = [1.15, 7.0, 3.4];
  const firstX = hitX + 0.8 + big[0] / 2 + 0.05;
  domino(builder, 'dom0', { x: firstX, y: top, z: hitZ, yaw: 0, size: big, look: { tone: 'paint', hue: 0 } });
  list.push('dom0');
  builder.mark('firstDomino', [firstX, top + 4, hitZ]);

  // --- 대 위에서 90도 꺾어, 앞쪽을 향해 계단을 내려간다 ---
  const deckPath = new PlanPath(firstX + 3.1, hitZ, 0)
    .line(0.6)
    .turn(Math.PI / 2, 5.4)
    .line(1.6);
  const deck = [];
  for (let arc = 0; arc <= deckPath.s + 0.01; arc += 2.15) deck.push(deckPath.at(arc));
  const last = deck[deck.length - 1];
  const steps = 8,
    rise = top / steps,
    tread = 2.7;
  const stairX = last.x,
    stairZ0 = last.z + 1.35; // 대의 앞쪽 가장자리
  const spots = [];
  deck.forEach((spot) => spots.push({ ...spot, y: top }));
  for (let i = 1; i < steps; i++)
    spots.push({ x: stairX, y: top - rise * i, z: stairZ0 + tread * (i - 0.5), yaw: Math.PI / 2 });

  // --- 책상 위: 왼쪽으로 물결을 그리며 나아가고, 되돌아 앞쪽을 오른쪽으로 가로지른다 ---
  const stairEndZ = stairZ0 + tread * (steps - 1);
  const groundPath = new PlanPath(stairX, stairEndZ + 1.2, Math.PI / 2).line(0.8).turn(Math.PI / 2, 6.0);
  groundPath.line(6);
  for (const [angle, radius] of [
    [rad(38), 11],
    [rad(-76), 11],
    [rad(76), 11],
    [rad(-76), 11],
    [rad(38), 11],
  ])
    groundPath.turn(angle, radius);
  const leftZ = groundPath.z,
    back = 31;
  groundPath.line(3).turn(-Math.PI, (back - leftZ) / 2);
  // 앞쪽을 오른쪽으로 달려, 책상 가운데 쪽으로 붙은 뒤 "자라나는 도미노"로 잇는다
  groundPath.line(19 - groundPath.x).turn(rad(-42), 15);
  const zEnd = 6.5,
    drop = 15 * (1 - Math.cos(rad(42)));
  groundPath
    .line((groundPath.z - zEnd - drop) / Math.sin(rad(42)))
    .turn(rad(42), 15)
    .line(1);
  const spacing = 2.2,
    count = Math.round(groundPath.s / spacing);
  for (let i = 0; i <= count; i++) {
    const spot = groundPath.at((i * groundPath.s) / count);
    spots.push({ ...spot, y: 0 });
  }

  spots.forEach((spot, i) => {
    const j = (amount) => (rand() - 0.5) * amount; // 손으로 늘어놓은 듯한 약간의 어긋남
    const id = `dom${i + 1}`;
    domino(builder, id, {
      x: spot.x + j(0.05),
      y: spot.y,
      z: spot.z + j(0.05),
      yaw: spot.yaw + j(0.03),
      look: { tone: 'paint', hue: (i + 1) / spots.length },
    });
    list.push(id);
  });

  // --- 대와 계단(수종이 다른 각재를 높이순으로 늘어놓는다) ---
  const deckLeftX = firstX - 1.2,
    dz0 = hitZ - 3.2,
    dz1 = stairZ0;
  builder.fixed({
    kind: 'box',
    size: [stairX + 3.2 - deckLeftX, top, dz1 - dz0],
    round: 0.16,
    pos: [(deckLeftX + stairX + 3.2) / 2, top / 2, (dz0 + dz1) / 2],
    mat: 'wood',
    tone: 'oak',
    grain: 'y',
    id: 'deck',
  });
  for (let i = 1; i < steps; i++) {
    const height = top - rise * i;
    builder.fixed({
      kind: 'box',
      size: [6.4, height, tread - 0.03],
      round: 0.12,
      pos: [stairX, height / 2, stairZ0 + tread * (i - 0.5)],
      mat: 'wood',
      tone: ['walnut', 'cherry', 'oak', 'beech', 'maple', 'ash', 'birch'][i - 1],
      grain: 'y',
    });
  }
  builder.mark('stairs', [stairX, top / 2, (stairZ0 + stairEndZ) / 2]);
  builder.mark('uturn', [groundPath.at(0).x - 60, 2, (leftZ + back) / 2]);
  const endPt = groundPath.at(groundPath.s);
  return { list, end: { x: endPt.x, z: endPt.z }, stairX, zb: stairEndZ, count: list.length };
}
