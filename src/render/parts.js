// 부품 하나하나를 입체로 만들어 정지물·움직이는 것·방·유리로 분류한다
import { Writer, TAU, norm, cross } from './geometry.js';
import { materialOf, TABLE, NAMES } from './materials.js';
import { MAX } from '../live/kinds.js';

const DENSITY = { desk: 9, machine: 11, prop: 9, room: 1.6, wall: 0.8 };
const longest = (size) => (size[0] >= size[1] && size[0] >= size[2] ? 'x' : size[1] >= size[2] ? 'y' : 'z');

export function bodyIndex(world) {
  const map = new Map([[undefined, 0]]);
  let next = 1;
  for (const body of world.bodies) if (body.type !== 'fixed') map.set(body.id, next++);
  map.set('~wheel', next++);
  map.set('~roll', next++);
  map.set('~world', next++); // 도르래, 두루마리 축, 움직이지 않는 기준점
  for (let i = 0; i < MAX; i++) map.set(`~ball${i}`, next++); // 만지며 놀기에서 추가하는 공의 자리
  map.count = next;
  return map;
}

export function buildParts(world) {
  const stat = new Writer(1 << 18),
    dyn = new Writer(1 << 17),
    idx = bodyIndex(world);
  for (const vis of world.visuals) {
    const [mat, tint] = materialOf(vis),
      cls = TABLE[NAMES[mat]].cls,
      moving = vis.body !== undefined,
      writer = moving ? dyn : stat;
    if (vis.kind === 'bulb') continue; // 전구는 따로 만든다
    const kindOf =
      cls === 0
        ? 'wood'
        : cls === 1
          ? 'metal'
          : cls === 4
            ? vis.kind === 'ball'
              ? 'glass'
              : 'pane'
            : cls === 3
              ? 'sky'
              : 'plain';
    const grain =
      vis.grain ??
      (vis.kind === 'box' ? longest(vis.size) : vis.kind === 'extrude' || vis.kind === 'prism' ? 'z' : 'y');
    const density = vis.room
      ? /plaster|floor|sky/.test(vis.mat)
        ? DENSITY.wall
        : DENSITY.room
      : vis.mat === 'desk'
        ? DENSITY.desk
        : DENSITY.machine;
    writer.begin({
      pos: vis.pos,
      rot: vis.rot,
      mat,
      tint,
      group: `${vis.room ? 'room' : 'main'}:${kindOf}`,
      body: idx.get(vis.body),
      grain,
      density,
    });
    const from = writer.n;
    shape(writer, vis);
    if (/^(plan|blueprint|print)$/.test(vis.mat)) unit(writer, from, vis); // 그림은 면 전체에 꽉 차게 붙인다
  }
  return { stat, dyn, idx };
}

/** 재질 좌표를 상자의 끝에서 끝까지가 0〜1 이 되도록 바꾼다 */
function unit(writer, from, vis) {
  const [x, y, z, qw] = vis.rot ?? [0, 0, 0, 1],
    ax = [
      [1 - 2 * (y * y + z * z), 2 * (x * y + z * qw), 2 * (x * z - y * qw)],
      [2 * (x * y - z * qw), 1 - 2 * (x * x + z * z), 2 * (y * z + x * qw)],
      [2 * (x * z + y * qw), 2 * (y * z - x * qw), 1 - 2 * (x * x + y * y)],
    ];
  for (let i = from; i < writer.n; i++)
    for (let axis = 0; axis < 3; axis++) {
      let proj = 0;
      for (let comp = 0; comp < 3; comp++) proj += (writer.P[i * 3 + comp] - vis.pos[comp]) * ax[axis][comp];
      writer.O[i * 3 + axis] = proj / vis.size[axis] + 0.5;
    }
}

function shape(writer, vis) {
  switch (vis.kind) {
    case 'box':
      return writer.box(
        vis.size,
        vis.round ?? 0.05,
        vis.room ? 1 : vis.tone === 'paint' || vis.tone === 'grow' ? 3 : 2,
      );
    case 'cyl':
      return writer.cyl(vis.r, vis.h, {
        bevel: vis.bevel ?? Math.min(0.08, vis.r * 0.3),
        segs: Math.max(14, Math.min(96, Math.ceil(16 + vis.r * 14))),
      });
    case 'lathe':
      return writer.lathe(
        vis.profile,
        vis.room
          ? 112
          : Math.max(20, Math.min(96, Math.ceil(20 + Math.max(...vis.profile.filter((_, i) => i % 2 === 0)) * 16))),
      );
    case 'tube':
      return writer.tube(vis.pts, vis.r, { closed: vis.closed, segs: vis.r > 0.09 ? 12 : vis.r > 0.05 ? 9 : 6 });
    case 'ball': {
      const big = !vis.room && (vis.mat === 'glass' || vis.r > 0.7);
      return writer.ball(vis.r, big ? 80 : 32, big ? 48 : 18);
    }
    case 'extrude':
    case 'prism':
      return writer.extrude(vis.pts, vis.depth, vis.bevel ?? 0.06);
    case 'revolve':
      return writer.shell(vis.profile, vis.r, 176);
    case 'bowl':
      return bowl(writer, vis);
    // 공이 부딪히는 곳(반지름 2.1cm 의 구면)에 가장자리가 겹치는 작은 종
    case 'bell':
      return writer.shell(
        [
          1.8, -1.1, 1.69, -0.9, 1.6, -0.62, 1.545, -0.3, 1.5, 0.05, 1.43, 0.45, 1.29, 0.85, 1.06, 1.2, 0.74, 1.47,
          0.38, 1.62, 0, 1.66,
        ].map((x, i) => (i % 2 ? x : Math.max(0, x - 0.05))),
        0.06,
        96,
      );
    case 'bucket': {
      const radius = vis.r + 0.07,
        half = vis.h / 2,
        rim = [];
      for (let i = 0; i <= 8; i++) {
        const angle = -Math.PI / 2 + (i / 8) * Math.PI * 1.5;
        rim.push(radius + 0.04 + 0.13 * Math.cos(angle), half - 0.05 + 0.13 * Math.sin(angle));
      }
      return writer.lathe(
        [
          0,
          -half + 0.42,
          radius - 0.17,
          -half + 0.42,
          radius - 0.15,
          -half,
          radius - 0.05,
          -half,
          radius,
          -half + 0.05,
          radius,
          -half + 1.0,
          radius + 0.07,
          -half + 1.1,
          radius,
          -half + 1.2,
          radius,
          half - 1.3,
          radius + 0.07,
          half - 1.2,
          radius,
          half - 1.1,
          radius,
          half - 0.2,
          ...rim,
          radius - 0.14,
          half - 0.1,
          radius - 0.14,
          -half + 0.5,
          0,
          -half + 0.5,
        ],
        96,
        { sharp: 0.9 },
      );
    }
    case 'curtain': {
      const [width, height] = vis.size,
        surface = (u, vFrac) => {
          const damp = 1 - vFrac * 0.25,
            x = (u - 0.5) * width;
          return [Math.sin(u * 24 + vis.phase) * 2.6 * damp + Math.sin(u * 9 + vis.phase * 2) * 1.6, height * vFrac, x];
        };
      return writer.sheet(60, 6, surface, width, height);
    }
    case 'leaf':
      return leaf(writer, vis);
    default:
      throw new Error(`정의되지 않은 형태: ${vis.kind}`);
  }
}

/** 둘로 갈라진 구리 접시. 갈라진 틈의 면도 막는다 */
function bowl(writer, vis) {
  const { profile, r: thickness, gap } = vis,
    halfGap = gap / 2,
    count = profile.length / 2;
  for (const sign of [-1, 1]) {
    // y 축 둘레의 반 바퀴를 갈라진 틈 폭만큼 바깥으로 민다. 중심에 가까울수록 어긋남이 남으므로, x 를 줄여 끝을 맞춘다
    const before = writer.n,
      rimRadius = profile[(count - 1) * 2];
    writer.shell(profile, thickness, 96, { a0: sign > 0 ? 0 : Math.PI, a1: sign > 0 ? Math.PI : TAU });
    for (let i = before; i < writer.n; i++) {
      const dx = writer.P[i * 3] - vis.pos[0];
      writer.P[i * 3] = vis.pos[0] + sign * (halfGap + Math.abs(dx) * (1 - halfGap / rimRadius));
    }
    // 갈라진 틈을 따라 난 절단면
    writer.openChart(2 * rimRadius, 0.4);
    const rows = [];
    for (let i = -(count - 1); i <= count - 1; i++) {
      const idx = Math.abs(i),
        z = Math.sign(i) * profile[idx * 2],
        y = profile[idx * 2 + 1];
      rows.push([
        writer.vert(sign * halfGap, y - thickness, z, -sign, 0, 0, z + rimRadius, 0),
        writer.vert(sign * halfGap, y + thickness, z, -sign, 0, 0, z + rimRadius, 0.12),
      ]);
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      const [lo0, hi0] = rows[i],
        [lo1, hi1] = rows[i + 1];
      if (sign > 0) writer.quad(lo0, lo1, hi1, hi0);
      else writer.quad(lo0, hi0, hi1, lo1);
    }
  }
}

function leaf(writer, vis) {
  const dir = norm(vis.dir),
    side = norm(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])),
    up = cross(side, dir),
    len = vis.size,
    halfWidth = vis.blade ? len * 0.055 : len * 0.24,
    sag = vis.blade ? 0.42 : 0.18;
  writer.sheet(
    4,
    vis.blade ? 10 : 7,
    (u, along) => {
      const across = (u - 0.5) * 2,
        wide =
          halfWidth *
          (vis.blade
            ? Math.pow(1 - along, 0.6) * Math.min(1, 0.45 + along * 3)
            : Math.pow(Math.sin(Math.PI * Math.pow(along, 0.8)), 0.9)),
        reach = len * along,
        lift = Math.abs(across) * wide * 0.35;
      return [0, 1, 2].map(
        (axis) =>
          dir[axis] * reach +
          side[axis] * across * wide +
          up[axis] * lift -
          (axis === 1 ? sag * len * along * along : 0),
      );
    },
    halfWidth * 2,
    len,
  );
}
