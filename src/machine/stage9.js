// 제9장면: 쇠구슬이 구리 접시의 틈을 이어 회로가 닫히고, 전구에 불이 켜지고, 두루마리가 풀린다
import { V, Q, rad } from './vec.js';

export function bowlProfile(radius = 5.2, rim = 3.5, baseY = 0.55) {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const radial = (rim * i) / 40;
    pts.push(radial, baseY + radius - Math.sqrt(radius * radius - radial * radial));
  }
  return pts;
}

export function stage9(builder, bowlPos, stage7Out) {
  const [x, , z] = bowlPos;
  const profile = bowlProfile();
  builder.revolves.push({
    id: 'bowl',
    x,
    z,
    r: 0.06,
    profile,
    mu: 0.3,
    e: 0.22,
    crr: 0.03,
    spin: 0.01,
    sound: 'copper',
  });
  builder.look({ kind: 'bowl', profile, r: 0.06, gap: 0.3, pos: [x, 0, z], mat: 'copper', id: 'bowl' });
  builder.mark('bowl', [x, 1, z]);
  const lamp = { ball: 'ballB', x, z, y: 2.6, half: 0.13 };
  const scroll = {
    x: stage7Out.scrollX,
    y: stage7Out.scrollY,
    z: stage7Out.scrollZ,
    w: 10.5,
    len: 18.5,
    core: 0.55,
    paper: 0.022,
    mCore: 14,
    mPaper: 2.2,
  };
  builder.mark('scroll', [scroll.x, scroll.y - scroll.len / 2, scroll.z]);
  return { lamp, scroll };
}
