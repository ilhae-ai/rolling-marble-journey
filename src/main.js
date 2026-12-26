// 시작: 재료를 불러오고, 장치를 조립하고, 시작 화면에서 본편으로 잇는다
import { loadAssets, loadTape } from './assets.js';
import { Engine, QUALITY } from './render/engine.js';
import { decalAtlas, titleTexture, TITLE } from './render/decals.js';
import { Sound } from './app/sound.js';
import { Player } from './app/player.js';
import { UI } from './app/ui.js';

const $ = (selector) => document.querySelector(selector),
  cover = $('#cover'),
  ball = $('.rail i'),
  say = $('#load p'),
  q = new URLSearchParams(location.search);
let shown = 0;
const progress = (frac, text) => {
  shown = Math.max(shown, frac);
  ball.style.left = `${shown * 100}%`;
  ball.style.setProperty('--turn', `${(shown * ball.parentNode.clientWidth) / 12}rad`);
  if (text) say.textContent = text;
};
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0)); // 화면에 차례를 돌려준다
function fail(text) {
  $('#hud').style.display = 'none';
  $('#load').hidden = $('#ready').hidden = true;
  $('#fail').hidden = false;
  $('#fail p').textContent = text;
  cover.classList.remove('gone');
  cover.hidden = false;
}

async function boot() {
  const canvas = $('#view'),
    probe = document.createElement('canvas').getContext('webgl2');
  if (!probe)
    return fail(
      '이 브라우저에서는 WebGL2를 쓸 수 없어 장치를 그릴 수 없습니다. 최신 Chrome이나 Safari에서 열어 주세요.',
    );
  const px = Number(q.get('px')),
    touch = matchMedia('(pointer: coarse)').matches,
    memory = navigator.deviceMemory,
    max = probe.getParameter(probe.MAX_TEXTURE_SIZE),
    small = q.has('small') || (memory === undefined ? touch : memory < 6) || max < 8192; // 메모리 크기를 알려 주지 않는 브라우저(Safari 등)에서는 터치 기기를 작은 기기로 본다 probe.getExtension('WEBGL_lose_context')?.loseContext();
  if (typeof DecompressionStream !== 'function' || !CanvasRenderingContext2D.prototype.roundRect)
    return fail('이 브라우저는 오래되어 장치를 조립할 수 없습니다. 최신 Chrome, Safari, Firefox 에서 열어 주세요.');
  const fonts = Promise.race([
    document.fonts.load(`40px "Marble Title"`, TITLE).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]); // 글꼴이 늦으면 기다리지 않고 기기의 글꼴로 그린다
  const assets = await loadAssets((frac) => progress(frac * 0.45, '재료를 나르고 있습니다'), { small });
  await fonts;
  assets.decals = decalAtlas(assets.world);
  await breathe();
  assets.title = titleTexture();
  progress(0.5);
  await breathe();
  const engine = new Engine(canvas, QUALITY[q.get('q')] ? q.get('q') : touch || small ? 'low' : 'high');
  let halt = () => {};
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    halt();
    fail('화면 그리기가 멈췄습니다. 다시 불러와 주세요.');
  });
  let stepCount = 0;
  await engine.build(assets, async (text, frac) => {
    progress(0.5 + 0.38 * (1 - Math.exp(-(stepCount += 1) / 7)), text);
    void frac;
    await breathe();
  });
  const sound = new Sound(assets.tape);
  let j = 0;
  await sound.synth(48000, async () => {
    progress(0.88 + 0.11 * Math.min(1, ++j / 32), '소리를 맞추고 있습니다');
    await breathe();
  });
  const player = new Player(engine, assets, sound, {
      maxPixels: px >= 1e5 && px <= 3e7 ? px : touch ? 3.2e6 : 5.2e6,
      maxRatio: touch ? 2.4 : 2,
    }),
    ui = new UI($('#hud'), player, { loadTape });
  halt = () => {
    player.pause();
    sound.ctx?.suspend();
  }; // 화면을 잃으면 뒤에서 소리와 재생이 계속되지 않게 멈춘다
  // 본편에서 처음 쓰는 조합을 미리 한 번씩 그려 둔다(도중에 끊기지 않도록)
  player.scale = 0.5;
  for (const time of [0, 10600, 21600, 26000]) {
    player.t = time;
    player.playing = true;
    player.clock = { t: time, p: performance.now() + 1e6, rate: 0 };
    player.frame(performance.now() + time);
    await breathe();
  }
  player.playing = false;
  player.clock = null;
  player.t = -3200;
  player.scale = touch ? 0.75 : 1;
  player.still = 0;
  player.last = 0;
  player.frames.length = 0;
  progress(1, '준비가 끝났습니다');
  player.start();
  cover.classList.add('live');
  $('#load').hidden = true;
  $('#ready').hidden = false;

  setTimeout(() => player.prepare().catch(() => {}), 400); // 만지며 놀기를 위한 계산을 뒤에서 준비해 둔다
  const start = (withSound, touchIt = false) => {
    sound.on = withSound;
    try {
      const AudioCtor = window.AudioContext ?? window.webkitAudioContext,
        ctx = new AudioCtor({ latencyHint: 'interactive' });
      sound.connect(ctx);
      ctx.resume().then(() => {
        if (player.playing) player.seek(player.t);
        else if (player.live) sound.begin(player.live.rate);
      });
    } catch (err) {
      console.warn('소리를 쓸 수 없습니다', err);
    }
    cover.classList.add('gone');
    setTimeout(() => {
      cover.hidden = true;
    }, 1000);
    ui.show();
    if (touchIt) ui.play();
    else {
      ui.wake = -1e9;
      player.play();
    }
    canvas.focus({ preventScroll: true });
  };
  $('#go').addEventListener('click', () => start(true));
  $('#mute').addEventListener('click', () => start(false));
  $('#play').addEventListener('click', () => start(true, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      player.pause();
      sound.ctx?.suspend();
    } else sound.ctx?.resume();
  });
  // 전화나 다른 앱 때문에 소리 장치가 멈춘 채 돌아오면, 다음에 화면을 만질 때 되살린다
  const wake = () => {
    const ctx = sound.ctx;
    if (!ctx || document.hidden || !$('#fail').hidden || ctx.state === 'running' || ctx.state === 'closed') return;
    ctx
      .resume()
      .then(() => {
        if (player.playing) player.seek(player.t);
      })
      .catch(() => {});
  };
  addEventListener('pointerdown', wake, true);
  addEventListener('keydown', wake, true);
  addEventListener('resize', () => {
    player.resize();
  });
  if (q.has('dev')) Object.assign(window, { player, ui, engine, sound });
}
boot().catch((err) => {
  console.error(err);
  fail(
    err.slow
      ? '재료를 받아 오는 데 너무 오래 걸립니다. 연결 상태가 좋은 곳에서 다시 불러와 주세요.'
      : err.network
        ? '재료를 받아 오지 못했습니다. 인터넷 연결을 확인하고 다시 불러와 주세요.'
        : '이 기기에서는 장치를 조립하지 못했습니다. 다시 불러와도 같다면 다른 브라우저나 기기에서 열어 주세요.',
  );
});
