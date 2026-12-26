// 장치를 설계해 public/assets 에 내보낸다
//   npm run world            … 겉모습 변경만 반영(설계값은 tools/design.json 을 사용)
//   npm run world -- --solve … 착지점과 음판 위치를 다시 푼다
import fs from 'node:fs';
import zlib from 'node:zlib';
import { design, assemble, makeSim } from '../src/machine/world.js';
import { Recorder } from '../src/tape/recorder.js';
import { encodeTape, Tape } from '../src/tape/tape.js';

const at = (relPath) => new URL(relPath, import.meta.url),
  t0 = performance.now(),
  clock = () => `${((performance.now() - t0) / 1000).toFixed(0)}s`;
let dress;
try {
  ({ dress } = await import('../src/machine/dress.js'));
} catch (err) {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
}
const file = at('./design.json');
let d, o;
if (process.argv.includes('--solve') || !fs.existsSync(file)) {
  const result = await design({ log: console.log, dress });
  d = { land: result.land, bars: result.bars, bowl: result.bowl };
  o = result.o;
  fs.writeFileSync(file, JSON.stringify(d, null, 1));
} else {
  d = JSON.parse(fs.readFileSync(file));
  o = assemble({ ...d, dress });
}
fs.mkdirSync(at('../public/assets'), { recursive: true });
fs.writeFileSync(at('../public/assets/world.json'), JSON.stringify(o.world));
const w = o.world;
console.log(
  `강체 ${w.bodies.length} / 충돌체 ${w.bodies.reduce((sum, bodyDef) => sum + bodyDef.colliders.length, 0)} / 겉모습 부품${w.visuals.length} / world.json ${(fs.statSync(at('../public/assets/world.json')).size / 1024).toFixed(0)}KB  ${clock()}`,
);
if (process.argv.includes('--no-tape')) process.exit(0);

// 처음부터 끝까지 돌려 궤적 테이프에 기록한다
const s = await makeSim(JSON.parse(JSON.stringify(w))),
  rec = new Recorder(s, { seconds: 27.5 });
do s.step();
while (rec.capture());
if (!s.lamp.lit || !s.scroll.done) throw new Error('장치가 완주하지 못했다');
const bin = encodeTape(rec.finish({ lit: s.flags.lit })),
  gz = zlib.gzipSync(bin, { level: 9 });
fs.writeFileSync(at('../public/assets/motion.bin'), gz);
// 내보낸 결과를 다시 읽어 원래 계산과의 어긋남을 잰다
const tape = new Tape(bin.buffer),
  p = [0, 0, 0],
  q = [0, 0, 0, 1];
let worst = 0,
  who = '',
  turn = 0,
  whoR = '',
  keys = 0;
for (const track of rec.tracks) {
  const tapeBody = tape.byId.get(track.r.id);
  keys += tapeBody.np + tapeBody.nr;
  for (let i = 0; i < rec.i; i += 3) {
    tape.position(tapeBody, i, p);
    tape.rotation(tapeBody, i, q);
    const posError = Math.hypot(p[0] - track.pos[i * 3], p[1] - track.pos[i * 3 + 1], p[2] - track.pos[i * 3 + 2]);
    if (posError > worst) {
      worst = posError;
      who = `${track.r.id}@${i}ms`;
    }
    const cosHalf = Math.abs(
        q[0] * track.rot[i * 4] +
          q[1] * track.rot[i * 4 + 1] +
          q[2] * track.rot[i * 4 + 2] +
          q[3] * track.rot[i * 4 + 3],
      ),
      angle = 2 * Math.acos(Math.min(1, cosHalf));
    if (angle > turn) {
      turn = angle;
      whoR = `${track.r.id}@${i}ms`;
    }
  }
}
console.log(
  `테이프 ${(gz.length / 1024).toFixed(0)}KB(압축 해제 ${(bin.length / 1024).toFixed(0)}KB)키프레임 ${keys} / 위치 최대 오차 ${(worst * 10).toFixed(3)}mm ${who} / 방향 ${((turn * 180) / Math.PI).toFixed(2)}° ${whoR} / 이벤트${rec.events.length}  ${clock()}`,
);
