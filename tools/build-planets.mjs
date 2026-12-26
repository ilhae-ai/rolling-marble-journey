// 중력을 바꿔 돌린 궤적을 내보낸다
//   node tools/build-planets.mjs moon        … 자석은 그대로
//   node tools/build-planets.mjs moon tuned  … 자석의 세기를 √(g/g0) 배로 해 상사 법칙이 전체에 성립하게 한다
import fs from 'node:fs';
import zlib from 'node:zlib';
import { makeSim } from '../src/machine/world.js';
import { Recorder } from '../src/tape/recorder.js';
import { encodeTape } from '../src/tape/tape.js';

const G = { moon: 162.5, mars: 372, jupiter: 2479 },
  [, , id, mode] = process.argv,
  g = G[id];
if (!g) throw new Error('moon / mars / jupiter 중 하나를 지정해야 한다');
const at = (relPath) => new URL(relPath, import.meta.url),
  w = JSON.parse(fs.readFileSync(at('../public/assets/world.json'))),
  k = Math.sqrt(g / w.gravity);
if (mode === 'tuned') for (const field of w.fields) field.rate *= k;
const s = await makeSim(w, { gravity: g }),
  rec = new Recorder(s, { seconds: 27.5 });
do s.step();
while (rec.capture());
const bars = rec.events
    .filter((ev) => ev.type === 'hit' && (ev.na !== undefined || ev.nb !== undefined))
    .map((ev) => ev.na ?? ev.nb),
  lit = s.lamp.lit ? s.flags.lit : null;
const gz = zlib.gzipSync(encodeTape(rec.finish({ lit, gravity: g, k })), { level: 9 }),
  name = `motion-${id}${mode === 'tuned' ? '-tuned' : ''}.bin`;
fs.writeFileSync(at(`../public/assets/${name}`), gz);
console.log(name, `${(gz.length / 1024).toFixed(0)}KB  점등 ${lit !== null}  울린 음판${bars.join(' ')}`);
