// 화면의 부품: 재생 바, 해설·중력·사진 패널, 끝맺음 한마디
import { CHAPTERS, PLANETS, ABOUT, chapterAt } from './explain.js';
import { bindGestures } from './gestures.js';
import { Hand, FINGER } from './hand.js';
import { PRE } from './player.js';
import { G0 } from '../gravity.js';
import { AT, KINDS } from '../live/kinds.js';

const I = {
  play: '<path class="f" d="M7 4.6v14.8c0 .8.9 1.3 1.6.8l11-7.4a1 1 0 0 0 0-1.6l-11-7.4c-.7-.5-1.6 0-1.6.8z"/>',
  pause: '<path class="f" d="M6.5 4.5h3.6v15H6.5zM13.9 4.5h3.6v15h-3.6z"/>',
  again: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.6 3.8v4h4"/>',
  auto: '<path d="M3.5 7.5h10v9h-10zM13.5 10.6l6.8-3v8.8l-6.8-3"/>',
  free: '<path d="M12 3.5v17M3.5 12h17M9.6 5.9 12 3.5l2.4 2.4M9.6 18.1l2.4 2.4 2.4-2.4M5.9 9.6 3.5 12l2.4 2.4M18.1 9.6l2.4 2.4-2.4 2.4"/>',
  book: '<path d="M12 6.4C10 5 7 4.6 3.8 4.9v13.4c3.200-.3 6.200.1 8.200 1.500 2-1.400 5-1.800 8.200-1.500V4.900C17 4.600 14 5 12 6.400zM12 6.400v13.400"/>',
  star: '<circle cx="12" cy="12" r="5.6"/><path d="M6.700 14.200C3.700 16 2 17.700 2.400 18.500c.700 1.200 5.600-.600 11-3.900s9.200-6.900 8.500-8.100c-.500-.800-2.700-.400-5.700.800"/>',
  photo: '<path d="M4 7.500h3.600L9.300 5h5.400l1.700 2.500H20v11H4z"/><circle cx="12" cy="12.800" r="3.400"/>',
  on: '<path d="M4 9.500v5h3.200l4.300 3.700V5.800L7.200 9.500zM15 9.200a4 4 0 0 1 0 5.600M17.500 6.700a7.500 7.500 0 0 1 0 10.600"/>',
  off: '<path d="M4 9.500v5h3.200l4.300 3.700V5.800L7.200 9.500zM15.500 9.700l4.600 4.600M20.100 9.700l-4.600 4.600"/>',
  hand: '<path d="M9 13.200V5.100a1.600 1.600 0 0 1 3.200 0v5.500M12.200 10.600V9.400a1.500 1.500 0 0 1 3 0v1.700M15.200 11.100v-.700a1.500 1.500 0 0 1 3 0v1.500M18.200 12.100a1.400 1.400 0 0 1 2.800 0v3.400a5.500 5.500 0 0 1-5.500 5.500h-1.700a5.600 5.600 0 0 1-4.400-2.100L4.900 14.300a1.600 1.600 0 0 1 2.400-2.100L9 13.900"/>',
  stand: '<path d="M4.200 19.500v-13h3.400v13zM10.300 19.500v-13h3.400v13zM16.400 19.500v-13h3.400v13z"/>',
  whole: '<path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4M8.500 10.200h7v3.600h-7z"/>',
  back: '<path d="M9 5.500 4.200 10.300 9 15.100M4.700 10.300h9.800a4.900 4.900 0 0 1 0 9.800H11"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  prev: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  next: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
};
const unit = (vec) => {
  const len = Math.hypot(...vec) || 1;
  return vec.map((x) => x / len);
};
const svg = (icon) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[icon]}</svg>`,
  $ = (selector, scope = document) => scope.querySelector(selector);
const el = (tag, cls, html = '') => {
  const elem = document.createElement(tag);
  if (cls) elem.className = cls;
  elem.innerHTML = html;
  return elem;
};
const TOOLS = ['손가락', '쇠구슬', '유리', '나무', '고무', '탁구공'],
  RATES = [1, 0.5, 0.25, 0]; // 만지며 놀 때의 도구와 빠르기(0은 시간을 멈춘다)
const SLOW = [
    [1, '1×'],
    [0.5, '½×'],
    [0.25, '¼×'],
    [0.1, '⅒×'],
  ],
  sec = (time) => `${(Math.max(0, time) / 1000).toFixed(1)}초`;

export class UI {
  constructor(root, player, { loadTape }) {
    this.root = root;
    this.p = player;
    this.loadTape = loadTape;
    this.panel = null;
    this.chapter = -1;
    this.seen = -1;
    this.planet = PLANETS[2];
    this.tuned = false;
    this.tick = 0;
    this.wake = 0;
    root.innerHTML = `
      <svg class="aim" aria-hidden="true"><path class="halo"/><path class="ring"/><path class="drop"/></svg>
      <div class="cap off"><b></b><span></span></div>
      <p class="hint off" role="status"></p>
      <button class="enter fade">${svg('hand')}만지며 놀기</button>
      <div class="end" hidden></div>
      <section class="sheet" hidden></section>
      <div class="bar fade">
        <div class="time" role="slider" tabindex="0" aria-label="재생 위치" aria-valuemin="0" aria-valuemax="${(player.tape.ms / 1000).toFixed(1)}"><div class="track"><b></b>${CHAPTERS.map((chapter) => `<s style="left:${((chapter.t / player.tape.ms) * 100).toFixed(2)}%"></s>`).join('')}</div><i class="ball"></i><output></output></div>
        <div class="keys"><button data-k="play"></button><button data-k="slow" aria-label="재생 빠르기"><span class="val">1×</span>빠르기</button><button data-k="view"></button><button data-k="book" aria-expanded="false">${svg('book')}원리</button><button data-k="star" aria-expanded="false">${svg('star')}중력</button><button data-k="photo" aria-expanded="false">${svg('photo')}사진</button><button data-k="sound"></button></div>
      </div>
      <div class="deck" hidden>
        <div class="tools" role="radiogroup" aria-label="눌렀을 때 할 일">${TOOLS.map((label, i) => `<button role="radio" data-t="${i}">${i ? `<i style="--n:${i - 1}"></i>` : svg('hand')}${label}</button>`).join('')}</div>
        <div class="keys"><button data-d="go"></button><button data-d="reset">${svg('stand')}되돌리기</button><button data-d="slow" aria-label="시간이 흐르는 빠르기"></button><button data-d="view"></button><button data-d="photo" aria-expanded="false">${svg('photo')}사진</button><button data-d="sound"></button><button data-d="back" aria-label="영상으로 돌아가기">${svg('back')}돌아가기</button></div>
      </div>`;
    this.cap = $('.cap', root);
    this.bar = $('.bar', root);
    this.time = $('.time', root);
    this.sheet = $('.sheet', root);
    this.endCard = $('.end', root);
    this.key = Object.fromEntries([...root.querySelectorAll('.keys button')].map((btn) => [btn.dataset.k, btn]));
    const on = (key, handler) =>
      this.key[key].addEventListener('click', () => {
        handler();
        this.poke();
      });
    on('play', () => {
      this.until = 0;
      this.endCard.hidden = true;
      player.toggle();
    });
    on('slow', () => {
      const i = SLOW.findIndex((x) => x[0] === player.slow);
      this.setSlow(SLOW[(i + 1) % SLOW.length][0]);
    });
    on('view', () => {
      if (player.free) player.release();
      else player.takeOver();
    });
    on('book', () => this.open('book'));
    on('star', () => this.open('star'));
    on('photo', () => this.open('photo'));
    on('sound', () => player.sound.setOn(!player.sound.on));
    this.#bindTime();
    this.#bindKeys();
    this.#bindDeck();
    bindGestures(player.canvas, player, {
      off: () => !!player.live && !player.paused,
      tap: (x, y) => this.#tap(x, y),
      double: (x, y) => {
        const point = player.pick(x, y);
        if (point) {
          player.goTo(point);
          player.focusAt = null;
        }
        this.poke();
      },
      moved: () => this.poke(),
    });
    addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'mouse') this.poke();
    });
    addEventListener('resize', () => this.layout());
    player.on(() => this.update());
    player.ended = () => this.#ended();
    this.layout();
  }
  show() {
    this.root.hidden = false;
    this.layout();
    this.poke();
  }
  poke() {
    this.wake = performance.now();
    this.root.classList.remove('idle');
  }
  setSlow(rate) {
    this.p.setSlow(rate);
    $('.val', this.key.slow).textContent = SLOW.find((x) => x[0] === rate)?.[1] ?? `${rate}×`;
  }

  // ------------------------------------------------------------ 배치
  layout() {
    const winW = innerWidth,
      winH = innerHeight,
      side = winW >= 760 && winW >= winH,
      rootStyle = this.root.style,
      open = !!this.panel;
    this.side = side;
    const sideW = side ? Math.min(400, winW * 0.4) : 0;
    this.root.classList.toggle('open', open);
    rootStyle.setProperty('--side', open && side ? `${sideW}px` : '0px');
    const live = !!this.p.live,
      barH = (live ? this.deck : this.bar).offsetHeight;
    rootStyle.setProperty('--barh', `${barH}px`);
    this.sheet.style.width = side ? `${sideW}px` : '';
    this.p.inset = open
      ? side
        ? { l: 0, r: sideW, t: 0, b: 0 }
        : { l: 0, r: 0, t: 0, b: this.sheet.offsetHeight + barH }
      : { l: 0, r: 0, t: 0, b: 0 };
    if (live && !this.p.inset.b) this.p.inset.b = barH - 14;
    this.p.resize();
    this.wasF = null;
    if (this.panel === 'book') this.#graph();
  }

  // ------------------------------------------------------------ 매 프레임 갱신
  update() {
    const player = this.p;
    if (player.live) return this.#updateLive();
    if (this.until && player.playing && player.t >= this.until) {
      this.until = 0;
      player.pause();
      this.setSlow(1);
    }
    const time = Math.max(0, player.t),
      frac = Math.min(1, time / player.tape.ms),
      now = performance.now(),
      i = player.t < 200 ? -1 : chapterAt(time);
    if (player.playing !== this.wasPlaying || player.t >= player.end !== this.wasEnd) {
      this.wasPlaying = player.playing;
      this.wasEnd = player.t >= player.end;
      const action = player.playing
        ? ['pause', '멈추기']
        : player.t >= player.end
          ? ['again', '한 번 더']
          : ['play', '재생'];
      this.key.play.innerHTML = svg(action[0]) + action[1];
    }
    const free = !!player.free;
    if (free !== this.wasFree) {
      this.wasFree = free;
      this.key.view.innerHTML = svg(free ? 'free' : 'auto') + (free ? '자유' : '자동');
      this.key.view.setAttribute('aria-pressed', free);
      this.key.view.setAttribute(
        'aria-label',
        free ? '시점은 자유. 누르면 자동으로 돌아간다' : '시점은 자동. 누르면 자유롭게 움직일 수 있다',
      );
    }
    const soundOn = player.sound.on;
    if (soundOn !== this.wasSound) {
      this.wasSound = soundOn;
      this.key.sound.innerHTML = svg(soundOn ? 'on' : 'off') + (soundOn ? '소리 켬' : '소리 끔');
      this.key.sound.setAttribute('aria-pressed', !soundOn);
    }
    if (frac !== this.wasF) {
      this.wasF = frac;
      const trackW = this.time.clientWidth,
        x = frac * trackW;
      $('.track b', this.time).style.transform = `scaleX(${frac})`;
      $('.ball', this.time).style.transform = `translateX(${x.toFixed(2)}px) rotate(${(x / 9).toFixed(3)}rad)`;
    }
    // 장면이 바뀌면 제목을 띄우고, 잠시 뒤에 지운다
    if (i !== this.seen) {
      this.seen = i;
      this.capAt = now;
      if (i >= 0) {
        $('b', this.cap).textContent = i + 1;
        $('span', this.cap).textContent = CHAPTERS[i].name;
      }
      if (this.panel === 'book' && !this.pinned && i >= 0) this.#chapter(i);
    }
    const idle = player.playing && !this.panel && !this.drag && now - this.wake > 3200;
    this.root.classList.toggle('idle', idle);
    this.cap.classList.toggle(
      'off',
      i < 0 || this.panel === 'photo' || (this.panel === 'book' && !this.side) || (idle && now - this.capAt > 3000),
    );
    if (this.panel === 'book' && (this.tick++ % 6 === 0 || !player.playing) && this.gt !== player.t) {
      this.gt = player.t;
      this.#graphNow();
    }
    if (this.tick % 30 === 0) this.time.setAttribute('aria-valuenow', (time / 1000).toFixed(1));
  }
  #tap() {
    if (this.panel === 'photo') return this.#focus(...arguments);
    if (this.root.classList.contains('idle') || !this.p.playing) this.poke();
    else this.wake = -1e9;
  }
  #focus(x, y) {
    const point = this.p.pick(x, y);
    if (point) {
      this.p.focusAt = point;
      this.p.still = 0;
      const said = $('.said', this.sheet);
      if (said) said.textContent = '초점을 맞췄습니다';
    }
  }

  #bindTime() {
    const slider = this.time,
      out = $('output', slider),
      player = this.p,
      fracAt = (ev) => {
        const rect = slider.getBoundingClientRect();
        return Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
      };
    const go = (ev) => {
      const frac = fracAt(ev),
        time = frac * player.tape.ms;
      this.endCard.hidden = true;
      player.seek(time);
      out.style.left = `${frac * 100}%`;
      out.textContent = `${sec(time)} ${CHAPTERS[chapterAt(time)].name}`;
    };
    slider.addEventListener('pointerdown', (ev) => {
      slider.setPointerCapture(ev.pointerId);
      this.until = 0;
      this.drag = { play: player.playing };
      player.pause();
      slider.classList.add('drag');
      go(ev);
    });
    slider.addEventListener('pointermove', (ev) => {
      if (this.drag) go(ev);
    });
    const up = () => {
      if (!this.drag) return;
      const { play } = this.drag;
      this.drag = null;
      slider.classList.remove('drag');
      if (play) player.play();
      this.poke();
    };
    slider.addEventListener('pointerup', up);
    slider.addEventListener('pointercancel', up);
  }
  #bindKeys() {
    addEventListener('keydown', (ev) => {
      if (this.root.hidden || ev.ctrlKey || ev.metaKey || ev.altKey || /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
      const player = this.p,
        key = ev.key;
      this.poke();
      if (player.live) {
        if (this.#liveKey(key, ev)) ev.preventDefault();
        return;
      }
      if (key === ' ' && ev.target.tagName !== 'BUTTON') {
        this.endCard.hidden = true;
        player.toggle();
      } else if (key === 'ArrowRight' || key === 'ArrowLeft')
        player.seek(player.t + (key === 'ArrowRight' ? 1 : -1) * (ev.shiftKey ? 1000 / 60 : 1000));
      else if (key === 'm') player.sound.setOn(!player.sound.on);
      else if (/^\d$/.test(key)) player.seek(CHAPTERS[(+key + 9) % 10].t);
      else if (key === 'Escape' && this.panel) this.close();
      else return;
      ev.preventDefault();
    });
  }

  // ------------------------------------------------------------ 패널
  open(name) {
    if (this.panel === name) return this.close();
    if (this.panel) this.#leave();
    this.panel = name;
    this.endCard.hidden = true;
    const sheet = this.sheet;
    sheet.hidden = false;
    sheet.className = `sheet${name === 'book' || name === 'about' ? '' : ' short'}`;
    for (const key of ['book', 'star', 'photo'])
      this.key[key].setAttribute('aria-expanded', key === name || (key === 'book' && name === 'about'));
    this.dk.photo.setAttribute('aria-expanded', name === 'photo');
    this.pinned = false;
    if (name === 'book') this.#book();
    else if (name === 'star') this.#gravity();
    else if (name === 'photo') this.#photo();
    else this.#about();
    this.layout();
  }
  close() {
    this.#leave();
    this.panel = null;
    this.sheet.hidden = true;
    for (const btn of [this.key.book, this.key.star, this.key.photo, this.dk.photo])
      btn.setAttribute('aria-expanded', false);
    this.layout();
    this.poke();
  }
  #leave() {
    if (this.panel === 'photo') {
      this.stop = true;
      this.p.paused = false;
      Object.assign(this.p.look, { aperture: 1, ev: 0, shutter: 0 });
      this.p.focusAt = null;
      this.p.still = 0;
    }
  }
  #head(title, extra = '') {
    return `<header><h2 tabindex="-1">${title}</h2>${extra}<button class="icon" data-close aria-label="닫기">${svg('close')}</button></header>`;
  }
  #wire() {
    $('[data-close]', this.sheet).addEventListener('click', () => this.close());
  }

  #book() {
    this.sheet.innerHTML =
      this.#head(
        '',
        `<button class="icon" data-go="-1" aria-label="이전 장면">${svg('prev')}</button><button class="icon" data-go="1" aria-label="다음 장면">${svg('next')}</button>`,
      ) +
      `<div class="energy"><canvas role="img" aria-label="장치에 남아 있는 위치 에너지의 변화"></canvas><p><span>남아 있는 위치 에너지</span><span></span></p></div><div class="body"></div>`;
    this.#wire();
    for (const btn of this.sheet.querySelectorAll('[data-go]'))
      btn.addEventListener('click', () => {
        const i = this.chapter + +btn.dataset.go;
        this.p.seek(CHAPTERS[i].t);
        this.seen = i;
        this.#chapter(i);
      });
    const canvas = $('canvas', this.sheet),
      go = (ev) => {
        const rect = canvas.getBoundingClientRect();
        this.p.seek(Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width)) * this.p.tape.ms);
      };
    canvas.addEventListener('pointerdown', (ev) => {
      canvas.setPointerCapture(ev.pointerId);
      this.gdrag = true;
      go(ev);
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (this.gdrag) go(ev);
    });
    for (const type of ['pointerup', 'pointercancel'])
      canvas.addEventListener(type, () => {
        this.gdrag = false;
      });
    this.#chapter(Math.max(0, chapterAt(this.p.t)));
  }
  #chapter(i) {
    this.chapter = i;
    const chapter = CHAPTERS[i],
      body = $('.body', this.sheet);
    $('h2', this.sheet).innerHTML = `<small>${i + 1}</small>${chapter.name}`;
    $('[data-go="-1"]', this.sheet).disabled = i === 0;
    $('[data-go="1"]', this.sheet).disabled = i === CHAPTERS.length - 1;
    body.innerHTML = `${chapter.html}<div class="acts"><button class="slowly" data-slow>이 장면을 천천히 보기</button><button class="slowly" data-about>이 작품에 대하여</button></div>`;
    body.scrollTop = 0;
    $('[data-slow]', body).addEventListener('click', () => {
      const [from, to, rate] = chapter.slow;
      this.p.seek(from);
      this.setSlow(rate);
      this.until = to;
      this.p.play();
    });
    $('[data-about]', body).addEventListener('click', () => this.open('about'));
  }
  #about() {
    this.sheet.innerHTML = this.#head('이 작품에 대하여') + `<div class="body">${ABOUT}</div>`;
    this.#wire();
  }

  /** 남은 위치 에너지를 장치 전체에 걸쳐 한 줄의 선으로 보여 준다 */
  #graph() {
    const canvas = $('.energy canvas', this.sheet);
    if (!canvas || !canvas.clientWidth) return;
    const tape = this.p.tape,
      ratio = Math.min(3, devicePixelRatio || 1),
      width = canvas.clientWidth,
      height = canvas.clientHeight,
      ctx = canvas.getContext('2d');
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    const end = tape.scalar('pot', tape.ms);
    this.pot = (time) => Math.max(0, tape.scalar('pot', time) - end);
    this.pot0 = this.pot(0);
    const y = (value) => 5 + (height - 8) * (1 - value / this.pot0),
      line = () => {
        for (let x = 0; x <= width; x += 1) {
          const lineY = y(this.pot((x / width) * tape.ms));
          x ? ctx.lineTo(x, lineY) : ctx.moveTo(x, lineY);
        }
      };
    ctx.strokeStyle = '#3a3026';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height - 0.5);
    ctx.lineTo(width, height - 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgb(208 138 46 / .16)';
    ctx.beginPath();
    line();
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fill();
    ctx.strokeStyle = '#d08a2e';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    line();
    ctx.stroke();
    this.gbase = ctx.getImageData(0, 0, canvas.width, canvas.height);
    this.gy = y;
    this.gt = null;
    this.#graphNow();
  }
  #graphNow() {
    const canvas = $('.energy canvas', this.sheet);
    if (!canvas || !this.gbase) return;
    const tape = this.p.tape,
      ctx = canvas.getContext('2d'),
      time = Math.min(tape.ms, Math.max(0, this.p.t)),
      x = (time / tape.ms) * canvas.clientWidth,
      potNow = this.pot(time),
      kinetic = tape.scalar('kin', time) + tape.scalar('spin', time);
    ctx.putImageData(this.gbase, 0, 0);
    ctx.strokeStyle = 'rgb(243 232 211 / .6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.clientHeight);
    ctx.stroke();
    ctx.fillStyle = '#1c1611';
    ctx.beginPath();
    ctx.arc(x, this.gy(potNow), 6, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#d08a2e';
    ctx.beginPath();
    ctx.arc(x, this.gy(potNow), 4, 0, 7);
    ctx.fill();
    $('.energy p span + span', this.sheet).innerHTML =
      `<b>${potNow.toFixed(0)}</b>mJ · 운동<b>${kinetic.toFixed(1)}</b>mJ`;
  }

  // ------------------------------------------------------------ 중력 실험
  #gravity() {
    let pick = this.planet,
      tuned = this.tuned;
    const sheet = this.sheet;
    sheet.innerHTML =
      this.#head('중력을 바꿔 보기') +
      `<div class="body"><div class="stars" role="radiogroup" aria-label="어디에서 움직일지">${PLANETS.map((planet) => `<button role="radio" data-id="${planet.id}">${planet.name}<small>${(planet.g / 100).toFixed(planet.g < 1000 ? 1 : 1)}m/s²</small></button>`).join('')}</div><p class="say"></p><label class="check" hidden><input type="checkbox"><span></span></label><div class="acts"><button class="go">이 중력으로 움직이기</button></div><p class="note" role="status"></p></div>`;
    this.#wire();
    const say = $('.say', sheet),
      label = $('.check', sheet),
      box = $('input', label),
      draw = () => {
        for (const btn of sheet.querySelectorAll('[role=radio]'))
          btn.setAttribute('aria-checked', btn.dataset.id === pick.id);
        const ratio = Math.sqrt(pick.g / G0),
          earth = pick.id === 'earth';
        label.hidden = earth;
        box.checked = tuned;
        say.innerHTML = earth
          ? '중력만으로 움직이는 물체는 중력이 달라져도 같은 길을 따라갑니다. 달라지는 것은 시간의 흐름뿐입니다. 달, 화성, 목성에서 확인해 볼 수 있습니다.'
          : `같은 길을 ${ratio < 1 ? `지구의 ${(1 / ratio).toFixed(2)}배 시간을 들여` : `지구의 ${((1 / ratio) * 100).toFixed(0)}% 시간 만에`} 따라갑니다. 다만 자석 브레이크만은 중력과 상관없이 작용하므로, 이대로는 실로폰 도중에 박자가 어긋나 불이 켜지지 않습니다. (매달린 것들의 흔들림이 잦아드는 빠르기는 시간에 맞춰 함께 달라진다고 가정했습니다.)`;
        $('span', label).textContent = `자석의 세기를 ${ratio.toFixed(2)}배로 해서 ${pick.name}에 맞추기`;
        this.layout();
      };
    for (const btn of sheet.querySelectorAll('[role=radio]'))
      btn.addEventListener('click', () => {
        pick = PLANETS.find((planet) => planet.id === btn.dataset.id);
        draw();
      });
    box.addEventListener('change', () => {
      tuned = box.checked;
    });
    $('.go', sheet).addEventListener('click', () => this.travel(pick, tuned));
    draw();
  }
  async travel(planet, tuned = false) {
    const note = $('.sheet:not([hidden]) .note[role=status]', this.root),
      earth = planet.id === 'earth';
    if (note) note.textContent = '궤적을 불러오고 있습니다';
    this.p.pause();
    try {
      const tape = await this.loadTape(
        earth ? planet.tape : planet.tape.replace('.bin', tuned ? '-tuned.bin' : '.bin'),
      );
      this.planet = planet;
      this.tuned = tuned;
      this.p.setTape(tape);
      this.p.sound.setTape(tape);
      this.p.setGravity(Math.sqrt(planet.g / G0));
      this.setSlow(1);
      if (this.panel) this.close();
      this.endCard.hidden = true;
      this.p.release();
      this.p.seek(PRE);
      this.p.play();
    } catch {
      if (note) note.textContent = '불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
    }
  }

  // ------------------------------------------------------------ 사진
  #photo() {
    this.p.live ? (this.hand.drop(), (this.p.paused = true)) : this.p.pause();
    this.stop = false;
    const sheet = this.sheet,
      look = this.p.look,
      wide = innerWidth >= innerHeight;
    sheet.innerHTML =
      this.#head('사진 찍기') +
      `<div class="body"><p class="note said" role="status">누른 물체에 초점이 맞습니다. 손가락으로 돌리거나 가까이 다가갈 수도 있습니다.</p>
      <label class="slide">흐림<input type="range" data-l="aperture" min="-3" max="2.6" step="0.1" value="0"><output></output></label><label class="slide">노출 시간<input type="range" data-l="shutter" min="0" max="6" step="1" value="0"><output></output></label><label class="slide">밝기<input type="range" data-l="ev" min="-2" max="2" step="0.1" value="0"><output></output></label>
      <div class="acts"><button class="go" data-shot="0">화면 크기로 저장</button><button class="slowly" data-shot="1">4K로 저장(${wide ? '3840×2160' : '2160×3840'})</button></div><div class="meter" hidden><b></b></div></div>`;
    this.#wire();
    const shut = [0, 2, 4, 8, 17, 33, 67],
      show = () => {
        for (const i of sheet.querySelectorAll('input')) {
          const value = +i.value,
            output = $('output', i.parentNode);
          if (i.dataset.l === 'aperture') {
            look.aperture = value <= -3 ? 0 : 2 ** value;
            output.textContent = value <= -3 ? '없음' : `${look.aperture.toFixed(1)}배`;
          } else if (i.dataset.l === 'shutter') {
            look.shutter = shut[value];
            output.textContent = value ? `1/${Math.round(1000 / shut[value])}초` : '순간';
          } else {
            look.ev = value;
            output.textContent = `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
          }
        }
        this.p.still = 0;
        this.p.key = '';
      };
    for (const i of sheet.querySelectorAll('input')) i.addEventListener('input', show);
    show();
    for (const btn of sheet.querySelectorAll('[data-shot]'))
      btn.addEventListener('click', async () => {
        if (this.shooting) {
          this.stop = true;
          return;
        }
        this.shooting = true;
        this.stop = false;
        const big = btn.dataset.shot === '1',
          [shotW, shotH] = big
            ? wide
              ? [3840, 2160]
              : [2160, 3840]
            : [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)],
          said = $('.said', sheet),
          meter = $('.meter', sheet),
          keep = btn.textContent;
        meter.hidden = false;
        btn.textContent = '중단하기';
        said.textContent = '한 장씩 겹쳐 가며 마무리하고 있습니다';
        this.layout();
        try {
          const blob = await this.p.photo(shotW, shotH, {
            samples: big ? 48 : 96,
            onStep: (frac) => {
              $('b', meter).style.transform = `scaleX(${frac})`;
            },
            stop: () => this.stop,
          });
          if (blob) {
            const anchor = document.createElement('a');
            anchor.href = URL.createObjectURL(blob);
            anchor.download = `rolling-marble-journey-${this.p.live ? 'play' : `${(Math.max(0, this.p.t) / 1000).toFixed(2)}s`}-${shotW}x${shotH}.jpg`;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
            said.textContent = `저장했습니다(${shotW}×${shotH})`;
          } else said.textContent = '중단했습니다';
        } catch (err) {
          console.error(err);
          said.textContent = '찍지 못했습니다. 작은 크기로 다시 해 보세요.';
        }
        this.shooting = false;
        btn.textContent = keep;
        meter.hidden = true;
        this.layout();
      });
  }

  // ------------------------------------------------------------ 만지며 놀기
  #bindDeck() {
    const player = this.p,
      root = this.root;
    this.deck = $('.deck', root);
    this.hintBox = $('.hint', root);
    this.aim = $('.aim', root);
    this.dk = Object.fromEntries([...root.querySelectorAll('[data-d]')].map((btn) => [btn.dataset.d, btn]));
    this.told = new Set();
    this.drops = 0;
    this.hand = new Hand(player.canvas, player, {
      free: () => !!player.live && !player.paused,
      used: (what) => this.#used(what),
    });
    for (const btn of root.querySelectorAll('[data-t]'))
      btn.addEventListener('click', () => this.setTool(+btn.dataset.t));
    $('.enter', root).addEventListener('click', () => this.play());
    player.broken = () => {
      this.#off();
      this.say('계산이 멈춰서 영상으로 돌아왔습니다.\n‘만지며 놀기’를 다시 누르면 처음부터 다시 할 수 있습니다.', 9000);
    };
    const on = (key, handler) => this.dk[key].addEventListener('click', handler);
    on('go', () => this.#go());
    on('reset', () => {
      this.hand.drop();
      player.again(false);
    });
    on('slow', () => {
      const i = RATES.indexOf(player.live.rate);
      this.#rate(RATES[(i + 1) % RATES.length]);
    });
    on('view', () => {
      if (player.free) player.release();
      else player.setView(player.live.view === 'auto' ? 'over' : 'auto');
    });
    on('photo', () => this.open('photo'));
    on('sound', () => player.sound.setOn(!player.sound.on));
    on('back', () => {
      if (this.panel) this.close();
      this.hand.drop();
      player.leave();
      this.#off();
    });
  }
  /** 만지며 놀기 화면으로. 영상 도중이라면 그 순간부터 손을 댈 수 있다 */
  async play() {
    const player = this.p;
    if (this.entering || player.live) return;
    this.entering = true;
    this.until = 0;
    if (this.panel) this.close();
    this.endCard.hidden = true;
    this.root.classList.add('wait');
    let entered = false;
    if (!player.wait || !player.link?.spare) this.say('준비하고 있습니다', 60000);
    try {
      if (this.planet.id !== 'earth') {
        player.pause();
        player.setTape(player.home);
        player.sound.setTape(player.home);
        player.setGravity(1);
        this.setSlow(1);
        this.planet = PLANETS[2];
        this.tuned = false;
        player.seek(PRE);
      }
      entered = await player.touch();
    } catch (err) {
      console.error(err);
    }
    this.entering = false;
    this.root.classList.remove('wait');
    if (!entered) {
      this.say('만지며 놀기를 준비하지 못했습니다.\n인터넷 연결을 확인하고 다시 눌러 주세요.', 9000);
      return;
    }
    this.root.classList.add('live');
    this.bar.hidden = true;
    this.deck.hidden = false;
    this.seen = -1;
    this.cap.classList.add('off');
    this.was = {};
    this.setTool(this.hand.tool, true);
    this.layout();
    if (player.live.rate === 0) this.#tell('frozen');
  }
  /** 영상 화면으로 되돌린다 */
  #off() {
    this.root.classList.remove('live');
    this.bar.hidden = false;
    this.deck.hidden = true;
    this.aim.classList.remove('on');
    this.p.canvas.style.cursor = '';
    this.say('');
    this.wasPlaying = this.wasEnd = this.wasFree = this.wasSound = undefined;
    this.layout();
    this.poke();
  }
  #go() {
    const player = this.p,
      live = player.live;
    this.hand.drop();
    if (live.link.state[AT.started] === 1) player.again(true);
    else {
      if (live.rate === 0) this.#rate(1);
      live.link.do('start');
    }
  }
  #rate(rate) {
    this.p.setRate(rate);
    if (rate === 0) this.#tell('frozen');
  }
  setTool(i, first = false) {
    this.hand.drop();
    this.hand.tool = i;
    for (const btn of this.root.querySelectorAll('[data-t]')) {
      const active = +btn.dataset.t === i;
      btn.setAttribute('aria-checked', active);
      btn.tabIndex = active ? 0 : -1;
    }
    this.p.canvas.style.cursor = i === FINGER ? 'grab' : 'crosshair';
    if (first || i === FINGER) this.#tell(i === FINGER ? 'finger' : 'ball');
  }
  /** 설명은 각각 한 번만 */
  #tell(topic) {
    if (this.told.has(topic)) return;
    this.told.add(topic);
    const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches,
      press = mouse ? '클릭한' : '누른';
    this.say(
      {
        ball: `${press} 곳에 공이 떨어집니다.\n${mouse ? '누른 채로 있으면' : '길게 누르면'} 겨눈 뒤에 떨어뜨릴 수 있습니다.`,
        finger: `패와 공은 집어서 옮길 수 있습니다.\n${mouse ? '클릭하면' : '가볍게 누르면'} 톡 칠 수 있습니다.\n실로폰과 종은 두드리면 소리가 납니다.`,
        start: '‘움직이기’를 누르면 연쇄가 시작됩니다.\n도중에 공을 떨어뜨려도 괜찮습니다.',
        frozen: '시간이 멈춰 있습니다.\n공을 몇 개 놓은 다음, 빠르기를 눌러 움직여 보세요.',
      }[topic],
      7500,
    );
  }
  #used(what) {
    this.poke();
    if (what !== 'tap' && what !== 'hold') return;
    if (++this.drops === 1) this.hintUntil = Math.min(this.hintUntil, performance.now() + 2600);
    if (this.drops === 4 && this.p.live.link.state[AT.started] !== 1) this.#tell('start');
  }
  say(text, ms = 6000) {
    if (text)
      this.hintBox.innerHTML = text
        .split('\n')
        .map((x) => `<span>${x}</span>`)
        .join('');
    this.hintUntil = text ? performance.now() + ms : 0;
    this.hintBox.classList.toggle('off', !text);
  }
  #updateLive() {
    const player = this.p,
      live = player.live,
      head = live.link.state,
      was = this.was,
      put = (key, value, render) => {
        if (was[key] !== value) {
          was[key] = value;
          render(this.dk[key], value);
        }
      };
    if (this.hintUntil && performance.now() > this.hintUntil) this.say('');
    this.hand.tick();
    put('go', head[AT.started] === 1 || live.go > 0, (btn, started) => {
      btn.innerHTML = svg(started ? 'again' : 'play') + (started ? '한 번 더' : '움직이기');
    });
    put('slow', live.rate, (btn, rate) => {
      btn.innerHTML = rate
        ? `<span class="val">${SLOW.find((x) => x[0] === rate)[1]}</span>빠르기`
        : `${svg('pause')}정지 중`;
      btn.setAttribute('aria-pressed', rate === 0);
    });
    put('view', player.free ? 'free' : live.view, (btn, view) => {
      btn.innerHTML =
        svg({ free: 'free', auto: 'auto', over: 'whole' }[view]) + { free: '자유', auto: '자동', over: '전체' }[view];
      btn.setAttribute(
        'aria-label',
        {
          free: '시점은 자유. 누르면 원래대로 돌아간다',
          auto: '시점이 연쇄를 따라간다. 누르면 전체를 비춘 채 움직이지 않는다',
          over: '시점은 전체. 누르면 연쇄를 따라간다',
        }[view],
      );
      btn.setAttribute('aria-pressed', view !== 'auto');
    });
    put('sound', player.sound.on, (btn, soundOn) => {
      btn.innerHTML = svg(soundOn ? 'on' : 'off') + (soundOn ? '소리 켬' : '소리 끔');
      btn.setAttribute('aria-pressed', !soundOn);
    });
    this.#mark(head);
  }
  /** 겨누고 있는 곳의 고리와, 손에 든 공에서 바로 아래로 내린 선 */
  #mark(head) {
    const player = this.p,
      aimSvg = this.aim,
      aiming = head[AT.aim] === 1 && !player.paused;
    if (aiming !== this.marked) {
      this.marked = aiming;
      aimSvg.classList.toggle('on', aiming);
    }
    if (!aiming) return;
    const center = [head[AT.aimP], head[AT.aimP + 1], head[AT.aimP + 2]],
      normal = [head[AT.aimN], head[AT.aimN + 1], head[AT.aimN + 2]],
      cmPerPx = player.ray(0, 0)[2] * Math.max(1, player.depthOf(center)),
      held = head[AT.hand] > 0,
      radius = Math.max(
        (held ? head[AT.handR] : KINDS[Math.max(0, this.hand.tool - 1)].r) * 1.3,
        (this.hand.mouse ? 11 : 24) * cmPerPx,
      ),
      axis = Math.abs(normal[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const axisU = unit([
        normal[1] * axis[2] - normal[2] * axis[1],
        normal[2] * axis[0] - normal[0] * axis[2],
        normal[0] * axis[1] - normal[1] * axis[0],
      ]),
      axisV = [
        normal[1] * axisU[2] - normal[2] * axisU[1],
        normal[2] * axisU[0] - normal[0] * axisU[2],
        normal[0] * axisU[1] - normal[1] * axisU[0],
      ];
    let ringPath = '';
    for (let i = 0; i < 40; i++) {
      const angle = (i / 40) * 2 * Math.PI,
        screenPt = player.project(
          [0, 1, 2].map(
            (j) => center[j] + normal[j] * 0.12 + radius * (Math.cos(angle) * axisU[j] + Math.sin(angle) * axisV[j]),
          ),
        );
      if (!screenPt) return;
      ringPath += `${i ? 'L' : 'M'}${screenPt[0].toFixed(1)} ${screenPt[1].toFixed(1)}`;
    }
    ringPath += 'Z';
    let line = '';
    if (held) {
      const handPt = player.project([head[AT.handP], head[AT.handP + 1] - head[AT.handR], head[AT.handP + 2]]),
        aimPt = player.project(center);
      if (handPt && aimPt)
        line = `M${handPt[0].toFixed(1)} ${handPt[1].toFixed(1)}L${aimPt[0].toFixed(1)} ${aimPt[1].toFixed(1)}`;
    }
    aimSvg.children[0].setAttribute('d', ringPath + line);
    aimSvg.children[1].setAttribute('d', ringPath);
    aimSvg.children[2].setAttribute('d', line);
  }
  #liveKey(key, ev) {
    const player = this.p,
      live = player.live,
      turn = { ArrowLeft: [-26, 0], ArrowRight: [26, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[key];
    if (key === 'Escape') {
      if (this.panel) this.close();
      else this.dk.back.click();
      return true;
    }
    if (this.panel) return false;
    if (ev.target.getAttribute?.('role') === 'radio' && turn) {
      this.setTool((this.hand.tool + (turn[0] + turn[1] > 0 ? 1 : 5)) % 6);
      $(`[data-t="${this.hand.tool}"]`, this.root).focus();
      return true;
    }
    if (turn) player.orbit(...turn);
    else if (/^[1-6]$/.test(key)) this.setTool(+key - 1);
    else if (key === ' ' && ev.target.tagName !== 'BUTTON') this.#rate(live.rate ? 0 : 1);
    else if (key === 'Enter' && ev.target === player.canvas) {
      const [cssW, cssH] = player.css;
      live.link.do(
        'tap',
        ...player.ray(cssW / 2, (cssH - player.inset.b) / 2),
        Math.max(0, this.hand.tool - 1),
        player.lift(),
      );
      this.#used('tap');
    } else if (key === 'g') this.#go();
    else if (key === 'r') player.again(false);
    else if (key === 'm') player.sound.setOn(!player.sound.on);
    else return false;
    return true;
  }

  // ------------------------------------------------------------ 끝
  #ended() {
    if (this.panel) return;
    const card = this.endCard,
      earth = this.planet.id === 'earth',
      lit = this.p.lit;
    this.poke();
    card.hidden = false;
    card.innerHTML = `${lit ? (earth ? '' : `<p>${this.planet.name}에서도 끝까지 움직였습니다.</p>`) : `<p>${this.planet.name}에서는 불이 켜지지 않았습니다.</p>`}<div><button class="go" data-a></button><button class="slowly" data-b></button></div>`;
    const firstBtn = $('[data-a]', card),
      secondBtn = $('[data-b]', card);
    if (lit) {
      firstBtn.textContent = '한 번 더';
      firstBtn.onclick = () => {
        card.hidden = true;
        this.p.play();
      };
      if (earth) {
        secondBtn.textContent = '만지며 놀기';
        secondBtn.onclick = () => this.play();
      } else {
        secondBtn.textContent = '지구로 돌아가기';
        secondBtn.onclick = () => this.travel(PLANETS[2]);
      }
    } else {
      firstBtn.textContent = '자석을 맞추고 한 번 더';
      firstBtn.onclick = () => this.travel(this.planet, true);
      secondBtn.textContent = '지구로 돌아가기';
      secondBtn.onclick = () => this.travel(PLANETS[2]);
    }
  }
}
