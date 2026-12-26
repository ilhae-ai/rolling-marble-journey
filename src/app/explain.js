// 해설. 수치는 facts.json(tools/facts.mjs가 장치를 실제로 돌려서 잰 값)에서 끼워 넣는다.
import F from './facts.json';
import { G0 } from '../gravity.js';

const fr = (numer, denom) => `<span class="fr"><span>${numer}</span><span>${denom}</span></span>`,
  sq = (x) => `<span class="rt">√<span>${x}</span></span>`,
  n = (x, digits = 1) => (+x).toFixed(digits),
  v = (x) => `<i>${x}</i>`,
  cm = (x) => x.toLocaleString('ko-KR');
const eq = (html) => `<p class="eq">${html}</p>`;
/** 식으로 구한 값과 장치에서 잰 값을 나란히 놓는다 */
const table = (rows, unit = true) =>
  `<table><thead><tr><th scope="col"><span class="sr">양</span></th><th scope="col">식</th><th scope="col">장치</th></tr></thead><tbody>${rows.map(([label, formula, measured, unitText]) => `<tr><th scope="row">${label}</th><td>${formula ?? '—'}</td><td>${measured}${unitText && unit ? `<small>${unitText}</small>` : ''}</td></tr>`).join('')}</tbody></table>`;
/** 전체에 대한 비율을 나타내는 가로 막대 */
function parts(title, list, unit) {
  const sum = list.reduce((acc, x) => acc + x.v, 0);
  return `<figure class="parts"><figcaption>${title}</figcaption><div class="seg" role="img" aria-label="${list.map((x) => `${x.k} ${n(x.v)}${unit}(${Math.round((x.v / sum) * 100)}%)`).join(', ')}">${list.map((x) => `<span tabindex="0" title="${x.k} ${n(x.v)}${unit}(${Math.round((x.v / sum) * 100)}%)" style="flex:${x.v};background:${x.c}">${n(x.v)}</span>`).join('')}</div><ul>${list.map((x) => `<li><b style="background:${x.c}"></b>${x.k}</li>`).join('')}</ul></figure>`;
}
const R = F.rail,
  L = F.loop,
  D = F.domino,
  S = F.seesaw,
  G = F.groove,
  U = F.funnel,
  P = F.pulley,
  C = F.cradle,
  B = F.brake,
  X = F.bars,
  E = F.lamp;
const lap = [...U.laps]
    .filter((x) => x.R < 6.4 && x.ecc < 0.45)
    .sort((a, b) => b.R - a.R)
    .filter((_, i) => i !== 0 || true)
    .slice(-3),
  T0 = (radius) => Math.sqrt((7 / 5) * ((4 * Math.PI ** 2) / (G0 * U.k)) * radius ** 3);
const longest = Math.max(...X.notes.map((x) => x.L));

/** t: 장면의 시작(밀리초)  slow: 천천히 볼 때의 [시작, 끝, 빠르기] */
export const CHAPTERS = [
  {
    t: 1000,
    name: '레일을 내려가다',
    slow: [2400, 4300, 0.25],
    html: `
    <p>전기도 용수철도 쓰지 않습니다. 동력은 쇠구슬이 높이 ${n(R.h)}cm만큼 지니고 있던 위치 에너지뿐입니다. 공은 두 가닥의 황동선 사이에 내려앉아 구르기 때문에 나아가는 속력에 비해 빠르게 돌고, 에너지의 ${n(R.spinShare * 100, 0)}%를 회전이 맡습니다.</p>
    ${eq(`${v('m')}${v('g')}${v('h')} = ${fr('1', '2')}${v('m')}${v('v')}² + ${fr('1', '2')}${v('I')}${v('ω')}² + 열`)}
    ${parts(
      '징에 부딪히기 직전의 내역(mJ)',
      [
        { k: '나아가는 운동', v: R.trans, c: '#d08a2e' },
        { k: '도는 운동', v: R.spin, c: '#4f8fd6' },
        { k: '마찰열', v: R.loss, c: '#c2553f' },
      ],
      'mJ',
    )}
    ${table([
      ['회전의 몫', `${n(R.spinTheory * 100)}`, n(R.spinShare * 100), '%'],
      ['속력(마찰이 없다면)', n(R.ideal), n(R.v), 'cm/s'],
    ])}`,
  },
  {
    t: 4104,
    name: '공중제비',
    slow: [4600, 5250, 0.1],
    html: `
    <p>원을 그리며 달리려면 중심으로 향하는 힘이 필요합니다. 꼭대기에서는 중력이 그 역할을 하므로, ${v('v')}²/${v('r')} 이 ${v('g')} 보다 크면 공은 레일에 눌린 채로 빠져나갑니다. 모자라면 도중에 떨어집니다.</p>
    ${eq(`${v('v')}<sub>꼭대기</sub> &gt; ${sq(`${v('g')}${v('r')}`)}`)}
    ${table([
      ['꼭대기에서 필요한 속력', n(L.vMin), n(L.vTop), 'cm/s'],
      ['꼭대기에서 느끼는 무게', n(L.gTopT, 2), n(L.gTop, 2), '배'],
      ['바닥에서 느끼는 무게', n(L.gBotT, 2), n(L.gPeak, 2), '배'],
    ])}`,
  },
  {
    t: 5930,
    name: '도미노의 물결',
    slow: [6000, 7600, 0.25],
    html: `
    <p>${D.n}장의 패가 옆의 패를 밀어 쓰러뜨리며 책상을 돕니다. 처음 민 힘의 세기는 몇 장 만에 잊히고 맙니다. 물결의 속력을 정하는 것은 패의 높이와 간격, 그리고 중력입니다.</p>
    ${eq(`${v('v')} ≈ ${n(D.ratio, 2)} ${sq(`${v('g')}${v('h')}`)}`)}
    ${table([[`${sq(`${v('g')}${v('h')}`)} 와 물결의 속력`, n(D.unit), n(D.v), 'cm/s']])}
    <p class="note">잰 곳은 책상 위 ${D.length}cm를 ${n(D.time, 2)}초에 달리는 구간입니다.</p>`,
  },
  {
    t: 9370,
    name: '자라는 도미노',
    slow: [9900, 10900, 0.25],
    html: `
    <p>패는 한 장마다 1.25배씩 커집니다. 모양이 같다면 쓰러질 때 내놓는 에너지는 키의 4제곱에 비례합니다. 작은 패를 쓰러뜨리는 ${n(S.steps[0].push, 3)}mJ의 한 번 밀기가 마지막 판에서는 ${n(S.steps[6].gain, 0)}mJ, 약 ${cm(Math.round(S.amp / 1000) * 1000)}배가 됩니다. 그 기세가 시소를 내리쳐 빨간 공을 ${n(S.angle, 0)}° 각도로 쏘아 올립니다.</p>
    ${eq(`${v('E')} ∝ ${v('h')}⁴`)}
    ${table([
      ['쏘아 올리는 속력', null, n(S.v0, 0), 'cm/s'],
      ['가장 높은 곳(공기가 없다면)', n(S.apexT), n(S.apex), 'cm'],
      ['날아간 거리(공기가 없다면)', n(S.distT), n(S.dist), 'cm'],
    ])}`,
  },
  {
    t: 10840,
    name: '유리구슬의 비탈길',
    slow: [10700, 12200, 0.25],
    html: `
    <p>빨간 공이 접시에 떨어지면 지레 반대쪽에서 문이 올라가고, 유리구슬 6개가 달리기 시작합니다. V자 홈에서는 공이 바닥이 아니라 양쪽 비탈면에 받쳐져 구릅니다. 회전 반지름이 작아지는 만큼 더 많이 돌아야 해서, 가속은 평평한 비탈보다 둔해집니다.</p>
    ${eq(`${v('a')} = ${fr(`${v('g')} sin ${v('θ')}`, `1 + ${fr('2', `5 cos²${v('α')}`)}`)}`)}
    ${table([
      ['미끄러지기만 한다면', n(G.slide), '—', ''],
      ['구른다(저항 없음)', n(G.theory), '—', ''],
      ['구른다(저항 있음)', n(G.withRoll), n(G.a), 'cm/s²'],
    ])}`,
  },
  {
    t: 13000,
    name: '깔때기의 행성',
    slow: [13300, 15400, 0.5],
    html: `
    <p>깔때기의 깊이는 중심에서의 거리 ${v('ρ')} 에 반비례하도록 만들었습니다. 태양의 중력과 같은 꼴입니다. 그래서 구슬은 행성처럼 돌고, 주기의 제곱이 거리의 세제곱에 비례합니다. 행성과 다른 점은 마찰 때문에 조금씩 떨어져 내려간다는 것입니다.</p>
    ${eq(`${v('T')}² ∝ ${v('ρ')}³`)}
    ${table(lap.map((x) => [`평균 반지름 ${n(x.R, 2)}cm의 주기`, n(T0(x.R), 2), n(x.T, 2), '초']))}`,
  },
  {
    t: 15060,
    name: '여섯 번째에 움직이는 도르래',
    slow: [18900, 19700, 0.25],
    html: `
    <p>양동이 반대쪽에는 ${n(P.stopper)}g짜리 황동 마개가 매달려 있습니다. 구슬이 5개 든 양동이는 ${n(P.five)}g. 조금 더 무거운데도 움직이지 않습니다. 요람의 공이 마개에 기대어 있어서 그 마찰이 버텨 주기 때문입니다. 여섯 번째 구슬로 ${n(P.six)}g이 되면 마찰을 이기고 마개가 올라갑니다.</p>
    ${eq(`${v('a')} = ${v('g')} ${fr(`${v('M')} − ${v('m')}`, `${v('M')} + ${v('m')}`)}`)}
    ${table([
      ['가속도(마찰이 없다면)', n(P.theory), n(P.a), 'cm/s²'],
      ['구슬 1개의 무게', null, n(P.marble, 2), 'g'],
    ])}`,
  },
  {
    t: 19480,
    name: '요람',
    slow: [19450, 20050, 0.1],
    html: `
    <p>무게가 같은 공이 정면으로 부딪치면 속력이 고스란히 뒤바뀝니다. 그것이 한 쌍씩 차례로 전해지므로, 한쪽의 1개가 멈추고 반대쪽의 1개만 튀어 나갑니다. 가운데 3개는 거의 움직이지 않습니다(속력 ${n(C.mid)}cm/s).</p>
    ${eq(`${v('v')} = ${sq(`2${v('g')}${v('L')}(1 − cos ${v('θ')})`)}`)}
    ${table([
      ['부딪치는 속력', n(C.theory), n(C.vin), 'cm/s'],
      ['튀어 나가는 속력', n(C.vin), n(C.vout), 'cm/s'],
      ['전해진 운동량', cm(C.pin), cm(C.pout), 'g·cm/s'],
    ])}`,
  },
  {
    t: 19952,
    name: '자석의 박자와 실로폰',
    slow: [20050, 22000, 0.25],
    html: `
    <p>공은 종을 울린 뒤 자석 사이에 낀 홈을 지납니다. 움직이는 금속 안에는 와전류가 흘러, 빠를수록 강한 브레이크가 걸립니다. 그래서 어떤 기세로 들어가도 나올 때는 같은 속력입니다. 13장의 음판을 언제나 같은 박자로 칠 수 있는 것은 이 홈 덕분입니다.</p>
    ${eq(`${v('v')}<sub>∞</sub> = ${fr(`${v('g')} sin ${v('θ')}`, `${v('λ')}(1 + ${fr('2', `5 cos²${v('α')}`)})`)}`)}
    ${table([
      ['홈을 나오는 속력', n(B.theory, 2), n(B.v, 2), 'cm/s'],
      ['음과 음 사이', '0.210', n(X.gap / 1000, 3), '초'],
      ['튀어 오르는 높이', n(X.hopT, 2), n(X.hop, 2), 'cm'],
    ])}
    <p class="note">홈에 들어갈 때의 속력은 ${n(B.vIn, 0)}cm/s. 선율은 이 작품을 위해 만든 것입니다.</p>
    <figure class="bars"><figcaption>음판의 길이(cm). 음높이는 길이의 제곱에 반비례합니다</figcaption>${X.notes.map((x) => `<div title="${x.n} ${x.f}Hz ${n(x.L, 2)}cm"><span>${x.n}</span><b style="width:${((x.L / longest) * 100).toFixed(1)}%"></b><span>${n(x.L, 1)}</span></div>`).join('')}</figure>`,
  },
  {
    t: 23890,
    name: '불이 켜지다',
    slow: [23800, 25000, 0.25],
    html: `
    <p>구리 접시는 둘로 갈라져 있습니다. 공이 갈라진 틈에 걸치면 회로가 이어지고 필라멘트가 뜨거워집니다. 물체는 온도의 4제곱으로 빛을 내므로, 들어오는 전기와 균형을 이루는 곳에서 온도가 자리를 잡습니다. 처음에 깜빡이는 것은 흔들리는 공이 틈에서 벗어날 때마다 전기가 끊기기 때문입니다.</p>
    ${eq(`${v('C')} ${fr(`d${v('T')}`, `d${v('t')}`)} = ${v('P')} − ${v('σ')}′${v('T')}⁴`)}
    ${table([
      ['균형을 이루는 온도', '2700', n(E.T, 0), 'K'],
      ['두루마리가 펼쳐지는 시간(그냥 떨어진다면)', n(E.fall, 3), n(E.scrollTime, 3), '초'],
    ])}
    <p class="note">여기서 방이 어두워지는 것은 연출입니다.</p>`,
  },
];
export const chapterAt = (time) => {
  let i = 0;
  while (i + 1 < CHAPTERS.length && CHAPTERS[i + 1].t <= time + 1) i++;
  return i;
};

export const PLANETS = [
  { id: 'moon', name: '달', g: 162.5, tape: 'motion-moon.bin' },
  { id: 'mars', name: '화성', g: 372, tape: 'motion-mars.bin' },
  { id: 'earth', name: '지구', g: G0, tape: 'motion.bin' },
  { id: 'jupiter', name: '목성', g: 2479, tape: 'motion-jupiter.bin' },
];

export const ABOUT = `
  <p>‘데굴데굴 구슬 여행’은 이름도 장치도, 벽의 그림도 선율도 새로 만든 작품입니다. 기존의 방송이나 작품과는 관계가 없습니다.</p>
  <h3>움직임</h3><p>손으로 넣은 움직임은 처음에 공을 놓아 주는 핀뿐입니다. ${F.all.bodies}개 물체의 운동을 1밀리초마다 ${cm(F.all.steps)}번 풀고, 그 결과를 재생합니다. 부딪친 횟수는 ${cm(F.all.events)}번. 계산 없이 정한 것은 카메라의 움직임과 마지막에 방을 어둡게 하는 부분뿐입니다.</p>
  <h3>만지며 놀기</h3><p>원하는 곳에 공을 떨어뜨리거나 패를 집어서 옮길 수 있습니다. 손을 댄 곳부터는 그 자리에서 1밀리초마다 다시 계산합니다. 공은 5가지이고, 무게도 튀는 정도도 소리도 다릅니다. 실로폰 아래의 접시에 쇠구슬을 떨어뜨리면 전기가 통해 불이 켜집니다.</p>
  <h3>빛</h3><p>방 안에서 여러 번 되튀는 빛은 시간을 들여 미리 계산해서 물체의 표면에 구워 두었습니다. 움직이는 물체의 그림자, 책상에 비치는 모습, 유리의 굴절, 렌즈의 흐림은 보는 그 자리에서 계산합니다.</p>
  <h3>소리</h3><p>녹음은 쓰지 않았습니다. 부딪친 세기와, 물체의 모양과 재질로 정해지는 고유 진동으로부터 하나씩 파형을 만듭니다.</p>
  <h3>비교해 보는 숫자</h3><p>해설의 ‘식’은 교과서의 식으로 구한 값, ‘장치’는 이 장치의 계산 결과를 잰 값입니다. 실물을 잰 것이 아닙니다.</p>
  <h3>사용한 것</h3><p>three.js(MIT), Rapier(Apache-2.0), Blender Cycles(빛의 사전 계산), 글꼴은 Gowun Batang과 Noto Sans KR(둘 다 SIL OFL 1.1). <a href="licenses.txt" target="_blank" rel="noopener">사용 허락 전문</a></p>
  <p><a href="https://github.com/ilhae-ai/rolling-marble-journey" target="_blank" rel="noopener">원본 소스 코드 보기</a></p>`;
