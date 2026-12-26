// 재생의 중심. 시계·카메라·렌더 해상도·정지 화면의 누적 촬영을 맡는다.
import * as THREE from 'three';
import { Director, mood, overview } from './director.js';
import { ROOM } from '../machine/dress.js';
import { AT } from '../live/kinds.js';
import { LiveLink } from '../live/link.js';

export const PRE = -3200,
  POST = 3000; // 본편의 앞뒤(밀리초)
const DEG = Math.PI / 180,
  clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x)),
  ease = (x) => x * x * (3 - 2 * x),
  mix = (from, to, frac) => from + (to - from) * frac;
const STILL = 72; // 멈춰 있을 때 누적하는 장수
const TURN = 1500,
  READY = 900,
  IDLE = 2600,
  GLOW = 15000; // TURN: 연쇄의 선두가 이 이상(밀리초) 떨어지면, 경로를 따라가지 않고 그 장면으로 갈아탄다  READY: 출발을 기다리는 시각  IDLE: 연쇄가 멈춘 뒤 전체 시점으로 돌아가기까지  GLOW: 불빛을 감상하는 길이
/** 가장 거친 해상도로도 버거운 기기에서 차례로 생략하는 것 */
const CUTS = [
  (quality) => {
    quality.mirror = Math.min(quality.mirror, 0.25);
  },
  (quality) => {
    quality.dof = 0;
  },
  (quality) => {
    quality.mirror = 0;
  },
];
/** 빈틈없이 흩어지는 점의 수열(R2 수열) */
const spread = (i) => [(0.5 + (i + 1) * 0.7548776662466927) % 1, (0.5 + (i + 1) * 0.5698402909980532) % 1];
/** 정사각형의 점을 밀도를 바꾸지 않고 원판으로 옮긴다. 조리개 구멍 안의 위치에 쓴다 */
function disk([unitX, unitY]) {
  const x = 2 * unitX - 1,
    y = 2 * unitY - 1;
  if (!x && !y) return [0, 0];
  const [radius, angle] =
    Math.abs(x) > Math.abs(y) ? [x, (Math.PI / 4) * (y / x)] : [y, Math.PI / 2 - (Math.PI / 4) * (x / y)];
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

export class Player {
  constructor(engine, assets, sound, { maxPixels = 2.6e6, maxRatio = 2 } = {}) {
    this.e = engine;
    this.canvas = engine.gl.domElement;
    this.world = assets.world;
    this.sound = sound;
    this.maxPixels = maxPixels;
    this.maxRatio = maxRatio;
    this.setTape(assets.tape);
    this.home = assets.tape;
    this.litAt = assets.tape.meta.lit * 1000;
    this.gravity = 1;
    this.slow = 1;
    this.t = PRE;
    this.playing = false;
    this.clock = null;
    this.free = null;
    this.back = null;
    this.inset = { l: 0, r: 0, t: 0, b: 0 };
    this.insetNow = { ...this.inset };
    this.look = { aperture: 1, ev: 0, shutter: 0 }; // 사진 모드 조정값(조리개는 연출 값에 대한 배율, shutter 는 밀리초)
    this.scale = 1;
    this.frames = [];
    this.good = 0;
    this.hold = 0;
    this.still = 0;
    this.key = '';
    this.n = 0;
    this.last = 0;
    this.focusAt = null;
    this.listeners = [];
    this.busy = false;
    this.full = { mirror: engine.q.mirror, dof: engine.q.dof };
    this.lite = { ...this.full };
    this.cut = 0;
    this.eye = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.live = null;
    this.link = null;
    this.wait = null;
    this.paused = false;
    this.resize();
  }
  on(listener) {
    this.listeners.push(listener);
  }
  setTape(tape) {
    this.tape = tape;
    this.e.setTape?.(tape);
    this.director = new Director(tape, this.world);
    this.end = tape.ms + POST;
    this.lit = tape.meta?.lit !== undefined && tape.meta.lit !== null;
    this.still = 0;
  }

  // ------------------------------------------------------------ 시계
  get rate() {
    return this.gravity * this.slow;
  }
  play() {
    if (this.t >= this.end - 1) this.t = PRE;
    this.playing = true;
    this.frames.length = 0;
    this.#start();
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.clock = null;
    this.sound.stop();
    this.still = 0;
  }
  toggle() {
    this.playing ? this.pause() : this.play();
  }
  seek(time) {
    this.t = clamp(time, PRE, this.end);
    this.still = 0;
    if (this.playing) this.#start();
  }
  setSlow(slow) {
    this.slow = slow;
    if (this.playing) this.#start();
  }
  setGravity(scale) {
    this.gravity = scale;
    if (this.playing) this.#start();
  }
  /** 오디오 시계로 예약한 소리와 화면 시계를 맞춘다. 스피커에서 나오기까지의 지연만큼 화면도 기다린다 */
  #start() {
    const ctx = this.sound.ctx,
      now = performance.now();
    let lead = 0;
    if (ctx && ctx.state === 'running') {
      const startAt = ctx.currentTime + 0.06;
      this.sound.play(this.t, this.rate, { at: startAt, pitch: Math.max(0.35, this.slow) });
      lead = 60 + Math.min(300, 1000 * (ctx.outputLatency || ctx.baseLatency || 0));
    } else this.sound.stop();
    this.clock = { t: this.t, p: now + lead, rate: this.rate };
  }

  // ------------------------------------------------------------ 화면 크기
  resize() {
    const cssW = Math.max(2, this.canvas.clientWidth || innerWidth),
      cssH = Math.max(2, this.canvas.clientHeight || innerHeight);
    let ratio = Math.min(this.maxRatio, devicePixelRatio || 1);
    ratio = Math.min(ratio, Math.sqrt(this.maxPixels / (cssW * cssH)));
    const pixelW = Math.round(cssW * ratio),
      pixelH = Math.round(cssH * ratio);
    this.css = [cssW, cssH];
    if (pixelW !== this.W || pixelH !== this.H) {
      this.W = pixelW;
      this.H = pixelH;
      this.e.gl.setSize(pixelW, pixelH, false);
      this.still = 0;
    }
  }
  /** 1 프레임에 걸린 시간에 따라 렌더 해상도를 올리고 내린다. 톤 매핑(현상)은 항상 화면 해상도로 한다 */
  #adapt(dt) {
    if (dt > 400) return;
    const frames = this.frames;
    frames.push(dt);
    if (frames.length < 24) return;
    const median = [...frames].sort((a, b) => a - b)[12];
    frames.length = 0;
    const goal = this.goal ?? 17.5;
    if (median > goal * 1.75 && this.scale <= 0.42 && this.cut < CUTS.length) {
      CUTS[this.cut++](this.lite);
      return;
    }
    if (median > goal * 1.22 && this.scale > 0.42) {
      this.scale = Math.max(0.42, this.scale * clamp(Math.sqrt(goal / median) * 1.02, 0.6, 0.93));
      this.good = 0;
      this.hold = Math.min(40, (this.hold || 4) * 1.6);
    } else if (median < goal * 1.08 && this.scale < 1) {
      if (++this.good > this.hold) {
        this.scale = Math.min(1, this.scale * 1.09);
        this.good = 0;
      }
    } else this.good = 0;
  }

  // ------------------------------------------------------------ 카메라
  /** 패널에 가려지지 않은 영역 */
  #visible() {
    const [cssW, cssH] = this.css,
      i = this.insetNow;
    return {
      w: Math.max(40, cssW - i.l - i.r),
      h: Math.max(40, cssH - i.t - i.b),
      sx: (i.l - i.r) / cssW,
      sy: (i.b - i.t) / cssH,
    };
  }
  camera(time) {
    const visible = this.#visible(),
      [, cssH] = this.css,
      directed = this.live ? this.#watch(visible.w / visible.h) : this.director.at(time, visible.w / visible.h);
    this.auto = directed.at;
    let pose = {
      at: directed.at,
      az: directed.az,
      el: directed.el,
      dist: directed.dist,
      fov: directed.fov,
      aperture: directed.aperture,
    };
    const free = this.free;
    if (free) {
      if (free.follow) for (let i = 0; i < 3; i++) free.at[i] = directed.at[i] + free.off[i];
      pose = { ...free, at: [...free.at], aperture: clamp(free.dist * 0.0034, 0.1, 0.6) };
    } else if (this.back) {
      const frac = ease(clamp((performance.now() - this.back.p) / 900, 0, 1)),
        fromPose = this.back.c;
      if (frac >= 1) this.back = null;
      else {
        let azDiff = (pose.az - fromPose.az) % (2 * Math.PI);
        if (azDiff > Math.PI) azDiff -= 2 * Math.PI;
        if (azDiff < -Math.PI) azDiff += 2 * Math.PI;
        pose = {
          at: pose.at.map((x, i) => mix(fromPose.at[i], x, frac)),
          az: fromPose.az + azDiff * frac,
          el: mix(fromPose.el, pose.el, frac),
          dist: Math.exp(mix(Math.log(fromPose.dist), Math.log(pose.dist), frac)),
          fov: mix(fromPose.fov, pose.fov, frac),
          aperture: mix(fromPose.aperture, pose.aperture, frac),
        };
      }
    }
    this.raw = pose;
    Director.eye(pose, (this.tmp ??= [0, 0, 0]));
    this.eye.set(...this.tmp);
    this.target.set(...pose.at);
    const tone = this.live ? this.#dusk() : mood(time, this.lit),
      focus = this.focusAt ? Math.max(4, this.depthOf(this.focusAt)) : pose.dist;
    return {
      cam: {
        eye: this.eye,
        target: this.target,
        fov: (2 / DEG) * Math.atan((Math.tan((pose.fov * DEG) / 2) * cssH) / visible.h),
        focus,
        aperture: pose.aperture * this.look.aperture,
        shift: [visible.sx, visible.sy],
        ev: tone.ev + this.look.ev,
      },
      m: tone,
    };
  }
  // ------------------------------------------------------------ 만지며 놀기
  /** 백그라운드(Worker)와, 추가한 공을 그릴 준비를 해 둔다. 몇 번을 불러도 된다 */
  prepare() {
    if (this.wait) return this.wait;
    const link = (this.link = new LiveLink(this.world, this.home.buffer, {
      onEvents: (events) => {
        if (this.live) this.sound.strike(events, this.live.rate, this.pan3);
      },
      onFail: () => {
        this.link = this.wait = null;
        if (this.live) {
          this.leave();
          this.broken?.();
        }
      },
    }));
    return (this.wait = Promise.all([link.ready, this.e.balls.prepare()]).then(
      () => link,
      (err) => {
        this.link = this.wait = null;
        throw err;
      },
    ));
  }
  /** 장치에 손을 댈 수 있게 한다. 움직이는 중이면 지금 보이는 순간부터 이어 간다 */
  async touch() {
    const link = await this.prepare(),
      going = this.playing,
      time = clamp(this.t, 0, this.home.ms),
      done = time >= this.home.ms - 1,
      mid = time > READY && !done;
    if (!this.raw) this.camera(this.t);
    this.pause();
    if (!(await link.sync('enter', time, mid))) return false;
    if (done) link.do('reset', true);
    const live = (this.live = {
      link,
      seen: -1,
      same: false,
      t: time,
      over: !mid,
      view: 'auto',
      rate: mid && !going ? 0 : 1,
      dusk: time > this.litAt ? 1 : 0,
      lit: 0,
      calm: 0,
      wait: done ? 300 : 0,
      go: 0,
      used: 0,
      hold: false,
    });
    if (live.over) this.#swing();
    this.free = null;
    this.focusAt = null;
    this.still = 0;
    this.key = '';
    this.frames.length = 0;
    this.sound.begin(live.rate);
    return true;
  }
  /** 기록 재생으로 돌아간다 */
  leave() {
    if (!this.live) return;
    this.back = { c: this.raw, p: performance.now() };
    this.link?.clear();
    this.live = null;
    this.paused = false;
    this.free = null;
    this.focusAt = null;
    this.sound.stop();
    this.t = PRE;
    this.still = 0;
    this.key = '';
    this.last = 0;
  }
  /** 다시 세운다. go 면 다 세워지는 대로 출발시킨다 */
  again(go) {
    const live = this.live;
    live.link.do('reset', true);
    live.go = go ? 950 : 0;
    live.lit = 0;
    live.calm = 0;
    live.wait = 300;
    if (live.rate === 0) this.setRate(1);
    if (!live.over) {
      live.over = true;
      this.#swing();
    }
  }
  setRate(rate) {
    this.live.rate = rate;
    this.sound.setRate(rate);
  }
  setView(view) {
    const live = this.live;
    live.view = view;
    if (view === 'over' && !live.over) {
      live.over = true;
      this.#swing();
    }
  }
  /** 지금 구도에서 다음 구도로 부드럽게 잇는다 */
  #swing() {
    if (!this.free) this.back = { c: this.raw, p: performance.now() };
  }
  /** 연쇄를 따라가는 카메라. 움직이지 않는 동안은 책상 전체를 보여 준다 */
  #watch(aspect) {
    const live = this.live;
    return live.over ? overview(aspect) : this.director.at(live.t, aspect);
  }
  /** 연쇄가 움직이기 시작하면 카메라를 선두로 보낸다. 불이 켜지면 그대로 잠시 감상한다 */
  #chase(dt, fresh) {
    const live = this.live,
      head = live.link.state,
      end = this.home.ms + POST;
    if (live.wait > 0) {
      live.wait -= dt;
      return;
    }
    if (live.view !== 'auto' || live.hold) return;
    let goal = -1; // wait: 다시 세우기가 백그라운드(Worker)에 전달될 때까지의 낡은 알림은 흘려듣는다
    if (live.lit > 0 && live.lit < GLOW) goal = Math.min(end, this.litAt + live.lit);
    else if (head[AT.leading]) goal = head[AT.lead];
    if (goal < 0) {
      live.calm += dt;
      if (live.calm > IDLE && !live.over && !this.free) {
        live.over = true;
        this.#swing();
      }
      return;
    }
    live.calm = 0;
    if (live.over || Math.abs(goal - live.t) > TURN) {
      if (!fresh || performance.now() - live.used < 700) return;
      /* 계속 만지는 동안은 손가락 아래 물체가 달아나지 않도록 카메라를 움직이지 않는다 */ live.over = false;
      live.t = goal;
      this.#swing();
    } else live.t += clamp((goal - live.t) * (1 - Math.exp(-dt / 220)), -4 * dt, 4 * dt);
  }
  /** 전구가 켜지면 방을 어둡게 하고, 잠시 감상한 뒤 다시 낮의 밝기로 돌려 놀 수 있게 한다 */
  #dusk() {
    const dusk = ease(this.live.dusk);
    return { day: 1 + (0.105 - 1) * dusk, sunK: 1 + (0.16 - 1) * dusk, ev: 0.85 * dusk };
  }
  /** 실시간으로 움직이는 세계의 1 프레임. 화면이 바뀌었는지 돌려준다 */
  #step(dt) {
    const live = this.live,
      link = live.link,
      ms = this.paused ? 0 : Math.min(50, dt);
    if (live.go && (live.go -= ms) <= 0) {
      live.go = 0;
      link.do('start');
    }
    link.frame(ms * live.rate, ms);
    const head = link.state,
      lit = head[AT.lit] === 1;
    live.lit = lit ? live.lit + ms : 0;
    const was = live.dusk;
    live.dusk = clamp(live.dusk + (lit && live.lit < GLOW ? ms / 1500 : -ms / 3200), 0, 1);
    const same = head[AT.resting] === 1 || head[AT.frozen] === 1,
      fresh = link.serial !== live.seen,
      moved = fresh && !(same && live.same);
    if (fresh) {
      live.seen = link.serial;
      live.same = same;
    }
    this.#chase(ms, fresh);
    if (moved) this.e.setLive(head, ms / 1000);
    this.sound.roll(head, live.rate, this.pan3);
    return moved || was !== live.dusk;
  }
  /** 화면의 점(CSS px)을 지나는 광선: [시작점, 방향, 1cm 앞에서의 1 픽셀 크기] */
  ray(x, y) {
    const [cssW, cssH] = this.css,
      view = this.e.view,
      proj = view.projectionMatrix.elements,
      dir = new THREE.Vector3(
        ((2 * x) / cssW - 1 + proj[8]) / proj[0],
        (1 - (2 * y) / cssH + proj[9]) / proj[5],
        -1,
      ).transformDirection(view.matrixWorld);
    return [new THREE.Vector3().setFromMatrixPosition(view.matrixWorld).toArray(), dir.toArray(), 2 / (proj[5] * cssH)];
  }
  /** 공간의 점이 화면 어디(CSS px)에 보이는가. 카메라 뒤면 null */
  project(point) {
    const [cssW, cssH] = this.css,
      view = this.e.view,
      local = new THREE.Vector3(...point).applyMatrix4(view.matrixWorldInverse);
    if (local.z > -1) return null;
    local.applyMatrix4(view.projectionMatrix);
    return [(local.x * 0.5 + 0.5) * cssW, (0.5 - local.y * 0.5) * cssH];
  }
  /** 공을 떨어뜨리는 높이. 화면에서 보기에 적당히 위에서 떨어지도록 */
  lift() {
    const pose = this.raw;
    return clamp(0.28 * 2 * Math.tan((pose.fov * DEG) / 2) * pose.dist, 6, 18);
  }

  /** 카메라 방향을 따라 잰 깊이 */
  depthOf(point) {
    const dir = this.target.clone().sub(this.eye).normalize();
    return new THREE.Vector3(...point).sub(this.eye).dot(dir);
  }
  /** 화면의 점(CSS px)에 비친 물체의 공간상 위치 */
  pick(x, y) {
    const [cssW, cssH] = this.css,
      uvX = clamp(x / cssW, 0, 1),
      uvY = clamp(1 - y / cssH, 0, 1),
      z = this.e.post.depthAt(uvX, uvY);
    if (!(z < 600)) return null;
    const view = this.e.view,
      proj = view.projectionMatrix.elements;
    return new THREE.Vector3(((2 * uvX - 1 + proj[8]) * z) / proj[0], ((2 * uvY - 1 + proj[9]) * z) / proj[5], -z)
      .applyMatrix4(view.matrixWorld)
      .toArray();
  }

  /** 자유 시점으로. 지금 구도에서 그대로 이어 간다 */
  takeOver() {
    if (this.free) return this.free;
    this.camera(this.t);
    const pose = this.raw,
      autoAt = this.auto;
    this.back = null; // 만지며 노는 동안은 손가락 아래 물체가 달아나지 않도록 따라가지 않는다
    return (this.free = {
      at: [...pose.at],
      off: pose.at.map((x, i) => x - autoAt[i]),
      az: pose.az,
      el: pose.el,
      dist: pose.dist,
      fov: pose.fov,
      follow: !this.live,
      aim: { az: pose.az, el: pose.el, dist: pose.dist },
    });
  }
  release() {
    if (!this.free) return;
    this.back = { c: this.raw, p: performance.now() };
    this.free = null;
    this.focusAt = null;
    this.still = 0;
  }
  orbit(dx, dy) {
    const aim = this.takeOver().aim,
      sensitivity = 0.0052 * (400 / Math.max(300, Math.min(...this.css)));
    aim.az -= dx * sensitivity;
    aim.el = clamp(aim.el + dy * sensitivity, 0.02, 1.5);
  }
  zoom(factor) {
    const aim = this.takeOver().aim;
    aim.dist = clamp(aim.dist * factor, 9, 300);
  }
  pan(dx, dy) {
    const free = this.takeOver(),
      scale = (2 * Math.tan((free.fov * DEG) / 2) * free.dist) / this.#visible().h,
      cosAz = Math.cos(free.az),
      sinAz = Math.sin(free.az),
      sinEl = Math.sin(free.el),
      cosEl = Math.cos(free.el),
      move = [
        -dx * scale * cosAz - dy * scale * sinAz * sinEl,
        dy * scale * cosEl,
        dx * scale * sinAz - dy * scale * cosAz * sinEl,
      ],
      lo = [-118, 0, -44],
      hi = [118, 62, 44];
    for (let i = 0; i < 3; i++) {
      const x = clamp(free.at[i] + move[i], lo[i], hi[i]),
        moved = x - free.at[i];
      free.at[i] = x;
      free.off[i] += moved;
    }
  }
  /** 가리킨 물체로 다가가, 그곳을 중심으로 돌 수 있게 한다 */
  goTo(point) {
    const free = this.takeOver();
    free.follow = false;
    free.to = point.map((x, i) => clamp(x, [-118, 0, -44][i], [118, 62, 44][i]));
  }
  #moveFree(dt) {
    const free = this.free;
    if (!free) return;
    const frac = 1 - Math.exp(-dt / 70),
      aim = free.aim;
    free.az += (aim.az - free.az) * frac;
    free.el += (aim.el - free.el) * frac;
    free.dist *= (aim.dist / free.dist) ** frac;
    if (free.to) {
      let far = 0;
      for (let i = 0; i < 3; i++) {
        free.at[i] += (free.to[i] - free.at[i]) * frac;
        far = Math.max(far, Math.abs(free.to[i] - free.at[i]));
      }
      if (far < 0.01) free.to = null;
    }
    // 방 안·책상 위를 벗어나지 않는다
    const cosEl = Math.cos(free.el),
      dir = [Math.sin(free.az) * cosEl, Math.sin(free.el), Math.cos(free.az) * cosEl],
      lo = [ROOM.x0 + 9, 1.6, ROOM.z0 + 12],
      hi = [ROOM.x1 - 12, ROOM.y1 - 10, ROOM.z1 - 12];
    let max = 1e9;
    for (let i = 0; i < 3; i++) {
      if (dir[i] > 1e-4) max = Math.min(max, (hi[i] - free.at[i]) / dir[i]);
      else if (dir[i] < -1e-4 && i !== 1) max = Math.min(max, (lo[i] - free.at[i]) / dir[i]);
    }
    if (free.dist > max) free.dist = Math.max(6, max);
    const need = Math.asin(clamp((1.6 - free.at[1]) / free.dist, -1, 1));
    if (free.el < need) free.el = need;
  }

  // ------------------------------------------------------------ 1 프레임
  start() {
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(tick);
  }
  frame(now) {
    if (this.busy) return;
    const dt = this.last ? now - this.last : 16;
    if (dt < 11 && (this.playing || this.live)) return;
    this.last = now;
    this.n++;
    const run = this.live ? this.#step(dt) : this.playing; // 화면이 움직이는 중인가
    if (this.playing) {
      const clock = this.clock;
      this.t = clock.t + Math.max(0, now - clock.p) * clock.rate;
      if (this.t >= this.end) {
        this.t = this.end;
        this.pause();
        this.ended?.();
      }
    }
    // 패널이 드나드는 것에 맞춰 구도를 부드럽게 옮긴다
    let moving = false;
    for (const side in this.inset) {
      const gap = this.inset[side] - this.insetNow[side];
      if (Math.abs(gap) > 0.4) {
        this.insetNow[side] += gap * (1 - Math.exp(-Math.min(50, dt) / 90));
        moving = true;
      } else this.insetNow[side] = this.inset[side];
    }
    this.#moveFree(Math.min(60, dt));
    const { cam, m: tone } = this.camera(this.t),
      engine = this.e;
    engine.day = tone.day;
    engine.sunK = tone.sunK;
    const key = [
      ...cam.eye.toArray(),
      ...cam.target.toArray(),
      cam.fov,
      cam.focus,
      cam.aperture,
      cam.ev,
      ...cam.shift,
      this.t,
      this.look.shutter,
      this.W,
      this.H,
      tone.day,
    ]
      .map((x) => Math.round(x * 2000))
      .join();
    if (key !== this.key || run || this.back || moving) {
      this.key = key;
      this.still = 0;
      this.since = now;
    }
    if (run) this.#adapt(dt);
    if (run || (this.still === 0 && now - (this.since ?? now) < 90)) this.#draw(cam);
    else if (this.still < STILL) {
      this.#sample(cam, this.still, this.W, this.H, {
        hold: this.still < 5 || (this.still < 24 && this.still % 3 !== 2),
      });
      this.still++;
    }
    if (this.playing) this.sound.update(this.pan3, 0.28);
    for (const listener of this.listeners) listener(this);
  }
  /** 움직이는 동안의 1 장. 해상도는 자동으로 정해진다 */
  #draw(cam) {
    const drawW = Math.max(64, Math.round((this.W * this.scale) / 2) * 2),
      drawH = Math.max(64, Math.round((this.H * this.scale) / 2) * 2);
    Object.assign(this.e.q, this.lite);
    if (!this.live) this.e.setTime(Math.max(0, this.t));
    this.e.render(cam, drawW, drawH, {
      noise: this.n % 64,
      size: [this.W, this.H],
      sharp: this.scale > 0.97 ? 0 : 0.12 + 0.25 * (1 - this.scale),
    });
  }
  /** 누적 촬영의 1 장: 픽셀 안의 위치·조리개 안의 위치·노출 중의 시각을 매번 조금씩 바꾼다 */
  #sample(cam, i, width, height, opt = {}) {
    const [jitterX, jitterY] = spread(i),
      lens = disk([(jitterX * 7.13 + 0.31) % 1, (jitterY * 5.71 + 0.77) % 1]),
      shutter = this.look.shutter,
      timeOffset = ((i * 0.6180339887) % 1) - 0.5,
      lensRadius = cam.aperture / 2;
    Object.assign(this.e.q, this.full);
    if (opt.tile) this.e.q.mirror = 1;
    if (!this.live && (shutter > 0 || i === 0))
      this.e.setTime(Math.max(0, this.t + shutter * timeOffset * this.gravity));
    this.e.render({ ...cam, lens: [lens[0] * lensRadius, lens[1] * lensRadius] }, width, height, {
      accum: { i },
      jitter: [jitterX - 0.5, jitterY - 0.5],
      noise: i,
      size: [width, height],
      ...opt,
    });
  }
  /** 소리의 좌우와 원근: 지금 카메라에서 본 방향 */
  pan3 = (x, z) => {
    const eye = this.eye,
      dx = x - eye.x,
      dz = z - eye.z,
      forwardX = this.target.x - eye.x,
      forwardZ = this.target.z - eye.z,
      dist = Math.hypot(dx, dz) || 1,
      forwardLen = Math.hypot(forwardX, forwardZ) || 1;
    return [clamp(((dx * -forwardZ + dz * forwardX) / dist / forwardLen) * 1.4, -1, 1), clamp(1.25 - dist / 170, 0, 1)];
  };

  // ------------------------------------------------------------ 사진
  /** 화면과 같은 구도를 W × H 로 찍는다. 큰 그림은 작게 나눠, 한 장씩 누적 촬영하며 완성한다 */
  async photo(fullW, fullH, { samples = 96, onStep = () => {}, stop = () => false } = {}) {
    this.busy = true;
    const engine = this.e,
      gl = engine.gl;
    let out;
    try {
      const { cam, m: tone } = this.camera(this.t),
        rest = () => new Promise((resolve) => setTimeout(resolve, 0));
      engine.day = tone.day;
      engine.sunK = tone.sunK;
      cam.shift = [0, 0];
      cam.fov = this.raw.fov;
      if (fullW / fullH < this.css[0] / this.css[1])
        cam.fov =
          (2 / DEG) *
          Math.atan((Math.tan((cam.fov * DEG) / 2) * (this.#visible().w / this.#visible().h)) / (fullW / fullH));
      cam.eye = cam.eye.clone();
      cam.target = cam.target.clone();
      // 블룸은 화면 전체로 퍼지므로, 작은 전체 그림부터 먼저 만들어 둔다
      const shrink = Math.min(1, 900 / Math.max(fullW, fullH)),
        smallW = Math.round((fullW * shrink) / 2) * 2,
        smallH = Math.round((fullH * shrink) / 2) * 2;
      for (let i = 0; i < 16; i++) {
        this.#sample(cam, i, smallW, smallH, { hold: i < 15, keepBloom: i === 15 });
        if (i % 4 === 3) await rest();
      }
      const size = Math.min(1024, Math.max(fullW, fullH)),
        edge = 32,
        nx = Math.ceil(fullW / size),
        ny = Math.ceil(fullH / size),
        canvas = document.createElement('canvas');
      canvas.width = fullW;
      canvas.height = fullH;
      const ctx = canvas.getContext('2d');
      let done = 0;
      for (let ty = 0; ty < ny; ty++)
        for (let tx = 0; tx < nx; tx++) {
          const tileX = tx * size,
            tileY = ty * size,
            tileW = Math.min(size, fullW - tileX),
            tileH = Math.min(size, fullH - tileY),
            paddedW = tileW + 2 * edge,
            paddedH = tileH + 2 * edge,
            tile = { W: fullW, H: fullH, x: tileX - edge, y: tileY - edge };
          out = this.#target(out, paddedW, paddedH);
          for (let i = 0; i < samples; i++) {
            this.#sample(cam, i, paddedW, paddedH, { tile, hold: i < samples - 1, out, grain: 0.02 });
            onStep(++done / (nx * ny * samples));
            if (i % 2) await rest();
            if (stop()) return null;
          }
          const px = new Uint8Array(tileW * tileH * 4);
          gl.readRenderTargetPixels(out, edge, edge, tileW, tileH, px);
          const img = new ImageData(tileW, tileH);
          for (let y = 0; y < tileH; y++)
            img.data.set(px.subarray((tileH - 1 - y) * tileW * 4, (tileH - y) * tileW * 4), y * tileW * 4);
          ctx.putImageData(img, tileX, fullH - tileY - tileH);
        }
      return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
    } finally {
      out?.dispose();
      this.busy = false;
      this.still = 0;
      this.key = '';
      this.last = 0;
    }
  }
  #target(target, width, height) {
    if (target && target.width === width && target.height === height) return target;
    target?.dispose();
    return new THREE.WebGLRenderTarget(width, height, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
  }
}
