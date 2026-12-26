// 재료 파일 불러오기
import * as THREE from 'three';
import { Tape } from './tape/tape.js';

const url = (file) => new URL(`assets/${file}`, document.baseURI).href;
const WAIT = 90000; // 재료 하나를 이만큼(밀리초) 기다려도 오지 않으면 그만둔다
/** 받아 오다 실패한 것은 network(연결 문제), 그중 시간이 넘은 것은 slow 로 표시해 안내문을 고를 수 있게 한다 */
const tag = (err, file) =>
  Object.assign(err instanceof Error ? err : new Error(String(err)), {
    network: true,
    slow: err?.name === 'TimeoutError',
    file: file,
  });
async function get(file) {
  let res;
  try {
    res = await fetch(url(file), { signal: AbortSignal.timeout?.(WAIT) });
  } catch (err) {
    throw tag(err, file);
  }
  if (!res.ok) throw tag(new Error(`${file} 파일을 불러올 수 없다(${res.status})`), file);
  return res;
}
/** 받는 도중에 끊기거나 시간이 넘은 것도 연결 문제로 표시한다 */
const body = (file, promise) =>
  promise.catch((err) => {
    throw err?.name === 'TimeoutError' || err?.name === 'AbortError' || err instanceof TypeError ? tag(err, file) : err;
  });
/** gzip 으로 저장해 둔 파일의 압축을 푼다 */
async function unzip(file) {
  const res = await get(file);
  return body(file, new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** 중력을 바꾼 실험의 궤적. 쓸 때 처음 읽는다 */
const tapes = new Map();
export function loadTape(file) {
  if (!tapes.has(file)) {
    const promise = unzip(file).then((buf) => new Tape(buf));
    tapes.set(file, promise);
    promise.catch(() => tapes.delete(file));
  }
  return tapes.get(file);
}

async function image(file, format, size, mips = false) {
  const blob = await body(file, (await get(file)).blob()),
    opt = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  if (size) Object.assign(opt, { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'medium' });
  const bmp = await createImageBitmap(blob, opt),
    texture = new THREE.Texture(bmp);
  texture.format = format;
  texture.type = THREE.UnsignedByteType;
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.generateMipmaps = mips;
  texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if (mips) texture.anisotropy = 4;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  texture.onUpdate = () => {
    texture.onUpdate = null;
    bmp.close();
  }; // GPU 에 다 넘기고 나면 원본 이미지는 놓아준다
  return texture;
}

export async function loadAssets(onStep = () => {}, { small = false } = {}) {
  let done = 0;
  const jobs = [],
    add = (job) => {
      jobs.push(
        job.then((value) => {
          onStep(++done / jobs.length);
          return value;
        }),
      );
    },
    size = small ? [2048, 1024] : null;
  add(get('world.json').then((res) => body('world.json', res.json())));
  add(
    Promise.all(['charts.bin', 'ranges.bin'].map(unzip)).then(([rectsBuf, rangesBuf]) => ({
      rects: new Uint16Array(rectsBuf),
      ranges: new Uint16Array(rangesBuf),
    })),
  );
  add(loadTape('motion.bin'));
  add(unzip('probes.bin').then((buf) => new Uint16Array(buf)));
  add(get('light.json').then((res) => body('light.json', res.json())));
  add(image('day.webp', THREE.RGBAFormat, size));
  add(image('lamp.webp', THREE.RedFormat, size));
  add(image('sun.webp', THREE.RedFormat, size));
  add(image('desk.webp', THREE.RedFormat, small ? [2784, 984] : null, true));
  const [world, charts, tape, probes, light, day, lamp, sun, desk] = await Promise.all(jobs);
  return { world, charts, tape, probes, light, day, lamp, sun, desk };
}
