// 궤적 테이프: 장치의 움직임 전체를 담은 파일. 어느 시각의 자세든 앞뒤 어느 방향으로도 꺼낼 수 있다.
//
// 배치: "KOTO" | 헤더 길이(u32) | 헤더 JSON | 4바이트 경계부터 각 배열
import { fitHermite, fitLinear } from './fit.js';

export const POS_V = 0.02 / 1000; // 위치 기울기의 양자화 단위(cm / ms)
export const ROT_T = 1 / 12000; // 회전 기울기의 양자화 단위(구간 길이를 곱한 값)

export function encodeTape(rec) {
  const parts = [],
    head = { ms: rec.ms, bodies: [], scalars: [], rolls: [], events: rec.events, meta: rec.meta ?? {} };
  let off = 0;
  const put = (arr) => {
    const start = off,
      bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength),
      pad = (4 - (bytes.length % 4)) % 4;
    parts.push(bytes, new Uint8Array(pad));
    off += bytes.length + pad;
    return start;
  };
  // 칸 크기(16 비트)를 넘는 값은 조용히 틀린 값이 되므로, 기록을 만드는 쪽에서 멈춘다
  if (!(rec.ms >= 0 && rec.ms <= 65535))
    throw new Error(`기록의 길이 ${rec.ms}ms 는 테이프에 담을 수 없다(최대 65535ms)`);
  let who = '';
  const i16 = (list, unit, what) =>
    Int16Array.from(list, (x) => {
      const quantized = Math.round(x / unit);
      if (!(quantized >= -32767 && quantized <= 32767))
        throw new Error(`${who} 의 ${what} 이(가) 너무 커서 테이프에 담을 수 없다(${x})`);
      return quantized;
    });
  for (const body of rec.bodies) {
    who = body.id;
    const posFit = fitHermite(body.pos, 3, body.tolP ?? 0.003),
      rotFit = fitHermite(body.rot, 4, body.tolR ?? 0.0012);
    const span = (fit, dim) => fit.a.map((x, i) => x * (fit.t[Math.floor(i / dim) + 1] - fit.t[Math.floor(i / dim)]));
    const spanB = (fit, dim) => fit.b.map((x, i) => x * (fit.t[Math.floor(i / dim) + 1] - fit.t[Math.floor(i / dim)]));
    head.bodies.push({
      id: body.id,
      np: posFit.t.length,
      nr: rotFit.t.length,
      pt: put(Uint16Array.from(posFit.t)),
      pv: put(Float32Array.from(posFit.v, (x) => Math.round(x * 8192) / 8192)),
      pa: put(i16(posFit.a, POS_V, '속도')),
      pb: put(i16(posFit.b, POS_V, '속도')),
      rt: put(Uint16Array.from(rotFit.t)),
      rv: put(i16(rotFit.v, 1 / 32767, '자세')),
      ra: put(i16(span(rotFit, 4), ROT_T, '회전 속도')),
      rb: put(i16(spanB(rotFit, 4), ROT_T, '회전 속도')),
    });
  }
  for (const scalar of rec.scalars) {
    const fit = fitLinear(scalar.data, scalar.tol);
    head.scalars.push({
      id: scalar.id,
      n: fit.t.length,
      t: put(Uint16Array.from(fit.t)),
      v: put(Float32Array.from(fit.v)),
    });
  }
  for (const roll of rec.rolls)
    head.rolls.push({
      id: roll.id,
      every: roll.every,
      n: roll.level.length,
      level: put(Uint8Array.from(roll.level)),
      surf: put(Uint8Array.from(roll.surf)),
    });
  let json = JSON.stringify(head);
  let text = new TextEncoder().encode(json);
  while ((8 + text.length) % 4) {
    json += ' ';
    text = new TextEncoder().encode(json);
  }
  const out = new Uint8Array(8 + text.length + off);
  out.set([75, 79, 84, 79]);
  new DataView(out.buffer).setUint32(4, text.length, true);
  out.set(text, 8);
  let cursor = 8 + text.length;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function seek(times, count, time, hint) {
  let i = hint;
  if (i < count - 1 && times[i] <= time && (i + 1 >= count || time < times[i + 1])) return i;
  if (i + 2 < count && times[i + 1] <= time && time < times[i + 2]) return i + 1;
  let low = 0,
    high = count - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (times[mid] <= time) low = mid;
    else high = mid;
  }
  return low;
}

export class Tape {
  constructor(buffer) {
    const view = new DataView(buffer);
    if (buffer.byteLength < 8 || view.getUint32(0, true) !== 0x4f544f4b) throw new Error('궤적 테이프 파일이 아니다'); // "KOTO"
    const len = view.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, len))),
      dataStart = 8 + len;
    this.buffer = buffer;
    this.ms = head.ms;
    this.events = head.events;
    this.meta = head.meta;
    this.bodies = head.bodies.map((entry) => ({
      id: entry.id,
      np: entry.np,
      nr: entry.nr,
      ip: 0,
      ir: 0,
      pt: new Uint16Array(buffer, dataStart + entry.pt, entry.np),
      pv: new Float32Array(buffer, dataStart + entry.pv, entry.np * 3),
      pa: new Int16Array(buffer, dataStart + entry.pa, (entry.np - 1) * 3),
      pb: new Int16Array(buffer, dataStart + entry.pb, (entry.np - 1) * 3),
      rt: new Uint16Array(buffer, dataStart + entry.rt, entry.nr),
      rv: new Int16Array(buffer, dataStart + entry.rv, entry.nr * 4),
      ra: new Int16Array(buffer, dataStart + entry.ra, (entry.nr - 1) * 4),
      rb: new Int16Array(buffer, dataStart + entry.rb, (entry.nr - 1) * 4),
    }));
    this.byId = new Map(this.bodies.map((track) => [track.id, track]));
    this.scalars = new Map(
      head.scalars.map((entry) => [
        entry.id,
        {
          n: entry.n,
          i: 0,
          t: new Uint16Array(buffer, dataStart + entry.t, entry.n),
          v: new Float32Array(buffer, dataStart + entry.v, entry.n),
        },
      ]),
    );
    this.rolls = head.rolls.map((entry) => ({
      id: entry.id,
      every: entry.every,
      n: entry.n,
      level: new Uint8Array(buffer, dataStart + entry.level, entry.n),
      surf: new Uint8Array(buffer, dataStart + entry.surf, entry.n),
    }));
  }

  /** 시각 t(밀리초)의 위치를 out[0..2]에, 속도(cm/s)를 vel에 쓴다 */
  position(track, time, out, vel) {
    const times = track.pt,
      count = track.np;
    if (count < 2 || time >= times[count - 1]) {
      const lastAt = (count - 1) * 3;
      out[0] = track.pv[lastAt];
      out[1] = track.pv[lastAt + 1];
      out[2] = track.pv[lastAt + 2];
      if (vel) vel[0] = vel[1] = vel[2] = 0;
      return out;
    }
    if (time < 0) time = 0;
    const i = (track.ip = seek(times, count, time, track.ip)),
      span = times[i + 1] - times[i],
      u = (time - times[i]) / span,
      u2 = u * u,
      u3 = u2 * u,
      offset = i * 3,
      slopeScale = POS_V * span;
    const h00 = 2 * u3 - 3 * u2 + 1,
      h10 = (u3 - 2 * u2 + u) * slopeScale,
      h01 = 3 * u2 - 2 * u3,
      h11 = (u3 - u2) * slopeScale;
    for (let axis = 0; axis < 3; axis++)
      out[axis] =
        h00 * track.pv[offset + axis] +
        h10 * track.pa[offset + axis] +
        h01 * track.pv[offset + 3 + axis] +
        h11 * track.pb[offset + axis];
    if (vel) {
      const g00 = 6 * u2 - 6 * u,
        g10 = (3 * u2 - 4 * u + 1) * slopeScale,
        g11 = (3 * u2 - 2 * u) * slopeScale,
        perSecond = 1000 / span;
      for (let axis = 0; axis < 3; axis++)
        vel[axis] =
          perSecond *
          (g00 * (track.pv[offset + axis] - track.pv[offset + 3 + axis]) +
            g10 * track.pa[offset + axis] +
            g11 * track.pb[offset + axis]);
    }
    return out;
  }

  rotation(track, time, out) {
    const times = track.rt,
      count = track.nr,
      quatUnit = 1 / 32767;
    if (count < 2 || time >= times[count - 1]) {
      const lastAt = (count - 1) * 4;
      for (let comp = 0; comp < 4; comp++) out[comp] = track.rv[lastAt + comp] * quatUnit;
      return norm(out);
    }
    if (time < 0) time = 0;
    const i = (track.ir = seek(times, count, time, track.ir)),
      span = times[i + 1] - times[i],
      u = (time - times[i]) / span,
      u2 = u * u,
      u3 = u2 * u,
      offset = i * 4;
    const h00 = (2 * u3 - 3 * u2 + 1) * quatUnit,
      h10 = (u3 - 2 * u2 + u) * ROT_T,
      h01 = (3 * u2 - 2 * u3) * quatUnit,
      h11 = (u3 - u2) * ROT_T;
    for (let comp = 0; comp < 4; comp++)
      out[comp] =
        h00 * track.rv[offset + comp] +
        h10 * track.ra[offset + comp] +
        h01 * track.rv[offset + 4 + comp] +
        h11 * track.rb[offset + comp];
    return norm(out);
  }

  scalar(id, time) {
    const series = this.scalars.get(id);
    if (time >= series.t[series.n - 1]) return series.v[series.n - 1];
    if (time < 0) time = 0;
    const i = (series.i = seek(series.t, series.n, time, series.i));
    return series.v[i] + ((series.v[i + 1] - series.v[i]) * (time - series.t[i])) / (series.t[i + 1] - series.t[i]);
  }
}
const norm = (quat) => {
  const scale = 1 / Math.hypot(quat[0], quat[1], quat[2], quat[3]);
  quat[0] *= scale;
  quat[1] *= scale;
  quat[2] *= scale;
  quat[3] *= scale;
  return quat;
};
