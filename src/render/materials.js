// 재질표. 색은 모두 선형 RGB 반사율.
//   cls 0: 나무  1: 금속  2: 기타(도장·천·종이·회반죽 등)  3: 발광
//   a, b: 나무면 춘재(밝음)와 추재(어두움), 금속이면 광낸 면과 흐린 면, 그 외에는 바탕색과 얼룩
//   rough: 표면 거칠기  coat: 니스나 유약의 강도  bump: 요철  k: 재질별 추가 값
const W = (colorA, colorB, width, pore, rough = 0.34, coat = 0.55, bump = 0.5) => ({
  cls: 0,
  a: colorA,
  b: colorB,
  rough,
  coat,
  bump,
  k: [width, pore],
});
const M = (colorA, colorB, rough, bump = 0.4, extra = [0, 0]) => ({
  cls: 1,
  a: colorA,
  b: colorB,
  rough,
  coat: 0,
  bump,
  k: extra,
});
const D = (colorA, colorB, rough, coat = 0, bump = 0.3, extra = [0, 0]) => ({
  cls: 2,
  a: colorA,
  b: colorB,
  rough,
  coat,
  bump,
  k: extra,
});

export const TABLE = {
  desk: W([0.262, 0.142, 0.078], [0.098, 0.047, 0.026], 0.62, 0.55, 0.3, 0.75, 0.35),
  walnut: W([0.222, 0.122, 0.07], [0.098, 0.049, 0.028], 0.4, 0.5),
  cherry: W([0.45, 0.212, 0.099], [0.31, 0.126, 0.055], 0.44, 0.25),
  oak: W([0.5, 0.33, 0.175], [0.32, 0.19, 0.09], 0.34, 0.9, 0.42, 0.4, 0.8),
  beech: W([0.6, 0.39, 0.235], [0.44, 0.255, 0.14], 0.5, 0.35),
  maple: W([0.7, 0.52, 0.335], [0.55, 0.37, 0.205], 0.5, 0.12, 0.3, 0.6, 0.3),
  ash: W([0.64, 0.475, 0.3], [0.35, 0.225, 0.12], 0.36, 0.8, 0.4, 0.45, 0.7),
  birch: W([0.72, 0.565, 0.385], [0.58, 0.42, 0.26], 0.55, 0.15),
  floor: W([0.42, 0.262, 0.142], [0.22, 0.12, 0.06], 0.6, 0.7, 0.42, 0.4, 0.6),
  paint: W([0.68, 0.49, 0.3], [0.5, 0.33, 0.185], 0.42, 0.35, 0.32, 0.6, 0.35), // 염료로 물들인 도미노
  grow: W([0.66, 0.46, 0.28], [0.42, 0.26, 0.14], 0.42, 0.5, 0.32, 0.6, 0.4),
  bark: W([0.2, 0.13, 0.085], [0.09, 0.055, 0.035], 0.3, 0.9, 0.8, 0, 1),

  brass: M([0.91, 0.735, 0.395], [0.62, 0.43, 0.185], 0.2),
  copper: M([0.94, 0.615, 0.455], [0.6, 0.27, 0.15], 0.2, 0.6, [1, 0]), // k0: 망치 자국
  steel: M([0.6, 0.59, 0.57], [0.5, 0.49, 0.47], 0.12, 0.2),
  chrome: M([0.68, 0.69, 0.7], [0.62, 0.63, 0.64], 0.045, 0.08),
  bronze: M([0.93, 0.66, 0.42], [0.72, 0.43, 0.22], 0.1, 0.15),
  nickel: M([0.72, 0.67, 0.6], [0.6, 0.55, 0.48], 0.24),
  tin: M([0.72, 0.72, 0.7], [0.5, 0.5, 0.49], 0.3, 0.6),
  gong: M([0.86, 0.62, 0.3], [0.34, 0.2, 0.09], 0.26, 0.9, [2, 0]), // 두드려 만든 동심원 무늬
  temper: M([0.62, 0.6, 0.57], [0.5, 0.48, 0.45], 0.2, 0.3, [3, 0]), // 뜨임색(템퍼 컬러)

  lacquerRed: D([0.43, 0.022, 0.014], [0.3, 0.012, 0.01], 0.4, 1, 0.12),
  lacquer: D([0.6, 0.36, 0.06], [0.55, 0.32, 0.05], 0.4, 0.8, 0.1),
  feltRed: D([0.36, 0.035, 0.03], [0.24, 0.02, 0.02], 1, 0, 1, [1, 0]), // k0=1: 보풀
  feltGreen: D([0.05, 0.13, 0.08], [0.03, 0.085, 0.05], 1, 0, 1, [1, 0]),
  thread: D([0.66, 0.6, 0.5], [0.5, 0.44, 0.35], 0.9, 0, 0.6, [2, 0]), // k0=2: 꼬임
  cord: D([0.2, 0.12, 0.07], [0.1, 0.06, 0.035], 0.85, 0, 0.8, [2, 0]),
  linen: D([0.72, 0.67, 0.58], [0.6, 0.55, 0.46], 0.95, 0, 0.6, [3, 0]), // k0=3: 직조 결
  cloth: D([0.055, 0.085, 0.16], [0.035, 0.055, 0.11], 0.85, 0, 0.7, [3, 0]),
  rug: D([0.42, 0.33, 0.25], [0.26, 0.19, 0.14], 1, 0, 1, [1, 0]),
  paper: D([0.8, 0.765, 0.69], [0.74, 0.7, 0.62], 0.9, 0, 0.2, [4, 0]), // k0=4: 단면의 결
  book: D([0.3, 0.1, 0.07], [0.22, 0.07, 0.05], 0.7, 0.15, 0.4, [3, 0]),
  plan: D([0.8, 0.765, 0.69], [0.76, 0.72, 0.65], 0.9, 0, 0.1, [5, 0]), // k0=5: 그려 넣은 그림
  blueprint: D([0.035, 0.09, 0.2], [0.03, 0.075, 0.17], 0.85, 0, 0.1, [5, 1]),
  print: D([0.78, 0.74, 0.66], [0.74, 0.7, 0.62], 0.85, 0, 0.1, [5, 2]),
  washi: D([0.79, 0.745, 0.65], [0.74, 0.69, 0.59], 0.92, 0, 0.35, [5, 3]), // 두루마리 종이
  plaster: D([0.74, 0.7, 0.63], [0.7, 0.655, 0.585], 0.95, 0, 0.5, [6, 0]), // k0=6: 미장 벽
  enamel: D([0.76, 0.74, 0.69], [0.73, 0.71, 0.66], 0.45, 0.5, 0.1),
  ceramic: D([0.76, 0.735, 0.68], [0.7, 0.67, 0.61], 0.5, 1, 0.15),
  terracotta: D([0.44, 0.17, 0.085], [0.34, 0.125, 0.06], 0.9, 0, 0.5),
  leaf: D([0.075, 0.16, 0.035], [0.045, 0.1, 0.025], 0.5, 0.35, 0.3, [7, 0]),
  coffee: D([0.02, 0.009, 0.005], [0.02, 0.009, 0.005], 0.3, 1, 0),
  rubber: D([0.02, 0.02, 0.022], [0.015, 0.015, 0.016], 0.7, 0, 0.2),
  cell: D([0.035, 0.04, 0.045], [0.03, 0.033, 0.037], 0.5, 0.7, 0.05),
  bounce: D([0.3, 0.2, 0.12], [0.2, 0.2, 0.18], 0.45, 0.35, 0, [8, 0]), // k0=8: 두 색을 반죽해 섞은 고무(떨어뜨리며 노는 공)
  pong: D([0.83, 0.8, 0.735], [0.81, 0.775, 0.7], 0.42, 0.4, 0, [9, 0]), // k0=9: 탁구공
  sky: { cls: 3, a: [1, 1, 1], b: [1, 1, 1], rough: 1, coat: 0, bump: 0, k: [0, 0] },
  glass: { cls: 4, a: [1, 1, 1], b: [1, 1, 1], rough: 0, coat: 1, bump: 0, k: [0, 0] },
  bulb: { cls: 4, a: [1, 1, 1], b: [1, 1, 1], rough: 0, coat: 1, bump: 0, k: [1, 0] },
  glassPlate: { cls: 4, a: [0.93, 0.98, 0.96], b: [1, 1, 1], rough: 0, coat: 1, bump: 0, k: [2, 0] },
};
export const NAMES = Object.keys(TABLE);

/** 색상 변형(tint 0〜7). [재질, tone] → 바탕색 */
export const VARIANTS = {
  'ceramic/celadon': [0.36, 0.5, 0.44],
  'ceramic/white': [0.76, 0.735, 0.68],
  'enamel/white': [0.8, 0.785, 0.74],
  'enamel/sage': [0.33, 0.4, 0.31],
  'plaster/ceiling': [0.82, 0.8, 0.76],
  'lacquer/ochre': [0.62, 0.36, 0.055],
  'lacquer/teal': [0.035, 0.2, 0.2],
};
export const VARIANT_LIST = Object.keys(VARIANTS);
/** 책등 천의 색 */
export const BOOKS = [
  [0.3, 0.075, 0.05],
  [0.055, 0.1, 0.17],
  [0.36, 0.23, 0.085],
  [0.08, 0.14, 0.09],
  [0.5, 0.45, 0.36],
  [0.17, 0.09, 0.11],
];
/** 도미노 염료. 벽돌색 → 겨자색 → 회녹색 → 쪽빛으로, 줄 순서에 따라 옮겨 간다 */
export const DYES = [
  [0.5, 0.105, 0.05],
  [0.62, 0.235, 0.055],
  [0.62, 0.39, 0.085],
  [0.3, 0.36, 0.17],
  [0.07, 0.24, 0.225],
  [0.035, 0.1, 0.23],
  [0.15, 0.07, 0.19],
];
/** 유리구슬 심지의 색 */
export const GLASS = { cobalt: 0, amber: 1, emerald: 2, ruby: 3, ice: 4, violet: 5 };

/** 부품 → [재질 번호, 색 번호(0〜255)] */
export function materialOf(vis) {
  if (vis.mat === 'wood') {
    if (vis.tone === 'paint') return [NAMES.indexOf('paint'), Math.round((vis.hue ?? 0) * 255)];
    if (vis.tone === 'grow') return [NAMES.indexOf('grow'), (vis.step ?? 0) * 40];
    if (vis.look === 'lacquerRed') return [NAMES.indexOf('lacquerRed'), 0];
    return [NAMES.indexOf(vis.tone ?? 'oak'), 0];
  }
  if (vis.mat === 'felt') return [NAMES.indexOf(vis.look ?? 'feltRed'), 0];
  if (vis.look && TABLE[vis.look])
    return [NAMES.indexOf(vis.look), vis.look === 'temper' ? Math.round((vis.step / 12) * 255) : 0];
  if (vis.mat === 'book' || vis.mat === 'print' || vis.mat === 'blueprint')
    return [NAMES.indexOf(vis.mat), vis.step ?? 0];
  if (vis.mat === 'glass') return [NAMES.indexOf('glass'), GLASS[vis.look] ?? 0];
  const i = NAMES.indexOf(vis.mat);
  if (i < 0) throw new Error(`재질이 없다: ${vis.mat}`);
  const variant = VARIANT_LIST.indexOf(`${vis.mat}/${vis.tone}`);
  return [i, variant + 1];
}

/** 베이크용 평균 색 */
export function averageColor(name, tint) {
  const entry = TABLE[name];
  if (name === 'book') return BOOKS[tint];
  if (
    name !== 'paint' &&
    name !== 'temper' &&
    name !== 'grow' &&
    tint > 0 &&
    VARIANT_LIST[tint - 1]?.startsWith(name + '/')
  )
    return VARIANTS[VARIANT_LIST[tint - 1]];
  if (name === 'paint') {
    const pos = (tint / 255) * (DYES.length - 1),
      i = Math.min(DYES.length - 2, Math.floor(pos)),
      frac = pos - i;
    return DYES[i].map((x, ch) => x + (DYES[i + 1][ch] - x) * frac);
  }
  return entry.a.map((x, ch) =>
    entry.cls === 0
      ? 0.62 * x + 0.38 * entry.b[ch]
      : entry.cls === 1
        ? 0.8 * x + 0.2 * entry.b[ch]
        : 0.6 * x + 0.4 * entry.b[ch],
  );
}
