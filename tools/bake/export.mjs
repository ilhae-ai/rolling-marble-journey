// 정지 물체의 형상과 UV 전개도를 Blender 에 넘기기 위해 내보낸다.  node tools/bake/export.mjs <출력 위치>
import fs from 'node:fs';
import zlib from 'node:zlib';
import { buildParts } from '../../src/render/parts.js';
import { NAMES, TABLE, averageColor } from '../../src/render/materials.js';
import * as light from '../../src/render/light.js';

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const world = JSON.parse(fs.readFileSync(new URL('../../public/assets/world.json', import.meta.url)));
const { stat: w } = buildParts(world);
const atlas = w.pack(light.ATLAS.width, 2, light.ATLAS.fit);
if (atlas.height > light.ATLAS.height) throw new Error(`UV 전개도가 다 들어가지 않는다(높이 ${atlas.height})`);
// UV 전개도의 구획은 브라우저에서 다시 계산하지 않고 이 결과를 그대로 쓴다(기기마다의 반올림 오차로 배치가 달라지지 않도록)
const rects = new Uint16Array(w.rects.length * 4);
w.rects.forEach((rect, i) => rects.set([rect.x, rect.y | (rect.t ? 0x8000 : 0), rect.w, rect.h], i * 4));
fs.writeFileSync(
  new URL('../../public/assets/charts.bin', import.meta.url),
  zlib.gzipSync(Buffer.from(rects.buffer), { level: 9 }),
);

const slots = new Map(),
  I = [],
  S = [];
for (const [name, indices] of w.groups) {
  if (/glass|pane|sky/.test(name)) continue;
  for (let i = 0; i < indices.length; i += 3) {
    const vertex = indices[i],
      key = `${w.M[vertex]}/${w.T[vertex]}`;
    if (!slots.has(key)) slots.set(key, slots.size);
    I.push(indices[i], indices[i + 1], indices[i + 2]);
    S.push(slots.get(key));
  }
}
const put = (stem, array) =>
  fs.writeFileSync(`${out}/${stem}.bin`, Buffer.from(array.buffer, array.byteOffset, array.byteLength));
const uv = new Float32Array(w.n * 2);
for (let i = 0; i < w.n; i++) {
  uv[i * 2] = w.LM[i * 2] / light.ATLAS.width;
  uv[i * 2 + 1] = 1 - w.LM[i * 2 + 1] / light.ATLAS.height;
}
put('pos', w.P.subarray(0, w.n * 3));
put('nrm', w.N.subarray(0, w.n * 3));
put('uv', uv);
put('idx', Uint32Array.from(I));
put('slot', Uint16Array.from(S));
fs.writeFileSync(
  `${out}/scene.json`,
  JSON.stringify({
    slots: [...slots.keys()].map((slotKey) => {
      const [materialIndex, tint] = slotKey.split('/').map(Number),
        name = NAMES[materialIndex];
      return { name, cls: TABLE[name].cls, color: averageColor(name, tint), rough: TABLE[name].rough };
    }),
    light: {
      SUN: light.SUN,
      SUN_L: light.SUN_L,
      SKY_L: light.SKY_L,
      LAMP_C: light.LAMP_C,
      LAMP_I: light.LAMP_I,
      WINDOW: light.WINDOW,
      PROBES: light.PROBES,
      ATLAS: light.ATLAS,
      DESKMAP: light.DESKMAP,
    },
    bulb: world.marks.bulb,
  }),
);
console.log(`꼭짓점 ${w.n} 삼각형 ${S.length} 재질 ${slots.size} UV 전개도${atlas.width}×${atlas.height}`);
