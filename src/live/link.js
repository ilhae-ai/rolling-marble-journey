// 화면 쪽에서 백그라운드(Worker)에서 돌아가는 장치와 주고받는 창구
import { AT } from './kinds.js';

const STUCK = 12000; // 한 번 맡긴 계산이 이만큼(밀리초) 지나도 돌아오지 않으면 멈춘 것으로 본다

export class LiveLink {
  /** onEvents(사건 목록): 소리를 내는 쪽에 넘긴다  onFail(): 계산을 이어갈 수 없게 됐을 때 */
  constructor(world, tape, { onEvents = () => {}, onFail = () => {} } = {}) {
    this.ops = [];
    this.wait = new Map();
    this.id = 0;
    this.ms = this.real = 0;
    this.state = null;
    this.serial = 0;
    this.busy = false;
    this.dead = false;
    this.since = 0;
    const worker = (this.w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
    this.ready = new Promise((resolve, reject) => {
      const fail = (this.fail = (text) => {
        if (this.dead) return;
        this.close();
        console.error(text);
        reject(new Error(text));
        onFail();
      });
      worker.onerror = (ev) => fail(ev.message ?? '백그라운드(Worker) 불러오기에 실패했다');
      worker.onmessageerror = () => fail('백그라운드(Worker)의 답을 읽을 수 없다');
      worker.onmessage = ({ data: msg }) => {
        if (msg.type === 'ready') {
          this.spare = [new Float32Array(msg.size), new Float32Array(msg.size)];
          resolve(this);
          return;
        }
        if (msg.type === 'fail') {
          fail(msg.text);
          return;
        }
        this.busy = false;
        if (this.state) this.spare.push(this.state);
        this.state = msg.buf;
        this.serial++;
        for (const [id, result] of msg.out) {
          this.wait.get(id)?.(result);
          this.wait.delete(id);
        }
        if (msg.events.length) onEvents(msg.events);
      };
    });
    worker.postMessage({ type: 'init', world, tape });
    globalThis.document?.addEventListener('visibilitychange', () => {
      this.since = performance.now();
    }); // 화면을 떠나 있던 시간은 멈춘 것으로 세지 않는다
  }
  /** 만진 내용을 다음 프레임에 전달한다 */
  do(name, ...args) {
    this.ops.push([0, name, ...args]);
  }
  /** 답이 필요한 일을 전달한다 */
  ask(name, ...args) {
    const id = ++this.id;
    this.ops.push([id, name, ...args]);
    return new Promise((resolve) => this.wait.set(id, resolve));
  }
  /** 화면이 바뀌지 않는 상태로 가라앉았는가(모두 멈췄거나 시간을 멈췄거나) */
  get resting() {
    return (
      !this.busy &&
      !this.ops.length &&
      !!this.state &&
      (this.state[AT.resting] === 1 || (this.ms === 0 && this.state[AT.frozen] === 1))
    );
  }
  /** 1 프레임에 1 번 호출한다. ms: 세계를 진행시킬 길이  real: 실제로 지난 시간. 앞의 몫이 아직 계산 중이면 다음에 합친다(느린 기기에서는 천천히 움직이는 것처럼 보인다) */
  frame(ms, real) {
    if (this.dead || !this.spare) return;
    if (this.busy && performance.now() - this.since > STUCK) {
      this.fail('백그라운드(Worker)의 계산이 멈췄다');
      return;
    }
    this.ms = Math.min(60, this.ms + ms);
    this.real = Math.min(100, this.real + real);
    if (this.busy || this.resting) {
      if (this.resting) this.ms = this.real = 0;
      return;
    }
    const buf = this.spare.pop();
    if (!buf) return;
    this.busy = true;
    this.since = performance.now();
    this.w.postMessage({ type: 'step', ms: this.ms, real: this.real, ops: this.ops, buf }, [buf.buffer]);
    this.ops = [];
    this.ms = this.real = 0;
  }
  /** 요청 하나를 전달하고, 그 결과 상태가 도착할 때까지 기다린다(프레임마다의 호출이 시작되기 전에 쓴다) */
  async sync(name, ...args) {
    let done = false;
    this.ask(name, ...args).then(() => {
      done = true;
    });
    while (!done && !this.dead) {
      this.frame(0, 0);
      await new Promise((resolve) => setTimeout(resolve, 4));
    }
    return !this.dead;
  }
  /** 아직 보내지 않은 일을 버린다. 답을 기다리던 쪽에는 null 을 돌려준다 */
  clear() {
    for (const [id] of this.ops.splice(0))
      if (id) {
        this.wait.get(id)?.(null);
        this.wait.delete(id);
      }
  }
  close() {
    this.dead = true;
    this.w.terminate();
    for (const resolve of this.wait.values()) resolve(null);
    this.wait.clear();
  }
}
