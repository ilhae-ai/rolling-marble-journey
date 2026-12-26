// 시작할 때 계산으로 만드는 작은 표: 노이즈 볼륨, 염료와 뜨임색, 도미노의 접지 그림자
import { DYES, BOOKS, VARIANTS, VARIANT_LIST } from './materials.js';

export function noiseVolume(size = 64) {
  const bytes = new Uint8Array(size * size * size * 4);
  let state = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

/** 강철의 뜨임색. 표면 산화막(두께 d)에서 반사된 빛의 간섭을 파장별로 계산해 색으로 만든다 */
export function temperColor(thickness) {
  // CIE 1931 등색 함수의 근사(Wyman 외 2013)
  const lobe = (x, peak, widthLo, widthHi) => Math.exp(-0.5 * ((x - peak) * (x < peak ? widthLo : widthHi)) ** 2);
  let X = 0,
    Y = 0,
    Z = 0,
    weight = 0;
  for (let wavelength = 400; wavelength <= 700; wavelength += 5) {
    const x =
      1.056 * lobe(wavelength, 599.8, 0.0264, 0.0323) +
      0.362 * lobe(wavelength, 442, 0.0624, 0.0374) -
      0.065 * lobe(wavelength, 501.1, 0.049, 0.0382);
    const y = 0.821 * lobe(wavelength, 568.8, 0.0213, 0.0247) + 0.286 * lobe(wavelength, 530.9, 0.0613, 0.0322);
    const z = 1.217 * lobe(wavelength, 437, 0.0845, 0.0278) + 0.681 * lobe(wavelength, 459, 0.0385, 0.0725);
    // 공기 / 산화철 n=2.35+0.1i / 강철 n=2.9+3.3i 의 박막(에어리 공식)
    const oxideN = [2.35, 0.1],
      steelN = [2.9, 3.3];
    const div = (a, b) => {
        const denom = b[0] * b[0] + b[1] * b[1];
        return [(a[0] * b[0] + a[1] * b[1]) / denom, (a[1] * b[0] - a[0] * b[1]) / denom];
      },
      mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
    const reflTop = div([1 - oxideN[0], -oxideN[1]], [1 + oxideN[0], oxideN[1]]),
      reflBottom = div([oxideN[0] - steelN[0], oxideN[1] - steelN[1]], [oxideN[0] + steelN[0], oxideN[1] + steelN[1]]);
    const phase = (4 * Math.PI * thickness) / wavelength,
      decay = Math.exp(-phase * oxideN[1]),
      phasor = [decay * Math.cos(phase * oxideN[0]), decay * Math.sin(phase * oxideN[0])],
      r2p = mul(reflBottom, phasor),
      prod = mul(reflTop, r2p);
    const refl = div([reflTop[0] + r2p[0], reflTop[1] + r2p[1]], [1 + prod[0], prod[1]]),
      reflectance = refl[0] * refl[0] + refl[1] * refl[1];
    X += reflectance * x;
    Y += reflectance * y;
    Z += reflectance * z;
    weight += y;
  }
  X /= weight;
  Y /= weight;
  Z /= weight; // 등에너지 광원 기준
  const whiteBalance = [1 / 1.2048, 1 / 0.9484, 1 / 0.9087]; // 흰색이 흰색으로 보이도록
  return [
    (3.2406 * X - 1.5372 * Y - 0.4986 * Z) * whiteBalance[0],
    (-0.9689 * X + 1.8758 * Y + 0.0415 * Z) * whiteBalance[1],
    (0.0557 * X - 0.204 * Y + 1.057 * Z) * whiteBalance[2],
  ].map((channel) => Math.max(0.03, channel));
}

export const GLASS_TINT = [
  [0.03, 0.12, 0.72],
  [0.86, 0.36, 0.03],
  [0.03, 0.46, 0.14],
  [0.7, 0.03, 0.05],
  [0.3, 0.72, 0.82],
  [0.36, 0.08, 0.6],
];

export function colorTable() {
  const table = new Float32Array(256 * 4 * 4),
    put = (row, i, color) => table.set([color[0], color[1], color[2], 1], (row * 256 + i) * 4);
  const lerp = (stops, pos) => {
    const x = pos * (stops.length - 1),
      i = Math.min(stops.length - 2, Math.floor(x)),
      frac = x - i;
    return stops[i].map((value, ch) => value + (stops[i + 1][ch] - value) * frac);
  };
  for (let i = 0; i < 256; i++) {
    const ratio = i / 255;
    put(0, i, lerp(DYES, ratio));
    put(
      1,
      i,
      lerp(
        [
          [0.66, 0.42, 0.21],
          [0.6, 0.33, 0.13],
          [0.52, 0.23, 0.07],
          [0.43, 0.145, 0.045],
          [0.32, 0.075, 0.03],
          [0.2, 0.034, 0.02],
          [0.2, 0.034, 0.02],
        ],
        (ratio * 6.4) / 6 > 1 ? 1 : (ratio * 6.4) / 6,
      ),
    );
    put(2, i, temperColor(22 + 54 * ratio)); // 22nm(밀짚색)→ 보라 → 76nm(옅은 파랑)
  }
  BOOKS.forEach((color, i) => put(3, i, color));
  VARIANT_LIST.forEach((key, i) => put(3, 128 + i, VARIANTS[key]));
  GLASS_TINT.forEach((color, i) => put(3, 200 + i, color));
  return table;
}

/** 기울기 φ 인 도미노가 바닥의 한 점에서 본 하늘을 얼마나 가리는가(램버트 형태 계수의 엄밀해) */
export const FOOT = { u0: -5, u1: 9, v1: 5, nu: 56, nv: 20, np: 13 };
export function footprintTable([thickness, height, width]) {
  const { u0: uMin, u1: uMax, v1: vMax, nu: uCount, nv: vCount, np: tiltCount } = FOOT,
    out = new Uint8Array(uCount * vCount * tiltCount);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const faces = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ];
  for (let tiltIdx = 0; tiltIdx < tiltCount; tiltIdx++) {
    const tilt = ((tiltIdx / (tiltCount - 1)) * Math.PI) / 2,
      cosTilt = Math.cos(tilt),
      sinTilt = Math.sin(tilt),
      corners = [];
    for (const x of [-thickness, 0])
      for (const y of [0, height])
        for (const z of [-width / 2, width / 2])
          corners.push([x * cosTilt + y * sinTilt, 0.002 - x * sinTilt + y * cosTilt, z]);
    for (let j = 0; j < vCount; j++)
      for (let i = 0; i < uCount; i++) {
        const groundPt = [uMin + ((uMax - uMin) * (i + 0.5)) / uCount, 0, (vMax * (j + 0.5)) / vCount];
        let covered = 0;
        for (const face of faces) {
          const cornerA = corners[face[0]],
            cornerB = corners[face[1]],
            cornerD = corners[face[2]],
            faceNormal = cross(sub(cornerB, cornerA), sub(cornerD, cornerA));
          if (dot(faceNormal, sub(groundPt, cornerA)) <= 0) continue; // 이 면은 보이지 않는다
          let faceSum = 0;
          for (let edge = 0; edge < 4; edge++) {
            const toStart = sub(corners[face[edge]], groundPt),
              toEnd = sub(corners[face[(edge + 1) % 4]], groundPt),
              lenStart = Math.hypot(...toStart),
              lenEnd = Math.hypot(...toEnd),
              x = cross(toStart, toEnd),
              crossLen = Math.hypot(...x) || 1;
            faceSum +=
              (Math.acos(Math.max(-1, Math.min(1, dot(toStart, toEnd) / (lenStart * lenEnd)))) * x[1]) / crossLen;
          }
          covered += Math.abs(faceSum) / (2 * Math.PI);
        }
        out[(tiltIdx * vCount + j) * uCount + i] = Math.round(255 * (1 - Math.min(1, covered)));
      }
  }
  return out;
}
