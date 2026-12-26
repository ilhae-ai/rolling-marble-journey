// 백그라운드(Worker). 물리 계산만 맡아, 화면 그리기를 기다리게 하지 않는다
import { Live } from './live.js';
import { Tape } from '../tape/tape.js';

/** 128bit 를 한 번에 계산하는 명령(SIMD)을 쓸 수 있는지 알아보는 가장 작은 프로그램. 쓸 수 있으면 빠른 버전의 물리 엔진을 불러온다 */
const SIMD = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
]);
let live = null;

async function init({ world, tape }) {
  const mod = await (WebAssembly.validate(SIMD)
      ? import('@dimforge/rapier3d-simd-compat')
      : import('@dimforge/rapier3d-deterministic-compat')),
    rapier = mod.default ?? mod;
  await rapier.init();
  live = new Live(rapier, world, new Tape(tape));
  postMessage({ type: 'ready', size: live.size() });
}
/** 화면 1 프레임분: 만진 내용을 차례로 전달하고, ms 밀리초 진행한 뒤, 자세를 buf 에 써서 돌려준다 */
function step({ ms, real, ops, buf }) {
  const out = ops
    .map(([id, name, ...args]) => {
      const result = live[name](...args);
      return [id, typeof result === 'string' ? result : !!result];
    })
    .filter(([id]) => id);
  live.advance(ms, 26, real);
  live.write(buf);
  postMessage({ type: 'state', buf, events: live.take(), out }, [buf.buffer]);
}
onmessage = async ({ data }) => {
  try {
    data.type === 'init' ? await init(data) : step(data);
  } catch (err) {
    postMessage({ type: 'fail', text: String(err?.stack ?? err) });
  }
};
