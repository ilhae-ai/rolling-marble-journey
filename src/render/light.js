// 조명 조건. 베이크(Blender)와 실시간 렌더링(WebGL)에서 같은 값을 쓴다
import { ROOM } from '../machine/dress.js';

const n = (vec) => {
  const len = Math.hypot(...vec);
  return vec.map((x) => x / len);
};
/** 태양 방향(원점에서 태양으로). 아침의 낮은 빛이 왼쪽 안쪽 창으로 비쳐 든다 */
export const SUN = n([-0.86, 0.46, -0.22]);
/** 태양의 복사 조도 / π */
export const SUN_L = [6.6, 5.2, 3.55];
/** 창밖 하늘의 휘도 */
export const SKY_L = [8.2, 9.6, 11.0];
/** 전구의 빛: 색온도 2700K 의 색 × 세기(cm² 당) */
export const LAMP_C = [1.0, 0.56, 0.22];
export const LAMP_I = 150;
export const WINDOW = {
  x: ROOM.x0 - 4,
  z0: ROOM.win.z0 + 5,
  z1: ROOM.win.z1 - 5,
  y0: ROOM.win.y0 + 5,
  y1: ROOM.win.y1 - 5,
  mz: [1 / 3, 2 / 3].map((frac) => ROOM.win.z0 + (ROOM.win.z1 - ROOM.win.z0) * frac),
  my: ROOM.win.y0 + (ROOM.win.y1 - ROOM.win.y0) * 0.62,
  hz: 1.8,
  hy: 1.6,
};
/** 빛을 측정하는 격자(움직이는 것을 비추기 위한 "위치별 밝기") */
export const PROBES = { min: [-122, 1.0, -46], size: [42, 12, 17], step: [244 / 41, 5.2, 92 / 16] };
/** UV 전개도의 크기 */
export const ATLAS = { width: 4096, height: 2048, fit: 0.905 };
/** 책상 상판에 지는 태양 그림자만 담는 세밀한 맵(1cm 당 24 점) */
export const DESKMAP = { width: 5568, height: 1968, w: 232, d: 82 };
