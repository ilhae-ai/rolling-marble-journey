// 제7장면: 뉴턴의 요람. 도르래가 마개를 들어 올리면 끝의 공이 내려쳐진다
import { V, Q, rad } from './vec.js';
import { Track } from './track.js';
import { railPair } from './stage1.js';

export function stage7(builder, stage5Out, { h: stopperH = 4.85 } = {}) {
  const { wx, wy, wheelR, bx, by: bucketY, fz: z, hgt } = stage5Out;
  const deck = 23.6,
    radius = 1.1,
    stringLen = 11.5,
    gap = 0.003,
    theta = rad(44);
  const restY = deck + radius + 0.75; // 공이 정지해 있을 때의 중심
  const stopperX = wx - wheelR; // 마개의 위치
  const firstX = stopperX + 0.6 + radius + 0.004 - stringLen * Math.sin(theta); // 마개는 내려치는 쪽(왼쪽)에서 공을 받쳐 둔다
  const pivots = [],
    balls = [];
  for (let i = 0; i < 5; i++) {
    const px = firstX - i * (2 * radius + gap),
      angle = i === 0 ? theta : 0,
      id = `cradle${i}`;
    pivots.push([px, restY + stringLen, z]);
    balls.push(id);
    builder.body(id, {
      pos: [px + stringLen * Math.sin(angle), restY + stringLen * (1 - Math.cos(angle)), z],
      rot: Q.axis([0, 0, 1], angle),
      canSleep: i === 0 ? false : true,
      asleep: i > 0,
      sound: 'steel',
      parts: [
        { kind: 'ball', r: radius, mat: 'steel', look: 'chrome', mu: 0.12, e: 0.6, groups: (0x0002 << 16) | 0x0001 },
      ],
    });
    builder.joint({
      type: 'revolute',
      a: 'world',
      b: id,
      anchorA: pivots[i],
      anchorB: [0, stringLen, 0],
      axis: [0, 0, 1],
    });
  }
  builder.cradles.push({
    balls,
    pivots: pivots.map((pivot) => [pivot[0], pivot[1]]),
    L: stringLen,
    r: radius,
    e: 0.985,
  });

  // --- 마개(실 반대쪽의 추). 위아래로만 움직인다 ---
  // 속이 꽉 찬 황동봉으로 44g. 공을 누르는 마찰(약 5g중)까지 합쳐, 유리구슬 5개로는 움직이지 않고 6개째에 들어 올려진다
  const yHold = restY + stringLen * (1 - Math.cos(theta));
  const stopperY = yHold - 1.1 + stopperH / 2;
  builder.body('stopper', {
    pos: [stopperX, stopperY, z],
    canSleep: false,
    sound: 'brass',
    parts: [{ kind: 'cyl', r: 0.6, h: stopperH, mat: 'brass', mu: 0.1, e: 0.05 }],
  });
  builder.rules.push({ type: 'above', body: 'stopper', value: stopperY + 1.1, flag: 'release' }); // 마개의 아래 끝이 공 중심 높이를 넘어선 순간
  builder.joint({
    type: 'prismatic',
    a: 'world',
    b: 'stopper',
    anchorA: [stopperX, stopperY, z],
    anchorB: [0, 0, 0],
    axis: [0, 1, 0],
    limits: [-0.02, 8],
  });
  builder.rope({
    id: 'thread',
    a: { body: 'bucket', at: [0, hgt / 2 + 2.2, 0] },
    b: { body: 'stopper', at: [0, stopperH / 2 + 0.3, 0] },
    via: [
      [bx, wy, z],
      [stopperX, wy, z],
    ],
    wheel: { x: wx, y: wy, z, r: wheelR },
    slack: 0,
  });

  // --- 튕겨 나가는 베릴륨동 공과, 종으로 향하는 레일 ---
  const hitA = rad(9),
    lastX = pivots[4][0];
  const bxB = lastX - stringLen * Math.sin(hitA) - radius - 0.8,
    byB = restY + stringLen * (1 - Math.cos(hitA));
  const track = new Track({ p: [bxB + 1.4, byB - 0.712, z], yaw: Math.PI, pitch: 0, v0: 95 });
  track
    .line(3.2)
    .turn(-Math.PI / 2, 5.0, 2.5)
    .line(1.6)
    .build();
  railPair(builder, 'railC', track, { ties: 3.2, trim: 0.95 }); // 끝의 공이 크게 흔들려도 닿지 않는 길이
  builder.ball('ballB', {
    pos: [bxB, track.at(1.4).c[1] + 0.003, z],
    r: 0.8,
    mat: 'bronze',
    eddy: 1,
    canSleep: true,
    asleep: true,
  });
  builder.mark('cradle', [(pivots[0][0] + pivots[4][0]) / 2, restY + 2, z]);
  return {
    deck,
    yc: restY,
    z,
    r: radius,
    L: stringLen,
    stopH: stopperH,
    pivots,
    x5: lastX,
    t: track,
    sx: stopperX,
    end: track.at(track.length),
    x1: firstX,
  };
}
