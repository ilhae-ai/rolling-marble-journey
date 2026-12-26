// 소리. 녹음은 일절 쓰지 않고, 기록된 충돌의 "장소·시각·충격량"으로부터 물체의 고유 진동을 더해 소리를 낸다.
//
//   고유 진동 … 물체의 모양과 재질이 정하는, 높이 f 와 줄어드는 방식 τ 의 조합. 두드려진 물체는 그 전부가 섞인 소리를 낸다
//   접촉 시간 … 단단한 물체끼리일수록 순간만 닿고, 접촉이 짧을수록 높은 진동까지 일으킨다(그래서 단단한 소리는 밝다)
//   구르는 소리 … 표면의 잔 요철에 잇달아 부딪히는 소리. 빠를수록 크고 높아진다
import { MELODY, freq } from '../machine/stage8.js';
import { rng } from '../machine/vec.js';
import { SURFACES } from '../tape/recorder.js';
import { AT } from '../live/kinds.js';

/** 재질 조합 → 고유 진동. f: Hz  a: 세기  t: 감쇠 시간(초)  c: 접촉 시간(밀리초)  g: 음량  j: 그 음량이 되는 충격량  wet: 잔향으로 보내는 양 */
const V = (freqs, amps, decays, contactMs, volume, impulse, extra = {}) => ({
  f: freqs,
  a: amps,
  t: decays,
  c: contactMs,
  g: volume,
  j: impulse,
  ...extra,
});
const VOICES = {
  tock: V(
    [1930, 2790, 3940, 5230, 7080, 240, 410],
    [1, 0.8, 0.55, 0.35, 0.2, 0.3, 0.25],
    [0.012, 0.01, 0.007, 0.006, 0.004, 0.03, 0.022],
    0.12,
    0.2,
    90,
    { spread: 0.16, n: 6 },
  ),
  clack: V(
    [168, 246, 392, 640, 1010, 1720, 2680, 4100],
    [0.8, 0.9, 0.7, 0.55, 0.6, 0.7, 0.5, 0.25],
    [0.05, 0.045, 0.034, 0.024, 0.018, 0.013, 0.009, 0.006],
    0.2,
    0.17,
    90,
    { spread: 0.12, n: 5 },
  ),
  block: V(
    [310, 540, 830, 1320, 2050, 3150],
    [0.9, 1, 0.8, 0.6, 0.4, 0.2],
    [0.05, 0.036, 0.028, 0.02, 0.013, 0.008],
    0.3,
    0.42,
    1100,
    { spread: 0.05, n: 3 },
  ),
  thud: V(
    [72, 113, 184, 292, 470, 760],
    [1, 1, 0.8, 0.5, 0.25, 0.12],
    [0.13, 0.1, 0.075, 0.05, 0.034, 0.02],
    1.6,
    0.8,
    6000,
    { n: 2 },
  ),
  knock: V(
    [128, 266, 492, 845, 1430, 2300],
    [0.9, 1, 0.8, 0.55, 0.35, 0.16],
    [0.09, 0.07, 0.048, 0.03, 0.02, 0.012],
    0.6,
    0.7,
    6500,
    { n: 2 },
  ),
  wood: V(
    [210, 385, 660, 1130, 1950, 3050],
    [0.7, 1, 0.8, 0.6, 0.35, 0.18],
    [0.06, 0.05, 0.034, 0.022, 0.014, 0.009],
    0.3,
    0.3,
    700,
    { spread: 0.08, n: 3 },
  ),
  cup: V([262, 437, 790, 1270, 2120], [1, 0.9, 0.6, 0.35, 0.2], [0.075, 0.06, 0.04, 0.026, 0.015], 0.5, 0.5, 520, {
    n: 2,
  }),
  soft: V([96, 158, 270, 450], [1, 0.8, 0.5, 0.25], [0.07, 0.05, 0.035, 0.02], 3.5, 0.3, 600, { n: 2 }),
  glass: V(
    [4310, 6140, 8230, 10450, 1180],
    [1, 0.8, 0.5, 0.3, 0.25],
    [0.009, 0.007, 0.005, 0.004, 0.012],
    0.05,
    0.22,
    200,
    { spread: 0.1, n: 5 },
  ),
  glassWood: V(
    [720, 1260, 2330, 3720, 5600],
    [0.8, 1, 0.75, 0.5, 0.3],
    [0.026, 0.02, 0.014, 0.009, 0.006],
    0.12,
    0.22,
    330,
    { spread: 0.1, n: 5 },
  ),
  funnel: V(
    [412, 908, 1583, 2446, 3490, 4710],
    [0.8, 1, 0.8, 0.6, 0.35, 0.2],
    [0.62, 0.5, 0.34, 0.24, 0.15, 0.1],
    0.12,
    0.16,
    230,
    { n: 3, spread: 0.03, wet: 0.5 },
  ),
  tin: V(
    [884, 1432, 2215, 3124, 4356, 5910],
    [0.7, 1, 0.9, 0.7, 0.45, 0.25],
    [0.13, 0.12, 0.09, 0.07, 0.045, 0.03],
    0.08,
    0.2,
    260,
    { n: 4, spread: 0.05, wet: 0.35 },
  ),
  clunk: V(
    [236, 392, 884, 1432, 2215, 3124],
    [1, 0.9, 0.7, 0.6, 0.4, 0.2],
    [0.07, 0.06, 0.13, 0.12, 0.09, 0.05],
    0.4,
    0.3,
    380,
  ),
  rail: V([1348, 2482, 3910, 5620, 7710], [0.8, 1, 0.8, 0.55, 0.3], [0.32, 0.24, 0.16, 0.1, 0.06], 0.07, 0.16, 900, {
    n: 4,
    spread: 0.06,
    wet: 0.4,
  }),
  gong: V(
    [261.6, 398, 523.6, 644, 765, 899, 1066, 1284, 1467, 1815, 2310, 2920],
    [1, 0.75, 0.85, 0.6, 0.6, 0.5, 0.42, 0.34, 0.28, 0.2, 0.13, 0.08],
    [3.4, 2.6, 2.5, 1.9, 1.7, 1.4, 1.1, 0.85, 0.7, 0.5, 0.34, 0.22],
    0.5,
    0.36,
    2200,
    { wet: 0.5, beat: 0.8 },
  ),
  bell: V(
    [784, 1568, 1868, 2352, 3136, 4076, 4704, 6430],
    [0.45, 1, 0.55, 0.4, 0.6, 0.3, 0.22, 0.12],
    [1.9, 2.2, 1.3, 0.9, 1.1, 0.6, 0.42, 0.24],
    0.09,
    0.28,
    880,
    { wet: 0.5, beat: 1.3 },
  ),
  strike: V(
    [880, 1690, 2640, 4120, 190, 330],
    [1, 0.8, 0.5, 0.25, 0.6, 0.5],
    [0.022, 0.016, 0.011, 0.007, 0.06, 0.045],
    0.15,
    0.42,
    340,
  ),
  click: V(
    [3120, 5230, 7410, 9820, 430, 770],
    [1, 0.8, 0.5, 0.3, 0.16, 0.14],
    [0.013, 0.01, 0.007, 0.005, 0.07, 0.05],
    0.05,
    0.34,
    1500,
    { n: 3, spread: 0.02 },
  ),
  bowl: V([1255, 2772, 4520, 6710], [1, 0.65, 0.4, 0.2], [1.15, 0.7, 0.4, 0.2], 0.07, 0.3, 2000, {
    wet: 0.5,
    beat: 2.1,
  }),
  paper: V([310, 655, 1240], [0.7, 0.6, 0.3], [0.05, 0.035, 0.02], 1.2, 0.34, 900, { hiss: 0.8 }),
  pin: V([1905, 3320, 4790], [1, 0.7, 0.4], [0.03, 0.022, 0.014], 0.1, 0.14, 100),
  knob: V([720, 1480, 2350, 3700], [0.8, 1, 0.6, 0.3], [0.018, 0.014, 0.009, 0.006], 0.25, 0.26, 600, {
    spread: 0.08,
    n: 3,
  }), // 나무 공
  dull: V([96, 172, 318, 560, 905], [0.8, 0.9, 0.75, 0.4, 0.18], [0.045, 0.038, 0.026, 0.015, 0.009], 1.6, 0.31, 1900, {
    spread: 0.06,
    n: 3,
  }), // 고무 공
  pong: V(
    [1160, 1980, 3350, 5200, 7600],
    [1, 0.7, 0.5, 0.35, 0.2],
    [0.0085, 0.007, 0.005, 0.0035, 0.002],
    0.3,
    0.36,
    480,
    { spread: 0.05, n: 4 },
  ), // 속이 빈 껍질
  china: V([1480, 2630, 4120, 6050, 8200], [0.8, 1, 0.7, 0.5, 0.3], [0.13, 0.1, 0.07, 0.045, 0.03], 0.07, 0.2, 900, {
    n: 3,
    spread: 0.06,
    wet: 0.4,
  }), // 꽃병·컵·화분
  pane: V([1120, 2090, 3370, 5120], [1, 0.8, 0.5, 0.3], [0.06, 0.045, 0.03, 0.018], 0.12, 0.2, 900, {
    n: 2,
    spread: 0.05,
    wet: 0.35,
  }), // 창유리·전구
  floor: V(
    [84, 142, 236, 410, 720, 1240],
    [1, 0.9, 0.7, 0.45, 0.3, 0.15],
    [0.09, 0.07, 0.05, 0.034, 0.022, 0.014],
    0.7,
    0.5,
    5200,
    { n: 2 },
  ), // 마룻바닥
  spark: V([6200, 9100], [0.3, 0.2], [0.002, 0.002], 0.03, 0.05, 100, { hiss: 1.2 }),
};
/** 부딪힌 두 재질(이름순) → 음색 */
const PAIR = {
  'domino|domino': 'tock',
  'desk|domino': 'clack',
  'domino|wood': 'clack',
  'block|desk': 'thud',
  'block|domino': 'block',
  'block|block': 'block',
  'block|felt': 'thud',
  'block|wood': 'knock',
  'block|steel': 'strike',
  'wood|wood': 'knock',
  'steel|wood': 'wood',
  'rail|steel': 'rail',
  'gong|steel': 'gong',
  'cup|wood': 'cup',
  'cup|felt': 'soft',
  'felt|glass': 'soft',
  'glass|glass': 'glass',
  'glass|wood': 'glassWood',
  'funnel|glass': 'funnel',
  'glass|tin': 'tin',
  'tin|wood': 'clunk',
  'desk|tin': 'clunk',
  'steel|steel': 'click',
  'bell|steel': 'bell',
  'copper|steel': 'bowl',
  'scroll|scroll': 'paper',
};

/** 추가한 공이 닿은 물체 → 그 물체가 내는 소리. 이름순 조합(PAIR)에 없을 때 쓴다 */
const STRUCK = {
  desk: 'wood',
  wood: 'wood',
  block: 'block',
  domino: 'tock',
  cup: 'cup',
  felt: 'soft',
  book: 'soft',
  rug: 'soft',
  wall: 'soft',
  floor: 'floor',
  ceramic: 'china',
  pane: 'pane',
  metal: 'pin',
  brass: 'pin',
  bell: 'bell',
  gong: 'gong',
  tin: 'tin',
  funnel: 'funnel',
  copper: 'bowl',
  rail: 'rail',
  steel: 'click',
  glass: 'glass',
  ball: 'knob',
  rubber: 'dull',
  pong: 'pong',
  scroll: 'paper',
};
/** 공 자체의 소리와, 상대를 울리는 힘. 부드러운 공은 오래 닿아 있어서 상대의 높은 진동을 일으키지 못한다(low 위쪽을 깎는다) */
const OWN = {
  steel: { hit: 1 },
  glass: { v: 'glass', own: 0.7, hit: 0.9 },
  ball: { v: 'knob', own: 1, hit: 0.75, low: 5200 },
  rubber: { v: 'dull', own: 1, hit: 0.5, low: 780 },
  pong: { v: 'pong', own: 1, hit: 0.5, low: 4200 },
  finger: { hit: 0.75, low: 2600 },
};
/** 부딪힌 사건 → 낼 소리 목록 [{ v 음색, g 세기, k 높이 배율, wet 잔향, low 깎을 높이 }] */
export function voicesOf(ev) {
  const pair = [ev.sa, ev.sb].sort().join('|'),
    out = [],
    add = (voiceName, impulse, opts = {}) => {
      const voiceDef = VOICES[voiceName],
        volume = voiceDef.g * Math.min(1.7, (impulse / voiceDef.j) ** 0.72) * (opts.hit ?? 1);
      if (volume >= 0.012) out.push({ v: voiceName, g: volume, k: 1, wet: voiceDef.wet, ...opts });
    },
    bar = ev.na ?? ev.nb ?? 0;
  if (pair === 'bar|steel') return [{ v: `bar${bar}`, g: 0.21, k: 1, wet: 0.45 }];
  if (PAIR[pair]) {
    const voiceName = PAIR[pair],
      big = /^grow(\d)/.exec(ev.a) ?? /^grow(\d)/.exec(ev.b);
    add(voiceName, ev.j, { k: big && voiceName === 'block' ? 1.5 / 1.2 ** +big[1] : 1 });
    return out;
  }
  let [striker, partner] = [ev.sa, ev.sb];
  if (!OWN[striker] || (OWN[partner] && striker === 'steel')) [striker, partner] = [partner, striker];
  const strikerDef = OWN[striker];
  if (!strikerDef) return out; // A: 가서 부딪힌 공(또는 손가락)  B: 상대
  if (partner === 'bar')
    out.push({
      v: `bar${bar}`,
      g: 0.21 * strikerDef.hit * Math.min(1, (ev.j / 900) ** 0.6),
      k: 1,
      wet: 0.45,
      low: strikerDef.low,
    });
  else if (STRUCK[partner]) add(STRUCK[partner], ev.j, { hit: strikerDef.hit, low: strikerDef.low });
  if (strikerDef.v && !(partner === striker)) add(strikerDef.v, ev.j, { hit: strikerDef.own });
  return out;
}

const norm = (samples, peak = 1) => {
  let maxAbs = 1e-9;
  for (const x of samples) maxAbs = Math.max(maxAbs, Math.abs(x));
  for (let i = 0; i < samples.length; i++) samples[i] *= peak / maxAbs;
  return samples;
};
/** 감쇠하는 사인파를 더한다. 접촉 시간 c 의 반사인 힘으로 두드렸을 때 각 진동이 일어나기 쉬운 정도도 곱한다 */
export function strikeWave(voice, sampleRate, pitchScale = 1, seed = 1) {
  const rand = rng(seed),
    count = Math.ceil(sampleRate * Math.min(5, Math.max(0.03, ...voice.t) * 6.2)),
    out = new Float32Array(count),
    contactSec = voice.c / 1000;
  voice.f.forEach((baseHz, i) => {
    const jit = 1 + (rand() - 0.5) * 0.014,
      hz = baseHz * pitchScale * jit;
    if (hz > sampleRate * 0.45) return;
    const x = 2 * hz * contactSec,
      force = Math.abs(Math.abs(x - 1) < 1e-3 ? Math.PI / 4 : Math.cos((Math.PI * x) / 2) / (1 - x * x)),
      lines = voice.beat
        ? [
            [hz - voice.beat / 2, 0.55],
            [hz + voice.beat / 2, 0.45],
          ]
        : [[hz, 1]]; // 미세한 뒤틀림으로 둘로 갈라진 진동이 맥놀이를 만든다
    for (const [lineHz, weight] of lines) {
      // 점화식 y[n] = 2ρcosω y[n-1] − ρ² y[n-2]
      const omega = (2 * Math.PI * lineHz) / sampleRate,
        rho = Math.exp(-1 / (voice.t[i] * sampleRate)),
        feedback1 = 2 * rho * Math.cos(omega),
        feedback2 = rho * rho;
      let prev1 = 0,
        prev2 = -(voice.a[i] * weight * (force + 0.02) * Math.sin(omega)) / rho;
      for (let idx = 0; idx < count; idx++) {
        const y = feedback1 * prev1 - feedback2 * prev2;
        prev2 = prev1;
        prev1 = y;
        out[idx] += y;
      }
    }
  });
  norm(out, 1);
  if (voice.hiss) {
    let smoothed = 0;
    for (let idx = 0; idx < count; idx++) {
      smoothed += (rand() * 2 - 1 - smoothed) * 0.5;
      out[idx] += smoothed * voice.hiss * Math.exp(-idx / (sampleRate * 0.02));
    }
  }
  const fade = Math.min(count, Math.round(sampleRate * 0.004));
  for (let idx = 0; idx < fade; idx++) out[count - 1 - idx] *= idx / fade; // 끝부분의 턱(불연속)을 없앤다
  return norm(out, 1);
}
/** 구르는 소리의 원재료: 작은 충돌을 무작위 간격으로 늘어놓고 표면의 울림을 입힌다. 이음매 없이 반복할 수 있다 */
export function rollWave(modes, sampleRate, seconds, density, seed) {
  const rand = rng(seed),
    count = Math.round(sampleRate * seconds),
    dry = new Float32Array(count),
    out = new Float32Array(count);
  for (let i = 0; i < seconds * density; i++)
    dry[Math.floor(rand() * count)] += (rand() * 2 - 1) * (0.3 + rand() ** 3 * 1.6);
  for (const [hz, tau, amp] of modes) {
    const omega = (2 * Math.PI * hz) / sampleRate,
      rho = Math.exp(-1 / (tau * sampleRate)),
      feedback1 = 2 * rho * Math.cos(omega),
      feedback2 = rho * rho,
      drive = amp * Math.sin(omega);
    let prev1 = 0,
      prev2 = 0;
    for (let pass = 0; pass < 2; pass++)
      for (let idx = 0; idx < count; idx++) {
        const y = feedback1 * prev1 - feedback2 * prev2 + drive * dry[idx];
        prev2 = prev1;
        prev1 = y;
        if (pass) out[idx] += y;
      }
  }
  return norm(out, 0.9);
}
/** 작은 방의 울림: 처음 몇 번의 반사와, 높은 음일수록 빨리 사라지는 꼬리 */
export function roomWave(sampleRate) {
  const rand = rng(77),
    count = Math.round(sampleRate * 1.25),
    channels = [new Float32Array(count), new Float32Array(count)];
  for (const side of [0, 1]) {
    const samples = channels[side];
    let low = 0,
      mid = 0;
    for (let idx = Math.round(sampleRate * 0.012); idx < count; idx++) {
      const sec = idx / sampleRate,
        white = rand() * 2 - 1;
      low += (white - low) * 0.08;
      mid += (white - mid) * 0.35;
      samples[idx] =
        0.9 * low * Math.exp(-sec / 0.26) +
        0.35 * (mid - low) * Math.exp(-sec / 0.19) +
        0.12 * (white - mid) * Math.exp(-sec / 0.09);
    }
    for (const [delay, amp] of [
      [0.0061, 0.5],
      [0.0093, -0.4],
      [0.0137, 0.34],
      [0.0182, -0.26],
      [0.0239, 0.22],
      [0.0313, 0.16],
    ])
      samples[Math.round(sampleRate * delay * (side ? 1.07 : 0.96))] += amp * 0.5;
  }
  return channels;
}

// 구르는 소리: 표면의 울림(modes)은 그대로이고, 빠를수록 잔 요철에 빨리 부딪히므로 높은 음까지(lo → hi Hz) 나온다
const ROLL = {
  rail: {
    modes: [
      [610, 0.0032, 0.7],
      [1340, 0.0036, 0.9],
      [2470, 0.0028, 0.9],
      [3900, 0.0021, 0.7],
      [5610, 0.0015, 0.5],
    ],
    density: 6200,
    g: 0.3,
    ref: 115,
    lo: 1100,
    hi: 8200,
    p: 1.1,
  },
  wood: {
    modes: [
      [190, 0.006, 0.8],
      [330, 0.005, 1],
      [620, 0.003, 0.7],
      [1150, 0.002, 0.4],
      [2100, 0.0014, 0.2],
    ],
    density: 2600,
    g: 0.22,
    ref: 55,
    lo: 420,
    hi: 2900,
    p: 1.2,
  },
  funnel: {
    modes: [
      [412, 0.03, 0.4],
      [908, 0.024, 0.6],
      [1583, 0.014, 0.6],
      [2446, 0.007, 0.5],
      [3490, 0.004, 0.3],
    ],
    density: 3200,
    g: 0.17,
    ref: 60,
    lo: 700,
    hi: 4600,
    p: 1.2,
  },
  hollow: {
    modes: [
      [820, 0.004, 0.8],
      [1650, 0.003, 1],
      [2900, 0.002, 0.7],
      [4700, 0.0014, 0.4],
    ],
    density: 1500,
    g: 0.15,
    ref: 60,
    lo: 900,
    hi: 5200,
    p: 1.2,
  },
  paper: {
    modes: [
      [1800, 0.0016, 1],
      [3600, 0.001, 0.8],
      [900, 0.002, 0.4],
    ],
    density: 9000,
    g: 0.34,
    ref: 120,
    lo: 1500,
    hi: 6500,
    p: 1,
  },
};

export class Sound {
  constructor(tape) {
    this.on = true;
    this.ctx = null;
    this.live = null;
    this.setTape(tape);
  }
  setTape(tape) {
    this.tape = tape;
    // 소리를 낼 사건 목록. 처음 0.1 초는 놓아둔 물체가 자리 잡는 미세한 접촉뿐이라 소리를 내지 않는다
    const list = [{ t: 1000, v: 'pin', g: 0.14, x: -105, z: -20 }];
    for (const ev of tape.events) {
      if (ev.t < 100) continue;
      if (ev.type === 'circuit') {
        if (ev.on) list.push({ t: ev.t, v: 'spark', g: 0.035, x: ev.x, z: ev.z });
        continue;
      }
      if (ev.type !== 'hit') continue;
      if (ev.sa === 'bar' || ev.sb === 'bar' || PAIR[[ev.sa, ev.sb].sort().join('|')])
        for (const voice of voicesOf(ev)) list.push({ t: ev.t, x: ev.x, z: ev.z, ...voice });
    }
    list.sort((a, b) => a.t - b.t);
    // 같은 순간의 같은 소리는 하나로 합친다(소리 세기는 제곱합으로 더한다)
    this.list = [];
    for (const note of list) {
      const prev = this.list.at(-1);
      if (prev && prev.v === note.v && note.t - prev.t <= 3 && Math.abs(prev.x - note.x) < 12) {
        prev.g = Math.hypot(prev.g, note.g);
        continue;
      }
      this.list.push(note);
    }
    // 구르는 소리: 면의 종류별로 영향이 가장 큰 공의 속도를 모은다
    const count = Math.max(...tape.rolls.map((roll) => roll.n));
    this.every = tape.rolls[0].every;
    this.levels = {};
    const put = (key, ids, surfs) => {
      const curve = (this.levels[key] = new Float32Array(count));
      for (const roll of tape.rolls)
        if (ids.test(roll.id))
          for (let i = 0; i < roll.n; i++)
            if (surfs.includes(SURFACES[roll.surf[i]]))
              curve[i] = Math.hypot(curve[i], (roll.level[i] * 1.2) / ROLL[key].ref);
    };
    put('rail', /^ball/, ['rail', 'copper']);
    put('wood', /^(marble|ballB|red)/, ['wood', 'other', 'tin']);
    put('funnel', /^marble/, ['funnel']);
    const paper = (this.levels.paper = new Float32Array(count));
    for (let i = 1; i < count; i++)
      paper[i] =
        Math.max(
          0,
          (tape.scalar('scroll', i * this.every) - tape.scalar('scroll', (i - 1) * this.every)) / (this.every / 1000),
        ) / ROLL.paper.ref;
    for (const key in this.levels) {
      const curve = this.levels[key];
      for (let i = 1; i < count; i++) curve[i] = Math.max(curve[i], curve[i - 1] * 0.8);
    } // 잠깐 떨어진 틈에서 소리가 끊기지 않도록
  }

  /** 파형을 모두 계산해 둔다. 음색 하나마다 pause() 로 화면에 차례를 넘긴다. AudioContext 는 아직 필요 없다 */
  async synth(sampleRate = 48000, pause = async () => {}) {
    const buf = (...channels) => {
      const buffer = new AudioBuffer({
        length: channels[0].length,
        numberOfChannels: channels.length,
        sampleRate: sampleRate,
      });
      channels.forEach((x, i) => buffer.copyToChannel(x, i));
      return buffer;
    };
    this.bufs = {};
    for (const [name, voice] of Object.entries(VOICES)) {
      const variants = voice.n ?? 1;
      this.bufs[name] = Array.from({ length: variants }, (_, i) =>
        buf(
          strikeWave(
            voice,
            sampleRate,
            1 + (variants > 1 ? (i / (variants - 1) - 0.5) * (voice.spread ?? 0) : 0),
            100 + i,
          ),
        ),
      );
      await pause();
    }
    // 음판: 양 끝이 자유로운 막대의 고유 진동비 1 : 2.756 : 5.404 : 8.933. 긴 막대(낮은 음)일수록 오래 울린다
    for (const [i, name] of MELODY.entries()) {
      const baseHz = freq(name),
        decayScale = 1500 / baseHz;
      this.bufs[`bar${i}`] = [
        buf(
          strikeWave(
            V(
              [1, 2.756, 5.404, 8.933].map((x) => x * baseHz),
              [1, 0.34, 0.16, 0.06],
              [1.7 * decayScale, 0.5 * decayScale, 0.17 * decayScale, 0.07 * decayScale],
              0.13,
              1,
              1,
            ),
            sampleRate,
            1,
            300 + i,
          ),
        ),
      ];
      if (i % 4 === 3) await pause();
    }
    this.loops = {};
    for (const [i, [kind, spec]] of Object.entries(ROLL).entries()) {
      this.loops[kind] = buf(rollWave(spec.modes, sampleRate, 2.3, spec.density, 500 + i));
      await pause();
    }
  }
  /** 출력까지의 배선. ctx 는 AudioContext 또는 OfflineAudioContext */
  connect(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 1 : 0;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 8;
    lim.ratio.value = 7;
    lim.attack.value = 0.002;
    lim.release.value = 0.16;
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 38;
    const out = ctx.createGain();
    out.gain.value = 1.5;
    const impulse = roomWave(ctx.sampleRate),
      room = new AudioBuffer({ length: impulse[0].length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
    impulse.forEach((x, i) => room.copyToChannel(x, i)); // 잔향 파형만은 출력과 샘플링 주파수가 같아야 받아들여진다
    this.wet = ctx.createConvolver();
    this.wet.normalize = true;
    this.wet.buffer = room;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 1.1;
    this.mix = ctx.createGain();
    this.mix.connect(this.master);
    this.wet.connect(wetGain).connect(this.master);
    this.master.connect(highpass).connect(out).connect(lim).connect(ctx.destination);
  }

  setOn(enabled) {
    this.on = enabled;
    if (this.master) this.master.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.03);
  }

  /** 테이프의 시각 t(밀리초)부터 속도 rate 로 소리를 내기 시작한다. at 은 그 순간의 오디오 시계 시각. pitch 는 음 높이 배율(슬로 재생에서는 낮아진다) */
  play(time, rate, { at: startAt = this.ctx.currentTime + 0.06, pitch = 1 } = {}) {
    this.stop();
    if (!this.ctx) return;
    const layer = this.#open(Object.keys(this.levels), startAt, pitch);
    Object.assign(layer, {
      t0: time,
      at: startAt,
      rate,
      pitch,
      i: this.list.findIndex((note) => note.t >= time - 0.5),
      step: Math.max(0, Math.ceil(time / this.every)),
    });
    if (layer.i < 0) layer.i = this.list.length;
  }
  /** 출력을 만들고, 구르는 소리(kinds)를 음량 0 으로 돌리기 시작한다 */
  #open(kinds, startAt, pitch) {
    const { ctx } = this,
      dry = ctx.createGain(),
      wet = ctx.createGain();
    dry.connect(this.mix);
    wet.connect(this.wet);
    const layer = (this.live = { dry, wet, rolls: {} });
    for (const kind of kinds) {
      const src = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain(),
        panner = ctx.createStereoPanner();
      src.buffer = this.loops[kind];
      src.loop = true;
      filter.type = 'lowpass';
      filter.Q.value = 0.3;
      filter.frequency.value = ROLL[kind].lo;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(panner);
      panner.connect(dry);
      const wetSend = ctx.createGain();
      wetSend.gain.value = 0.25;
      panner.connect(wetSend).connect(wet);
      src.playbackRate.value = pitch;
      src.start(startAt, 0.1);
      layer.rolls[kind] = { s: src, f: filter, g: gain, p: panner };
    }
    return layer;
  }
  /** 하나를 울린다 */
  #ring(layer, note, i, startAt, pan, pitch) {
    const { ctx } = this,
      variants = this.bufs[note.v],
      src = ctx.createBufferSource(),
      gain = ctx.createGain(),
      panner = ctx.createStereoPanner(),
      [leftRight, near] = pan(note.x, note.z);
    src.buffer = variants[(Math.imul(i + 1, 2654435761) >>> 8) % variants.length];
    src.playbackRate.value = (note.k ?? 1) * pitch;
    gain.gain.value = note.g * (0.55 + 0.45 * near);
    panner.pan.value = leftRight * 0.75;
    if (note.low) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 0.4;
      filter.frequency.value = note.low;
      src.connect(filter).connect(gain);
    } else src.connect(gain);
    gain.connect(panner);
    panner.connect(layer.dry);
    const wetSend = ctx.createGain();
    wetSend.gain.value = (note.wet ?? 0.22) * (1.3 - 0.5 * near);
    panner.connect(wetSend).connect(layer.wet);
    src.start(startAt);
  }
  stop() {
    const layer = this.live;
    if (!layer) return;
    this.live = null;
    const now = this.ctx.currentTime;
    layer.dry.gain.setTargetAtTime(0, now, 0.025);
    layer.wet.gain.setTargetAtTime(0, now, 0.025);
    for (const kind in layer.rolls) layer.rolls[kind].s.stop(now + 0.2);
    setTimeout(() => {
      layer.dry.disconnect();
      layer.wet.disconnect();
    }, 400);
  }
  /** 조금 앞의 사건까지 예약한다. pan(x, z) 는 지금 카메라에서 본 좌우(-1~1)와 가까움(0~1) */
  update(pan, ahead = 0.28) {
    const layer = this.live;
    if (!layer) return;
    const { ctx } = this,
      until = layer.t0 + (ctx.currentTime + ahead - layer.at) * 1000 * layer.rate,
      when = (time) => layer.at + (time - layer.t0) / 1000 / layer.rate;
    for (; layer.i < this.list.length && this.list[layer.i].t < until; layer.i++) {
      const note = this.list[layer.i];
      this.#ring(layer, note, layer.i, Math.max(ctx.currentTime, when(note.t)), pan, layer.pitch);
    }
    const steps = this.levels.rail.length,
      hop = Math.max(1, Math.round(2 * layer.rate)); // 20 밀리초마다 구르는 소리의 크기와 높이를 바꾼다
    for (; layer.step < steps && layer.step * this.every < until; layer.step += hop)
      for (const kind in layer.rolls) {
        const level = this.levels[kind][layer.step],
          roll = layer.rolls[kind],
          startAt = Math.max(ctx.currentTime, when(layer.step * this.every));
        const spec = ROLL[kind];
        roll.g.gain.setTargetAtTime(spec.g * Math.min(1.5, level ** spec.p), startAt, 0.014);
        roll.f.frequency.setTargetAtTime(spec.lo + (spec.hi - spec.lo) * Math.min(1.2, level), startAt, 0.03);
      }
    if (layer.step >= steps && !layer.done) {
      layer.done = true;
      for (const kind in layer.rolls)
        layer.rolls[kind].g.gain.setTargetAtTime(0, Math.max(ctx.currentTime, when(steps * this.every)), 0.05);
    }
  }

  // ------------------------------------------------------------ 만지며 놀 때: 일어난 순간에 소리를 낸다
  begin(rate) {
    this.stop();
    if (!this.ctx) return;
    const layer = this.#open(Object.keys(ROLL), this.ctx.currentTime, 1);
    layer.now = true;
    layer.n = 0;
    layer.ring = new Map();
    layer.scroll = 0;
    this.setRate(rate);
  }
  setRate(rate) {
    const layer = this.live;
    if (!layer?.now) return;
    layer.pitch = Math.max(0.35, Math.min(1, rate));
    for (const kind in layer.rolls)
      layer.rolls[kind].s.playbackRate.setTargetAtTime(layer.pitch, this.ctx.currentTime, 0.03);
  }
  /** 백그라운드(Worker)에서 온 사건을 소리 낸다. e.at 은 그 회차 계산의 시작부터 몇 밀리초째인지 */
  strike(events, rate, pan) {
    const layer = this.live;
    if (!layer?.now || !this.on) return;
    const { ctx } = this,
      now = ctx.currentTime,
      list = [];
    for (const ev of events) {
      const delay = Math.min(80, (ev.at ?? 0) / Math.max(0.1, rate || 1)) / 1000;
      if (ev.type === 'circuit') {
        if (ev.on) list.push({ v: 'spark', g: 0.035, x: ev.x, z: ev.z, at: delay });
        continue;
      }
      if (ev.type !== 'hit') continue;
      for (const voice of voicesOf(ev)) {
        const dup = list.find(
          (queued) => queued.v === voice.v && Math.abs(queued.at - delay) < 0.004 && Math.abs(queued.x - ev.x) < 12,
        );
        if (dup) dup.g = Math.hypot(dup.g, voice.g);
        else list.push({ ...voice, x: ev.x, z: ev.z, at: delay });
      }
    }
    list.sort((a, b) => b.g - a.g);
    for (const note of list.slice(0, 26)) {
      const last = layer.ring.get(note.v);
      if (last && now - last.t < 0.03 && note.g < last.g * 0.35) continue;
      layer.ring.set(note.v, { t: now, g: note.g });
      this.#ring(layer, note, layer.n++, now + 0.008 + note.at, pan, layer.pitch);
    } // 큰 소리 직후의 아주 작은 같은 소리는 들리지 않는다
  }
  /** 구르는 소리의 크기를 지금 속도에 맞춘다 */
  roll(head, rate, pan) {
    const layer = this.live;
    if (!layer?.now) return;
    void pan;
    const now = this.ctx.currentTime,
      set = (kind, speed) => {
        const spec = ROLL[kind],
          roll = layer.rolls[kind],
          level = rate > 0 ? speed / spec.ref : 0;
        if (level === roll.v) return;
        roll.v = level;
        roll.g.gain.setTargetAtTime(spec.g * Math.min(1.5, level ** spec.p), now, level > 0 ? 0.02 : 0.035);
        roll.f.frequency.setTargetAtTime(spec.lo + (spec.hi - spec.lo) * Math.min(1.2, level), now, 0.03);
      };
    set('rail', head[AT.rail]);
    set('wood', head[AT.wood]);
    set('funnel', head[AT.funnel]);
    set('hollow', head[AT.hollow]);
    set('paper', Math.max(0, head[AT.scrollV]));
  }
}
