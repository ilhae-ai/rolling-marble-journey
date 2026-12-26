// 떨어뜨릴 수 있는 공의 종류와, 백그라운드(Worker)에서 화면으로 넘기는 숫자의 배열 순서. 화면 쪽은 물리 계산을 불러오지 않고 이것만 쓴다

/**
 * e: 평평한 면에서의 반발  thin: 철사나 접시처럼 휘면서 힘을 흡수하는 물체에 부딪혔을 때의 반발(없으면 상대 값을 따름)
 * 탁구공만 속이 비어 있어 껍질의 질량만 가진다(2.7g, 지름 40mm 는 실물과 같음)
 */
export const KINDS = [
  { id: 'steel', r: 0.8, density: 7.85, mu: 0.3, e: 0.72, crr: 0.004, sound: 'steel', eddy: 0.4, conduct: true },
  { id: 'glass', r: 0.8, density: 2.5, mu: 0.25, e: 0.8, crr: 0.005, sound: 'glass' },
  { id: 'wood', r: 1.15, density: 0.65, mu: 0.4, e: 0.55, crr: 0.008, sound: 'ball' },
  { id: 'rubber', r: 1.35, density: 1.05, mu: 0.9, e: 0.86, eMax: true, thin: 0.6, crr: 0.014, sound: 'rubber' },
  { id: 'pong', r: 2.0, mass: 2.7, k: 2 / 3, mu: 0.3, e: 0.88, eMax: true, thin: 0.6, crr: 0.006, sound: 'pong' },
];
export const MAX = 24; // 동시에 놓을 수 있는 공의 수. 넘으면 오래된 것부터 치운다
export const HEAD = 32,
  STRIDE = 7,
  BALL = 11; // 맨 앞의 각종 값, 장치 1개분(위치·방향), 추가한 공 1개분(위치·방향·반지름·종류·아래 받침의 높이·일련번호)
/** 맨 앞 값의 배열 순서 */
export const AT = {
  tau: 0,
  touched: 1,
  moving: 2,
  lampT: 3,
  scroll: 4,
  scrollV: 5,
  lit: 6,
  litFor: 7,
  resting: 8,
  load: 9,
  count: 10,
  started: 11,
  rail: 12,
  wood: 13,
  funnel: 14,
  hollow: 15,
  aim: 16,
  aimP: 17,
  aimN: 20,
  hand: 23,
  handP: 24,
  handR: 27,
  lead: 28,
  leading: 29,
  dt: 30,
  frozen: 31,
}; // hand: 1 집고 있음 2 새 공을 들고 있음  dt: 지금의 시간 스텝(초)  frozen: 시간을 멈춘 상태라 화면도 바뀌지 않음
