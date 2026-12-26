// 설계할 때 쓰는 작은 벡터·사원수 유틸리티
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, scale) => [a[0] * scale, a[1] * scale, a[2] * scale],
  mad: (a, b, scale) => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const len = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

export const Q = {
  id: [0, 0, 0, 1],
  axis: (ax, angle) => {
    const unit = V.norm(ax),
      sinHalf = Math.sin(angle / 2);
    return [unit[0] * sinHalf, unit[1] * sinHalf, unit[2] * sinHalf, Math.cos(angle / 2)];
  },
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  conj: (q) => [-q[0], -q[1], -q[2], q[3]],
  rot: (q, v) => {
    const tx = 2 * (q[1] * v[2] - q[2] * v[1]),
      ty = 2 * (q[2] * v[0] - q[0] * v[2]),
      tz = 2 * (q[0] * v[1] - q[1] * v[0]);
    return [
      v[0] + q[3] * tx + q[1] * tz - q[2] * ty,
      v[1] + q[3] * ty + q[2] * tx - q[0] * tz,
      v[2] + q[3] * tz + q[0] * ty - q[1] * tx,
    ];
  },
  /** 직교하는 3축(열벡터)에서 사원수 */
  basis: (x, y, z) => {
    const m00 = x[0],
      m10 = x[1],
      m20 = x[2],
      m01 = y[0],
      m11 = y[1],
      m21 = y[2],
      m02 = z[0],
      m12 = z[1],
      m22 = z[2];
    const trace = m00 + m11 + m22;
    if (trace > 0) {
      const scale = 0.5 / Math.sqrt(trace + 1);
      return [(m21 - m12) * scale, (m02 - m20) * scale, (m10 - m01) * scale, 0.25 / scale];
    }
    if (m00 > m11 && m00 > m22) {
      const scale = 2 * Math.sqrt(1 + m00 - m11 - m22);
      return [0.25 * scale, (m01 + m10) / scale, (m02 + m20) / scale, (m21 - m12) / scale];
    }
    if (m11 > m22) {
      const scale = 2 * Math.sqrt(1 + m11 - m00 - m22);
      return [(m01 + m10) / scale, 0.25 * scale, (m12 + m21) / scale, (m02 - m20) / scale];
    }
    const scale = 2 * Math.sqrt(1 + m22 - m00 - m11);
    return [(m02 + m20) / scale, (m12 + m21) / scale, 0.25 * scale, (m10 - m01) / scale];
  },
  /** Y축을 d 로 향하게 하는 회전 */
  yTo: (dir) => {
    const y = V.norm(dir);
    const ref = Math.abs(y[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const x = V.norm(V.cross(ref, y)),
      z = V.cross(x, y);
    return Q.basis(x, y, z);
  },
};

export const rad = (degrees) => (degrees * Math.PI) / 180;
export const deg = (radians) => (radians * 180) / Math.PI;

/** 재현 가능한 난수(겉모습의 편차용) */
export function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
