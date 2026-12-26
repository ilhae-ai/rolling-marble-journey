// 겉모습뿐인 부품(기둥·소품·방)에 충돌체를 붙인다.
//
// 본편의 장치는 서로 닿는 곳에만 충돌체가 있다. 원하는 곳에 공을 떨어뜨릴 수 있게 하려면,
// 선반도 머그컵도 철사도, 보이는 모든 것이 단단해야 한다.
// 형태 기술(world.visuals)로부터 그리는 모양과 같은 치수의 입체를 만들어, 재질과 장소별로 삼각형 메시로 묶는다.
// 1700 개의 부품을 따로따로 두면, 아무것도 닿지 않아도 한 스텝의 계산이 4 배로 늘어난다.
// 그렇다고 한 장으로 합치면 책상 위의 공이 방 안 모든 부품과 비교되므로, 장소로도 나눈다.
import { Q, V } from '../machine/vec.js';
import { ROOM } from '../machine/dress.js';

/** 재질 → [소리 종류, 마찰, 반발] */
const WOOD = ['wood', 0.4, 0.3],
  METAL = ['metal', 0.3, 0.45],
  CLAY = ['ceramic', 0.25, 0.5],
  PAGE = ['book', 0.45, 0.12],
  SOFT = ['felt', 0.6, 0.08],
  PANE = ['pane', 0.25, 0.4],
  HOUSE = ['floor', 0.4, 0.35],
  WALL = ['wall', 0.6, 0.25];
const FEEL = {
  wood: WOOD,
  lacquer: WOOD,
  bark: WOOD,
  brass: METAL,
  nickel: METAL,
  steel: METAL,
  copper: METAL,
  cell: METAL,
  ceramic: CLAY,
  terracotta: CLAY,
  glass: ['glass', 0.25, 0.5],
  glassPlate: PANE,
  bulb: PANE,
  paper: PAGE,
  plan: PAGE,
  blueprint: PAGE,
  print: PAGE,
  book: PAGE,
  cloth: PAGE,
  felt: SOFT,
  thread: SOFT,
  cord: SOFT,
  rubber: SOFT,
  rug: ['rug', 0.8, 0.05],
  floor: HOUSE,
  enamel: HOUSE,
  plaster: WALL,
};
const SKIP = /^(sky|linen|leaf|coffee)$/; // 하늘, 커튼, 잎. 커피는 액체라서 공이 가라앉는다
export const BULB = [
  0, 0.12, 1.2, 0.12, 1.22, 0.7, 1.45, 1.4, 2.05, 2.3, 2.55, 3.3, 2.68, 4.1, 2.5, 5.0, 1.95, 5.85, 1.1, 6.42, 0.4, 6.6,
  0, 6.86,
];

/** 꺾은선을 어긋남이 tol 이하가 되는 만큼 솎아낸다(Douglas–Peucker) */
export function thin(pts, tol) {
  const count = pts.length / 3,
    keep = new Uint8Array(count),
    pointAt = (i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]],
    stack = [[0, count - 1]];
  keep[0] = keep[count - 1] = 1;
  while (stack.length) {
    const [first, last] = stack.pop();
    if (last - first < 2) continue;
    const start = pointAt(first),
      chord = V.sub(pointAt(last), start),
      chordSq = V.dot(chord, chord);
    let far = tol * tol,
      farthest = -1;
    for (let i = first + 1; i < last; i++) {
      const rel = V.sub(pointAt(i), start),
        along = chordSq > 1e-9 ? Math.min(1, Math.max(0, V.dot(rel, chord) / chordSq)) : 0,
        off = V.sub(rel, V.mul(chord, along)),
        distSq = V.dot(off, off);
      if (distSq > far) {
        far = distSq;
        farthest = i;
      }
    }
    if (farthest > 0) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  const out = [];
  for (let i = 0; i < count; i++) if (keep[i]) out.push(pointAt(i));
  return out;
}

// ------------------------------------------------------------------ 형태 → 닫힌 삼각형 메시
/** 단면 [반지름, 높이, …] 을 y 축 둘레로 돌린다 */
export function spin(profile, segs) {
  const count = profile.length / 2,
    points = [],
    tris = [];
  for (let j = 0; j < segs; j++) {
    const angle = (j / segs) * 2 * Math.PI,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let i = 0; i < count; i++) points.push([profile[i * 2] * sin, profile[i * 2 + 1], profile[i * 2] * cos]);
  }
  for (let j = 0; j < segs; j++) {
    const nextRing = ((j + 1) % segs) * count,
      ring = j * count;
    for (let i = 0; i + 1 < count; i++) {
      if (profile[i * 2] > 1e-6) tris.push([ring + i, nextRing + i, nextRing + i + 1]);
      if (profile[i * 2 + 2] > 1e-6) tris.push([ring + i, nextRing + i + 1, ring + i + 1]);
    }
  }
  return { P: points, T: tris };
}
const box = ([width, height, depth]) => {
  const points = [];
  for (const x of [-1, 1])
    for (const y of [-1, 1]) for (const z of [-1, 1]) points.push([(x * width) / 2, (y * height) / 2, (z * depth) / 2]);
  return {
    P: points,
    T: [
      [0, 1, 3],
      [0, 3, 2],
      [4, 6, 7],
      [4, 7, 5],
      [0, 4, 5],
      [0, 5, 1],
      [2, 3, 7],
      [2, 7, 6],
      [0, 2, 6],
      [0, 6, 4],
      [1, 5, 7],
      [1, 7, 3],
    ],
  };
};
const cyl = (radius, height, segs) =>
  spin([0, -height / 2, radius, -height / 2, radius, height / 2, 0, height / 2], segs);
const ball = (radius) => {
  const profile = [],
    steps = radius > 1 ? 14 : 8;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI;
    profile.push(i % steps ? radius * Math.sin(angle) : 0, -radius * Math.cos(angle));
  }
  return spin(profile, steps * 2);
};
const prism = (pts, depth) => {
  const count = pts.length / 2,
    points = [],
    tris = [];
  for (const side of [-1, 1])
    for (let i = 0; i < count; i++) points.push([pts[i * 2], pts[i * 2 + 1], (side * depth) / 2]);
  for (let i = 1; i + 1 < count; i++) tris.push([0, i + 1, i], [count, count + i, count + i + 1]);
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    tris.push([i, j, count + j], [i, count + j, count + i]);
  }
  return { P: points, T: tris };
};

/** visual 1 개 → 로컬 좌표의 메시(여러 개일 수도 있다) */
function pieces(visual) {
  const max = (profile) => Math.max(...profile.filter((_, i) => i % 2 === 0));
  switch (visual.kind) {
    case 'box':
      return [box(visual.size)];
    case 'ball':
      return [ball(visual.r)];
    case 'cyl':
      return [cyl(visual.r, visual.h, visual.r > 1.2 ? 28 : visual.r > 0.4 ? 14 : 8)];
    case 'bulb':
      return [spin(BULB, 24)];
    case 'prism':
    case 'extrude':
      return [prism(visual.pts, visual.depth)];
    case 'lathe':
      return [spin(visual.profile, max(visual.profile) > 3 ? 40 : max(visual.profile) > 1 ? 22 : 12)];
    case 'tube': {
      const path = thin(
          visual.closed ? [...visual.pts, ...visual.pts.slice(0, 3)] : visual.pts,
          Math.max(0.03, visual.r * 0.25),
        ),
        out = [];
      for (let i = 0; i + 1 < path.length; i++) {
        const dir = V.sub(path[i + 1], path[i]),
          len = V.len(dir);
        if (len < 1e-4) continue;
        const quat = Q.yTo(dir),
          center = V.lerp(path[i], path[i + 1], 0.5),
          mesh = cyl(visual.r, len + visual.r * 0.6, visual.r > 0.3 ? 10 : 6);
        mesh.P = mesh.P.map((point) => V.add(center, Q.rot(quat, point)));
        out.push(mesh);
      }
      return out;
    }
    default:
      return [];
  }
}
/** 삼각형과 상자(중심이 원점, 절반 치수 h)가 겹치는가. 삼각형을 상자의 6 면으로 잘라, 무언가 남으면 겹친 것 */
function cuts(tri, half) {
  let poly = tri;
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [1, -1]) {
      const out = [],
        distOf = (point) => sign * point[axis] - half[axis];
      for (let i = 0; i < poly.length; i++) {
        const cur = poly[i],
          next = poly[(i + 1) % poly.length],
          curDist = distOf(cur),
          nextDist = distOf(next);
        if (curDist <= 0) out.push(cur);
        if ((curDist < 0 && nextDist > 0) || (curDist > 0 && nextDist < 0))
          out.push(V.lerp(cur, next, curDist / (curDist - nextDist)));
      }
      poly = out;
      if (!poly.length) return false;
    }
  return true;
}
/** 점과 삼각형의 거리 */
function away(point, [cornerA, cornerB, cornerC]) {
  const normal = V.norm(V.cross(V.sub(cornerB, cornerA), V.sub(cornerC, cornerA))),
    planeDist = V.dot(V.sub(point, cornerA), normal),
    foot = V.sub(point, V.mul(normal, planeDist));
  let inside = true,
    best = Infinity;
  for (const [edgeStart, edgeEnd] of [
    [cornerA, cornerB],
    [cornerB, cornerC],
    [cornerC, cornerA],
  ]) {
    const edge = V.sub(edgeEnd, edgeStart),
      toFoot = V.sub(foot, edgeStart);
    if (V.dot(V.cross(edge, toFoot), normal) < 0) inside = false;
    const along = Math.min(1, Math.max(0, V.dot(toFoot, edge) / (V.dot(edge, edge) || 1)));
    best = Math.min(best, V.len(V.sub(point, V.mad(edgeStart, edge, along))));
  }
  return inside ? Math.abs(planeDist) : best;
}
/** 세워 둔 시점에 장치의 움직이는 물체에 닿아 있는 부품인가 */
function clash(mesh, pos, rot, loose) {
  let boxMin = [1e9, 1e9, 1e9],
    boxMax = [-1e9, -1e9, -1e9];
  const worldPts = mesh.P.map((point) => {
    const placed = V.add(pos ?? [0, 0, 0], rot ? Q.rot(rot, point) : point);
    for (let axis = 0; axis < 3; axis++) {
      boxMin[axis] = Math.min(boxMin[axis], placed[axis]);
      boxMax[axis] = Math.max(boxMax[axis], placed[axis]);
    }
    return placed;
  });
  for (const body of loose) {
    if ([0, 1, 2].some((axis) => boxMin[axis] > body.p[axis] + body.far || boxMax[axis] < body.p[axis] - body.far))
      continue;
    const localPts = body.half
      ? worldPts.map((point) => Q.rot([-body.q[0], -body.q[1], -body.q[2], body.q[3]], V.sub(point, body.p)))
      : worldPts;
    for (const [i, j, k] of mesh.T) {
      const tri = [localPts[i], localPts[j], localPts[k]];
      if (body.half ? cuts(tri, body.half) : away(body.p, tri) < body.r) return true;
    }
  }
  return false;
}
/** 둘러싼 부피의 부호. 음수면 면이 뒤집혀 있다 */
const volume = ({ P: points, T: tris }) =>
  tris.reduce((sum, [ia, ib, ic]) => sum + V.dot(points[ia], V.cross(points[ib], points[ic])), 0);

class Sheet {
  constructor([sound, friction, bounce]) {
    Object.assign(this, { shape: 'mesh', sound, mu: friction, e: bounce, verts: [], tris: [], pos: [0, 0, 0] });
  }
  add(mesh, pos, rot) {
    const base = this.verts.length / 3,
      flip = volume(mesh) < 0;
    for (const point of mesh.P) {
      const placed = V.add(pos ?? [0, 0, 0], rot ? Q.rot(rot, point) : point);
      this.verts.push(placed[0], placed[1], placed[2]);
    }
    for (const [ia, ib, ic] of mesh.T)
      flip ? this.tris.push(base + ia, base + ic, base + ib) : this.tris.push(base + ia, base + ib, base + ic);
  }
}

/** 재질과 장소(CELL cm 정사각)별 메시 묶음 */
const CELL = 34;
class Atlas {
  constructor() {
    this.m = new Map();
  }
  add(feel, mesh, pos = [0, 0, 0], rot, room = 0) {
    let boxMin = [1e9, 1e9, 1e9],
      boxMax = [-1e9, -1e9, -1e9];
    for (const point of mesh.P) {
      const turned = rot ? Q.rot(rot, point) : point;
      for (let axis = 0; axis < 3; axis++) {
        boxMin[axis] = Math.min(boxMin[axis], turned[axis] + pos[axis]);
        boxMax[axis] = Math.max(boxMax[axis], turned[axis] + pos[axis]);
      }
    }
    const big = Math.max(boxMax[0] - boxMin[0], boxMax[2] - boxMin[2]) > CELL * 1.6,
      cell = big
        ? `큰${this.m.size}`
        : [0, 2].map((axis) => Math.floor((boxMin[axis] + boxMax[axis]) / 2 / CELL)).join(),
      key = `${feel}|${room}|${cell}`; // 긴 물체는 하나씩
    if (!this.m.has(key)) this.m.set(key, new Sheet(feel));
    this.m.get(key).add(mesh, pos, rot);
  }
  list() {
    return [...this.m.values()];
  }
}

const at = (part) =>
  `${(part.pos ?? [0, 0, 0]).map((x) => x.toFixed(3))}|${(part.rot ?? [0, 0, 0, 1]).map((x) => (x || 0).toFixed(4))}`;

/**
 * 장치의 충돌체가 아직 없는, 움직이지 않는 부품 전부의 입체.
 *   look … 추가한 공과, 고정되어 있지 않은 물체에 부딪히게 한다
 *   kiss … 그중 세워 둔 시점에 장치의 움직이는 물체에 닿아 있는 것(첫 번째 패가 기대는 레일 끝 등).
 *          그리는 모양은 충돌체보다 아주 조금 굵어서, 단단하게 하면 패가 밀려 움직이기 시작한다. 그래서 추가한 공에만 부딪히게 한다
 *   rail … 철사 레일·깔때기·접시. 공끼리의 계산에서는 곡면 그대로 풀고 있으므로, 공에게는 보이지 않게 하고 상자와 가리키는 광선에만 맞게 한다
 *   tip  … 레일 중 세워 둔 시점에 패에 닿아 있는 끝. 가리키는 광선에만 맞게 한다
 * movable 은 어디에도 고정되어 있지 않은 장치 부품
 */
export function buildSolids(world, movable = []) {
  const loose = movable.map((body) => {
    const col = body.colliders[0],
      half = col.shape === 'box' ? col.size.map((x) => x / 2 + 0.012) : null,
      radius = (col.r ?? 0) + 0.012;
    return { p: body.pos, q: body.rot ?? Q.id, half, r: radius, far: half ? V.len(half) : radius };
  });
  const have = new Set(world.bodies[0].colliders.map(at)),
    rails = new Set(world.wires.map((wire) => wire.id)),
    look = new Atlas(),
    kiss = new Atlas(),
    rail = new Atlas(),
    tip = new Atlas(),
    walls = [];
  for (const visual of world.visuals) {
    if (
      visual.body !== undefined ||
      visual.kind === 'bowl' ||
      visual.kind === 'revolve' ||
      visual.kind === 'bell' ||
      SKIP.test(visual.mat)
    )
      continue; // 종은 공으로서 이미 들어 있다
    if (rails.has(visual.id)) {
      for (const mesh of pieces(visual))
        (clash(
          mesh,
          visual.pos,
          visual.rot,
          loose.filter((body) => body.half),
        )
          ? tip
          : rail
        ).add(METAL, mesh, visual.pos, visual.rot);
      continue;
    }
    if (have.has(at(visual))) continue;
    const feel = FEEL[visual.mat];
    if (!feel) continue;
    if (visual.room && /^(floor|plaster)$/.test(visual.mat)) {
      walls.push({
        shape: 'box',
        size: visual.size,
        pos: visual.pos,
        rot: visual.rot,
        sound: feel[0],
        mu: feel[1],
        e: feel[2],
      });
      continue;
    } // 바닥과 벽은 크므로 상자 그대로
    for (const mesh of pieces(visual))
      (clash(mesh, visual.pos, visual.rot, loose) ? kiss : look).add(feel, mesh, visual.pos, visual.rot, visual.room);
  }
  const win = ROOM.win;
  walls.push({
    shape: 'box',
    size: [4, win.y1 - win.y0, win.z1 - win.z0],
    pos: [ROOM.x0 - 6, (win.y0 + win.y1) / 2, (win.z0 + win.z1) / 2],
    sound: PANE[0],
    mu: PANE[1],
    e: PANE[2],
  }); // 창문 유리(깨끗이 닦여 있어 눈에는 보이지 않는다)
  const wheel = world.ropes[0].wheel;
  look.add(WOOD, cyl(wheel.r + 0.16, 0.8, 28), [wheel.x, wheel.y, wheel.z], Q.axis([1, 0, 0], Math.PI / 2)); // 도르래
  const shells = world.revolves.map((revolve) => {
    const count = revolve.profile.length / 2,
      step = Math.max(1, Math.floor(count / 24)),
      profile = [];
    for (let i = 0; i < count; i += step) profile.push(revolve.profile[i * 2], revolve.profile[i * 2 + 1]);
    profile.push(revolve.profile[count * 2 - 2], revolve.profile[count * 2 - 1]);
    const sheet = new Sheet([revolve.id === 'bowl' ? 'copper' : 'funnel', 0.25, 0.25]);
    sheet.add(spin(profile, 40), [revolve.x, 0, revolve.z]);
    return sheet;
  });
  return { look: [...walls, ...look.list()], kiss: kiss.list(), rail: [...rail.list(), ...shells], tip: tip.list() };
}
