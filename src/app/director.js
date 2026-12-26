// 카메라 연출. 기록해 둔 궤적을 미리 읽어, 끊기지 않는 하나의 경로를 만든다.
//
// 요소마다 "무엇을, 어느 쪽에서, 어느 정도 크기로 볼지"만 정해 두고,
// 그 사이는 시간의 앞뒤 양방향으로 평활화해 잇는다. 앞일을 알고 있으므로, 공이 움직이기 조금 전부터 카메라도 움직일 수 있다.

import { ROOM } from '../machine/dress.js';

const HZ = 60,
  PRE = 3.2,
  POST = 3; // 본편 앞뒤에 더하는 시간(초)
const DEG = Math.PI / 180;

/** t: 초  on: 따라갈 대상(생략하면 at 에 고정)  at: 고정점, 또는 따라가는 대상에서의 어긋남
 *  az/el: 보는 쪽의 방위와 높이(도. 0 = 정면)  w/h: 화면에 담고 싶은 폭과 높이(cm)  f: 조리개(렌즈 구경 cm)  v: 화각
 *  T: 세로 화면일 때만 바꿔 끼우는 값(세로 화면은 가로가 좁고 세로가 길어서, 내려다보며 깊이 방향으로 화면을 채운다) */
const KEYS = [
  {
    t: -3.2,
    at: [-6, 15, -6],
    az: -14,
    el: 21,
    w: 176,
    h: 90,
    f: 0.5,
    T: { at: [-13, 13, -7], az: -46, el: 23, w: 70, h: 70, v: 50 },
  },
  {
    t: -2.7,
    at: [-10, 16, -6],
    az: -13,
    el: 20,
    w: 170,
    h: 88,
    f: 0.5,
    T: { at: [-16, 14, -7], az: -45, el: 23, w: 69, h: 70, v: 50 },
  },
  { t: 0.1, on: 'ballA', at: [1.5, -0.6, 0], az: 24, el: 13, w: 18, h: 12, f: 0.28, T: { w: 12 } },
  { t: 1.1, on: 'ballA', at: [1.5, -0.6, 0], az: 21, el: 14, w: 18, h: 12, f: 0.28, T: { w: 12 } },
  { t: 2.1, on: 'ballA', at: [3, -2, 2], az: 16, el: 20, w: 28, h: 21, f: 0.32, T: { w: 20, el: 24 } },
  { t: 3.0, at: [-86, 37, -12], az: 4, el: 24, w: 32, h: 26, f: 0.3, T: { w: 24, el: 30 } },
  { t: 3.65, at: [-82, 33, -15], az: -17, el: 19, w: 32, h: 25, f: 0.3, T: { w: 24, el: 23 } },
  { t: 4.05, at: [-76.5, 30, -20], az: -26, el: 15, w: 25, h: 19, f: 0.3, T: { w: 18, el: 17 } }, // 징: 기둥에도 나선에도 가리지 않고, 면에 부딪히는 순간이 보이는 방향
  { t: 4.3, at: [-74.5, 28, -20], az: -25, el: 15, w: 27, h: 20, f: 0.32, T: { w: 19, el: 17 } },
  { t: 4.6, on: 'ballA', at: [6, -2, 0], az: -14, el: 14, w: 40, h: 27, f: 0.4, T: { w: 27, el: 20 } },
  { t: 4.95, at: [-41, 10.5, -21.7], az: -14, el: 11, w: 40, h: 25, f: 0.4, T: { w: 25, el: 17 } },
  { t: 5.55, on: 'ballA', at: [5, 0, 0], az: -26, el: 15, w: 36, h: 23, f: 0.4, T: { w: 24, el: 20 } },
  { t: 6.02, at: [4, 21, -20], az: -32, el: 19, w: 27, h: 21, f: 0.35, T: { at: [5, 19, -19], w: 20, el: 26 } },
  { t: 6.45, on: 'front', at: [0, 3, 0], az: -30, el: 25, w: 36, h: 25, f: 0.4, T: { w: 25, el: 34 } },
  { t: 7.05, on: 'front', at: [-6, 0, 0], az: -14, el: 28, w: 62, h: 33, f: 0.6, T: { at: [-7, 0, 1], w: 45, el: 43 } },
  { t: 7.7, on: 'front', at: [8, 0, -2], az: -6, el: 26, w: 64, h: 34, f: 0.6, T: { at: [5, 0, -5], w: 46, el: 45 } },
  { t: 8.4, on: 'front', at: [5, 1, -2], az: 10, el: 18, w: 48, h: 25, f: 0.55, T: { at: [3, 1, -6], w: 37, el: 38 } },
  { t: 9.1, on: 'front', at: [5, 3, 0], az: 24, el: 16, w: 50, h: 27, f: 0.55, T: { at: [4, 3, -1], w: 36, el: 30 } },
  { t: 9.75, on: 'front', at: [6, 4, 7], az: 34, el: 15, w: 54, h: 34, f: 0.5, T: { at: [4, 5, 4], w: 37, el: 24 } },
  { t: 10.25, at: [95, 8, 19], az: 38, el: 15, w: 56, h: 37, f: 0.5, T: { at: [95, 11, 14], w: 40, el: 20 } },
  { t: 10.62, at: [99, 36, 4], az: 34, el: 9, w: 56, h: 52, f: 0.5, T: { at: [99, 34, 2], w: 44, el: 12 } },
  { t: 10.98, at: [98, 39, -13], az: 24, el: 18, w: 34, h: 24, f: 0.32, T: { w: 23, el: 22 } },
  {
    t: 11.4,
    on: 'marbles',
    at: [2, -0.5, 0],
    az: 12,
    el: 20,
    w: 32,
    h: 20,
    f: 0.3,
    T: { at: [2, -1.5, 0], w: 22, el: 24 },
  },
  {
    t: 12.2,
    on: 'marbles',
    at: [0, -2, 0],
    az: -4,
    el: 17,
    w: 38,
    h: 24,
    f: 0.32,
    T: { at: [0, -3, 0], w: 27, el: 21 },
  },
  { t: 12.95, on: 'marbles', at: [-3, -1, -2], az: -14, el: 27, w: 40, h: 26, f: 0.35, T: { w: 28, el: 32 } },
  { t: 13.7, at: [66, 20, -21], az: -28, el: 43, w: 37, h: 26, f: 0.35, T: { w: 27, el: 48 } },
  { t: 14.6, at: [65.5, 18, -21], az: -34, el: 48, w: 33, h: 23, f: 0.32, T: { w: 25, el: 53 } },
  { t: 15.3, at: [61, 13, -21], az: -28, el: 34, w: 34, h: 26, f: 0.35, T: { at: [61, 12.5, -21], w: 26, el: 40 } },
  { t: 16.3, at: [60, 12.5, -21], az: -22, el: 27, w: 34, h: 26, f: 0.35, T: { at: [60.5, 12.5, -21], w: 27, el: 35 } },
  { t: 17.5, at: [61.5, 14, -21], az: -26, el: 38, w: 35, h: 26, f: 0.35, T: { at: [62, 13.5, -21], w: 27, el: 45 } },
  { t: 18.5, at: [56, 11, -21], az: -18, el: 24, w: 30, h: 22, f: 0.3, T: { at: [56, 11, -21], w: 22, el: 28 } },
  { t: 19.2, at: [51, 15, -21], az: -13, el: 14, w: 32, h: 34, f: 0.35, T: { at: [50, 17, -21], w: 25, el: 15 } },
  { t: 19.55, at: [46, 24, -21], az: -6, el: 10, w: 34, h: 30, f: 0.35, T: { at: [46, 23, -21], w: 27, el: 12 } },
  { t: 19.8, at: [32, 26.5, -20], az: -10, el: 12, w: 32, h: 22, f: 0.35, T: { at: [32, 25, -20], w: 23, el: 15 } },
  { t: 20.1, at: [22.5, 25, -13], az: -24, el: 16, w: 23, h: 18, f: 0.3, T: { at: [22.5, 24, -13], w: 16, el: 20 } },
  { t: 20.65, on: 'ballB', at: [0.6, 0, 1], az: -36, el: 22, w: 17, h: 13, f: 0.25, T: { w: 12, el: 26 } },
  { t: 21.1, on: 'ballB', at: [1, -1.5, 3], az: -28, el: 24, w: 24, h: 18, f: 0.3, T: { w: 17, el: 30 } },
  {
    t: 22.2,
    on: 'ballB',
    at: [2, -1, 2],
    az: -10,
    el: 23,
    w: 30,
    h: 22,
    f: 0.35,
    T: { at: [1, -1, 2], w: 20, el: 32 },
  },
  { t: 23.2, on: 'ballB', at: [3, -1, 1], az: 8, el: 21, w: 30, h: 21, f: 0.35, T: { at: [2, -1, 0], w: 21, el: 29 } },
  { t: 23.95, at: [23.5, 5, 18], az: 24, el: 18, w: 30, h: 21, f: 0.35, T: { at: [24.5, 5, 16], w: 23, el: 25 } },
  { t: 24.45, at: [33, 11, -2], az: 32, el: 11, w: 34, h: 26, f: 0.35, T: { at: [34, 10.5, -3], w: 26, el: 14 } },
  { t: 25.3, at: [34.5, 11.8, -6], az: 31, el: 8, w: 32, h: 26, f: 0.35, T: { at: [34.6, 11.3, -6.6], w: 24, el: 10 } },
  {
    t: 27.5,
    at: [34.5, 12, -6],
    az: 29,
    el: 7,
    w: 31,
    h: 25.5,
    f: 0.35,
    T: { at: [34.6, 11.4, -6.6], w: 23.4, el: 9 },
  },
  {
    t: 30.5,
    at: [34.5, 12, -6],
    az: 26,
    el: 7,
    w: 31,
    h: 25.5,
    f: 0.35,
    T: { at: [34.6, 11.4, -6.6], w: 23.4, el: 9 },
  },
];
const FOV = 32,
  FOV_TALL = 38,
  FAR = 205; // FAR: 앞쪽 벽에 파고들지 않는 깊이

const smooth = (data, count, dim, sigma) => {
  // 앞뒤 대칭의 가우시안 평활화
  const reach = Math.ceil(sigma * 3 * HZ),
    kernel = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-0.5 * (i / (sigma * HZ)) ** 2)),
    out = new Float64Array(data.length);
  for (let i = 0; i < count; i++)
    for (let comp = 0; comp < dim; comp++) {
      let sum = 0,
        weightSum = 0;
      for (let tap = -reach; tap <= reach; tap++) {
        const j = Math.min(count - 1, Math.max(0, i + tap)),
          weight = kernel[Math.abs(tap)];
        sum += data[j * dim + comp] * weight;
        weightSum += weight;
      }
      out[i * dim + comp] = sum / weightSum;
    }
  return out;
};
const ease = (x) => x * x * (3 - 2 * x);

/** 쓰러지기 시작한 시각과 위치(도미노 물결의 선두)를 궤적에서 뽑아낸다 */
export function wavefront(tape, world) {
  const out = [],
    restRot = [0, 0, 0, 1],
    rot = [0, 0, 0, 1];
  for (const body of world.bodies) {
    if (!/^(dom|grow)\d/.test(body.id)) continue;
    const track = tape.byId.get(body.id);
    tape.rotation(track, 0, restRot);
    let low = 5000,
      high = 11000;
    const moved = (time) => {
      tape.rotation(track, time, rot);
      return Math.abs(rot[0] * restRot[0] + rot[1] * restRot[1] + rot[2] * restRot[2] + rot[3] * restRot[3]) < 0.9964;
    }; // 약 10°
    if (!moved(high)) continue;
    while (high - low > 2) {
      const mid = (low + high) / 2;
      if (moved(mid)) high = mid;
      else low = mid;
    }
    out.push([high / 1000, ...body.pos]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export class Director {
  constructor(tape, world) {
    this.n = Math.round((PRE + tape.ms / 1000 + POST) * HZ) + 1;
    this.end = tape.ms / 1000;
    const count = this.n,
      secAt = (i) => i / HZ - PRE,
      ms = (i) => Math.max(0, secAt(i)) * 1000;
    // --- 따라갈 대상의 경로 ---
    const subj = {},
      pos = [0, 0, 0];
    const body = (id, sigma) => {
      const path = new Float64Array(count * 3),
        track = tape.byId.get(id);
      for (let i = 0; i < count; i++) {
        tape.position(track, ms(i), pos);
        path.set(pos, i * 3);
      }
      return smooth(path, count, 3, sigma);
    };
    subj.ballA = body('ballA', 0.12);
    subj.ballB = body('ballB', 0.16);
    const marbles = [0, 1, 2, 3, 4, 5].map((i) => body(`marble${i}`, 0.1));
    subj.marbles = new Float64Array(count * 3);
    for (let i = 0; i < count * 3; i++)
      subj.marbles[i] =
        (marbles[0][i] * 1.6 +
          marbles[1][i] * 1.3 +
          marbles[2][i] +
          marbles[3][i] * 0.8 +
          marbles[4][i] * 0.7 +
          marbles[5][i] * 0.6) /
        6;
    const front = wavefront(tape, world),
      frontPath = new Float64Array(count * 3);
    this.front = front;
    for (let i = 0, seg = 0; i < count; i++) {
      const sec = secAt(i);
      while (seg < front.length - 2 && front[seg + 1][0] < sec) seg++;
      const prevHit = front[seg],
        nextHit = front[seg + 1],
        blend = Math.min(1, Math.max(0, (sec - prevHit[0]) / Math.max(1e-3, nextHit[0] - prevHit[0])));
      for (let axis = 0; axis < 3; axis++)
        frontPath[i * 3 + axis] = prevHit[axis + 1] + (nextHit[axis + 1] - prevHit[axis + 1]) * blend;
    }
    subj.front = smooth(frontPath, count, 3, 0.16);
    // --- 요소 사이를 잇는다 ---
    const val = (key, i) => (key.on ? [0, 1, 2].map((axis) => subj[key.on][i * 3 + axis] + key.at[axis]) : key.at);
    this.paths = [KEYS.map((k) => ({ v: FOV, ...k })), KEYS.map((k) => ({ v: FOV_TALL, ...k, ...k.T }))].map((keys) => {
      const frames = new Float64Array(count * 9);
      for (let i = 0, seg = 0; i < count; i++) {
        const sec = secAt(i);
        while (seg < keys.length - 2 && keys[seg + 1].t < sec) seg++;
        const prevKey = keys[seg],
          nextKey = keys[seg + 1],
          blend = ease(Math.min(1, Math.max(0, (sec - prevKey.t) / (nextKey.t - prevKey.t)))),
          prevAt = val(prevKey, i),
          nextAt = val(nextKey, i),
          mix = (x, y) => x + (y - x) * blend;
        frames.set(
          [
            mix(prevAt[0], nextAt[0]),
            mix(prevAt[1], nextAt[1]),
            mix(prevAt[2], nextAt[2]),
            mix(prevKey.az, nextKey.az),
            mix(prevKey.el, nextKey.el),
            mix(Math.log(prevKey.w), Math.log(nextKey.w)),
            mix(Math.log(prevKey.h), Math.log(nextKey.h)),
            mix(prevKey.v, nextKey.v),
            mix(prevKey.f, nextKey.f),
          ],
          i * 9,
        );
      }
      return smooth(frames, count, 9, 0.24);
    });
  }
  /** t(밀리초. 음수는 시작 전)에서의 카메라. aspect = 가로 / 세로 */
  at(time, aspect, out = {}) {
    const x = Math.min(this.n - 1.001, Math.max(0, (time / 1000 + PRE) * HZ)),
      i = Math.floor(x),
      frac = x - i,
      tall = ease(Math.min(1, Math.max(0, (1.2 - aspect) / 0.6)));
    const read = (slot) => {
      const [widePath, tallPath] = this.paths,
        j = i * 9 + slot,
        wideVal = widePath[j] + (widePath[j + 9] - widePath[j]) * frac,
        tallVal = tallPath[j] + (tallPath[j + 9] - tallPath[j]) * frac;
      return wideVal + (tallVal - wideVal) * tall;
    };
    const fov = read(7),
      halfTan = Math.tan((fov * DEG) / 2),
      frameW = Math.exp(read(5)),
      frameH = Math.exp(read(6));
    out.at = [read(0), read(1), read(2)];
    out.az = read(3) * DEG;
    out.el = read(4) * DEG;
    out.dist = Math.max(frameH / (2 * halfTan), frameW / (2 * halfTan * aspect));
    out.fov = fov;
    out.aperture = read(8);
    // 앞쪽 벽보다 뒤로는 물러설 수 없다. 모자란 만큼은 화각을 넓혀 보충한다
    const far = (FAR - out.at[2]) / Math.max(0.2, Math.cos(out.az) * Math.cos(out.el));
    if (out.dist > far) {
      out.fov = (2 / DEG) * Math.atan((halfTan * out.dist) / far);
      out.dist = far;
    }
    return out;
  }
  static eye(cam, out = [0, 0, 0]) {
    const cosEl = Math.cos(cam.el);
    out[0] = cam.at[0] + cam.dist * Math.sin(cam.az) * cosEl;
    out[1] = cam.at[1] + cam.dist * Math.sin(cam.el);
    out[2] = cam.at[2] + cam.dist * Math.cos(cam.az) * cosEl;
    return out;
  }
}

/** 만지며 놀 때의 첫 시점. 책상 전체가 손가락으로 겨눌 수 있는 크기로 담긴다(세로 화면에서는 책상 왼쪽 끝에서 긴 방향으로 내려다본다) */
const OVER = {
  wide: { at: [0, 7, 1], az: -7, el: 33, w: 236, h: 94, v: 32, f: 0.5 },
  tall: { at: [0, 6, -2], az: -90, el: 50, w: 90, h: 160, v: 46, f: 0.5 },
};
export function overview(aspect) {
  const blend = ease(Math.min(1, Math.max(0, (1 - aspect) / 0.35))),
    { wide: wide, tall: tall } = OVER,
    read = (key) => wide[key] + (tall[key] - wide[key]) * blend,
    az = read('az') * DEG,
    el = read('el') * DEG,
    at = wide.at.map((x, i) => x + (tall.at[i] - x) * blend),
    halfTan = Math.tan((read('v') * DEG) / 2);
  let dist = Math.max(read('h') / (2 * halfTan), read('w') / (2 * halfTan * aspect)),
    fov = read('v'),
    far = 1e9;
  const dir = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)],
    roomMin = [ROOM.x0, ROOM.y0, ROOM.z0],
    roomMax = [ROOM.x1, ROOM.y1, ROOM.z1];
  for (let i = 0; i < 3; i++)
    if (Math.abs(dir[i]) > 1e-3)
      far = Math.min(far, ((dir[i] > 0 ? roomMax[i] - 14 : roomMin[i] + 14) - at[i]) / dir[i]);
  if (dist > far) {
    fov = (2 / DEG) * Math.atan((halfTan * dist) / far);
    dist = far;
  } // 벽이나 천장보다 뒤로는 물러설 수 없다. 모자란 만큼은 화각을 넓혀 보충한다
  return { at, az, el, dist, fov, aperture: read('f') };
}

/** 장면의 조명. 전구가 켜지기 직전부터 방의 빛을 줄여, 필라멘트의 빛을 주인공으로 만든다 */
export function mood(time, lit = true) {
  const ramp = (begin, end) => ease(Math.min(1, Math.max(0, (time - begin) / (end - begin)))),
    dimming = lit ? ramp(23750, 25250) : 0;
  const shade = 0.4 * ramp(10500, 11300) * (1 - ramp(12700, 13600)); // 유리구슬 비탈은 그늘에 있으므로 노출을 조금 올린다
  return { day: 1 + (0.105 - 1) * dimming, sunK: 1 + (0.16 - 1) * dimming, ev: 0.85 * dimming + shade };
}
