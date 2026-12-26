// 만지며 놀 때의 손가락 동작: 공 떨어뜨리기·겨누기, 물체 집기·톡 치기, 둘러보기
//
//   공을 고른 상태     터치 = 그 위치 위에서 떨어뜨림  길게 누르기 = 손에 들고 겨눈 뒤, 떼면 떨어짐  문지르기 = 둘러보기
//   손가락일 때        움직이는 물체를 문지르기 = 집어서 옮김    터치 = 톡 치기(실로폰 등은 소리가 남)        빈 곳을 문지르기 = 둘러보기
//   두 손가락은 언제나 확대·이동
const LONG = 230,
  SLIP = 9; // 길게 누르기로 보는 시간(밀리초)과, 문지른 것으로 보는 거리(픽셀)
export const FINGER = 0;

export class Hand {
  /** free(): 손가락 동작을 이쪽에서 받아도 되는가  used(한 일): 뭔가 했으면 알려 준다 */
  constructor(element, player, { free, used = () => {} }) {
    this.el = element;
    this.p = player;
    this.tool = 1;
    this.P = new Map();
    this.mode = null;
    this.over = null;
    this.last = null;
    this.turn = 0;
    this.id = null;
    this.used = used;
    element.addEventListener('pointerdown', (ev) => {
      if (free()) this.#down(ev);
    });
    element.addEventListener('pointermove', (ev) => {
      if (free()) this.#move(ev);
    });
    for (const type of ['pointerup', 'pointercancel']) element.addEventListener(type, (ev) => this.#up(ev));
    element.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType === 'mouse') {
        this.over = null;
        if (free() && !this.mode) this.#clear();
      }
    });
  }
  /** 광선과 함께 백그라운드(Worker)에 전달한다. keep: 직전과 거의 같은 곳을 가리키면 전달하지 않는다 */
  #tell(name, [x, y], rest = [], keep = false) {
    const player = this.p,
      ray = player.ray(x, y),
      dist = player.raw.dist,
      target = ray[0].map((coord, i) => coord + ray[1][i] * dist),
      last = this.last;
    if (
      keep &&
      last?.name === name &&
      Math.hypot(target[0] - last.q[0], target[1] - last.q[1], target[2] - last.q[2]) < dist * 0.0014
    )
      return;
    this.last = { name, q: target };
    player.link.do(name, ...ray, ...rest);
  }
  #clear() {
    this.last = null;
    this.p.link?.do('hover', null);
  }
  /** 1 프레임에 1 번: 카메라가 움직여도 손가락 아래를 계속 가리킨다 */
  tick() {
    if (!this.p.live || this.p.paused) return;
    if (this.mode === 'hold') this.#tell('move', this.at, [], true);
    else if (this.tool === FINGER) {
      if (this.last) this.#clear();
    } else if (this.mode === 'press') this.#tell('hover', this.at, [], true);
    else if (!this.mode && this.over) this.#tell('hover', this.over, [], true);
  }
  /** 모드가 바뀌면 하던 일을 멈춘다 */
  drop() {
    clearTimeout(this.timer);
    if (this.mode === 'hold') this.p.link?.do('cancel');
    this.mode = this.P.size ? 'none' : null;
    this.over = this.last = null;
    if (this.p.live) this.p.live.hold = false;
  }

  #down(ev) {
    const { p: player } = this,
      screenPos = [ev.clientX, ev.clientY];
    try {
      this.el.setPointerCapture(ev.pointerId);
    } catch {
      /* 이미 뗀 손가락 */
    }
    this.P.set(ev.pointerId, { x: screenPos[0], y: screenPos[1] });
    if (this.P.size > 1) {
      if (this.mode === 'hold' && performance.now() - this.held > 400) return;
      clearTimeout(this.timer);
      if (this.mode === 'hold') player.link.do('cancel');
      else this.#clear();
      this.mode = 'two';
      player.live.hold = false;
      return;
    } // 들고 옮기는 중에 닿은 두 번째 손가락은 세지 않는다
    this.id = ev.pointerId;
    this.mouse = ev.pointerType === 'mouse';
    this.from = this.at = screenPos;
    const turn = ++this.turn;
    if (ev.button === 2 || ev.shiftKey) {
      this.mode = 'pan';
      return;
    }
    if (ev.button) {
      this.mode = 'none';
      return;
    }
    this.mode = 'press';
    player.live.hold = true;
    player.live.used = performance.now();
    this.grab = null;
    this.timer = setTimeout(() => this.#long(), LONG);
    if (this.tool === FINGER) {
      this.grab = undefined;
      player.link.ask('look', ...player.ray(...screenPos)).then((found) => {
        if (turn !== this.turn) return;
        this.grab = found || null;
        if (this.mode === 'wait') this.#lift();
      });
    } else this.#tell('hover', screenPos);
  }
  #long() {
    if (this.mode !== 'press') return;
    if (this.tool === FINGER) {
      if (this.grab) this.#lift();
      return;
    }
    this.mode = 'hold';
    this.held = performance.now();
    this.#tell('hold', this.at, [this.tool - 1, this.p.lift()]);
    buzz();
    this.used('hold');
  }
  /** 움직이는 물체를 가리키고 있으면 집고, 아니면 둘러본다 */
  #lift() {
    if (!this.grab) {
      this.mode = 'look';
      this.p.live.hold = false;
      return;
    }
    this.mode = 'hold';
    this.held = performance.now();
    this.#tell('pinch', this.from, [this.p.lift()]);
    buzz();
    this.used('pinch');
  }
  #two() {
    const [first, second] = [...this.P.values()];
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      d: Math.hypot(first.x - second.x, first.y - second.y) || 1,
    };
  }
  #move(ev) {
    const { p: player } = this,
      pointer = this.P.get(ev.pointerId),
      x = ev.clientX,
      y = ev.clientY;
    if (ev.pointerType === 'mouse') {
      this.over = [x, y];
      this.mouse = true;
    }
    if (!pointer) return;
    const dx = x - pointer.x,
      dy = y - pointer.y;
    if (this.mode === 'two') {
      const before = this.#two();
      pointer.x = x;
      pointer.y = y;
      const after = this.#two();
      player.zoom(before.d / after.d);
      player.pan(after.x - before.x, after.y - before.y);
      return;
    }
    if (ev.pointerId !== this.id) return;
    if (this.mode === 'press') {
      if (Math.hypot(x - this.from[0], y - this.from[1]) < SLIP) return;
      clearTimeout(this.timer);
      if (this.tool !== FINGER) this.#clear();
      if (this.grab === undefined) this.mode = 'wait';
      else this.#lift();
    }
    pointer.x = x;
    pointer.y = y;
    this.at = [x, y];
    if (this.mode === 'look') player.orbit(dx, dy);
    else if (this.mode === 'pan') player.pan(dx, dy);
  }
  #up(ev) {
    if (!this.P.delete(ev.pointerId)) return;
    const { p: player } = this,
      live = player.live && !player.paused,
      isUp = ev.type === 'pointerup';
    if (ev.pointerId === this.id) {
      clearTimeout(this.timer);
      if (live && isUp && this.mode === 'press') {
        if (this.tool === FINGER) {
          this.#tell('poke', this.at);
          this.used('poke');
        } else {
          this.#tell('tap', this.at, [this.tool - 1, player.lift()]);
          this.used('tap');
        }
      } else if (player.live && this.mode === 'hold') player.link.do(live && isUp ? 'release' : 'cancel'); // 멈춘 동안 손을 떼면 떨어뜨리지 않고 내려놓는다
      if (this.mode !== 'two') this.mode = 'none';
    }
    if (this.P.size) {
      if (this.mode === 'two') {
        this.mode = 'look';
        this.id = [...this.P.keys()][0];
      }
      return;
    }
    this.mode = null;
    this.last = null;
    if (player.live) {
      player.live.hold = false;
      player.live.used = performance.now();
      if (ev.pointerType !== 'mouse') this.#clear();
    }
  }
}
/** 잡았을 때의 손맛 */
function buzz() {
  try {
    navigator.vibrate?.(9);
  } catch {
    /* 지원하지 않는 기기에서는 아무것도 하지 않는다 */
  }
}
