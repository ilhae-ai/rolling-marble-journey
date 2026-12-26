// 화면 위 조작: 한 손가락으로 돌리기, 두 손가락으로 확대·이동, 가볍게 터치, 두 번 터치
// 간격은 처리가 밀려 있어도 어긋나지 않도록 터치한 시각(timeStamp)으로 잰다
/** off(): 만지며 놀기 중처럼 손가락 움직임을 받지 않을 때 */
export function bindGestures(element, player, { tap, double, moved, off = () => false }) {
  const pointers = new Map();
  let far = 0,
    downTime = 0,
    last = null,
    single = 0,
    many = false;
  const two = () => {
    const [first, second] = [...pointers.values()];
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      d: Math.hypot(first.x - second.x, first.y - second.y) || 1,
    };
  };
  element.addEventListener('pointerdown', (ev) => {
    if (off()) return;
    element.setPointerCapture?.(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, b: ev.button });
    if (pointers.size === 1) {
      far = 0;
      many = false;
      downTime = ev.timeStamp;
    } else many = true;
  });
  element.addEventListener('pointermove', (ev) => {
    const pointer = pointers.get(ev.pointerId);
    if (!pointer) return;
    const dx = ev.clientX - pointer.x,
      dy = ev.clientY - pointer.y;
    if (pointers.size === 1) {
      far += Math.hypot(dx, dy);
      if (far < 7) return;
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      pointer.b === 2 || ev.shiftKey ? player.pan(dx, dy) : player.orbit(dx, dy);
    } else if (pointers.size === 2) {
      const before = two();
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      const after = two();
      player.zoom(before.d / after.d);
      player.pan(after.x - before.x, after.y - before.y);
    }
    moved();
  });
  const up = (ev) => {
    if (!pointers.delete(ev.pointerId) || pointers.size || off()) return;
    if (many || far >= 7 || ev.type !== 'pointerup' || ev.timeStamp - downTime > 450) return;
    const now = ev.timeStamp,
      x = ev.clientX,
      y = ev.clientY;
    if (last && now - last.t < 330 && Math.hypot(x - last.x, y - last.y) < 34) {
      clearTimeout(single);
      last = null;
      double(x, y);
      return;
    }
    last = { t: now, x, y };
    clearTimeout(single);
    single = setTimeout(() => tap(x, y), 240);
  };
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', up);
  element.addEventListener('contextmenu', (ev) => ev.preventDefault());
  element.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      player.zoom(Math.exp(Math.max(-90, Math.min(90, ev.deltaY)) * (ev.ctrlKey ? 0.009 : 0.0014)));
      moved();
    },
    { passive: false },
  );
}
