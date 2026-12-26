// 방에 거는 그림과 두루마리의 제목 글씨. 모두 이 장치를 위해 계산으로 그린 고유한 작품.
//   벽의 설계도 … 실제 부품표를 정면과 바로 위에서 투영한 선화
//   스케치북   … 연필 밑그림(포물선, 나선, 쓰러져 가는 도미노)
//   액자 1·2   … 진자의 주기를 어긋나게 한 물결과, 감쇠하는 이중 진자의 궤적(하모노그래프)
import * as THREE from 'three';
import { rng } from '../machine/vec.js';

const S = 2048;
export const TITLE = '데굴데굴 구슬 여행';
export const TITLE_FONT = '"Marble Title", "Gowun Batang", "Nanum Myeongjo", "AppleMyungjo", "Batang", serif';

export function decalAtlas(world, font = TITLE_FONT) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  blueprint(ctx, 0, S / 2, S, S / 2, world, font);
  sketch(ctx, 0, S / 2 - 715, 1024, 715, world);
  print1(ctx, 1024, 0, 512, 1024);
  print2(ctx, 1536, S / 4, 512, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}
export function titleTexture(font = TITLE_FONT) {
  const width = 1024,
    height = 1804,
    canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d'),
    rand = rng(31);
  ctx.fillStyle = '#e9dfc8';
  ctx.fillRect(0, 0, width, height);
  // 종이에 섞여 든 섬유
  for (let i = 0; i < 900; i++) {
    const x = rand() * width,
      y = rand() * height,
      angle = rand() * 6.28,
      len = 14 + rand() * 60;
    ctx.strokeStyle = rand() < 0.6 ? 'rgba(255,250,236,.35)' : 'rgba(150,124,84,.10)';
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * len * 0.5 + (rand() - 0.5) * 20,
      y + Math.sin(angle) * len * 0.5 + (rand() - 0.5) * 20,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len,
    );
    ctx.stroke();
  }
  // 족자의 위아래 비단(옥색 바탕에 띠살 무늬)과 색동 띠
  for (const [y, bandH] of [
    [0, 116],
    [height - 186, 186],
  ]) {
    ctx.fillStyle = '#8fb5a9';
    ctx.fillRect(0, y, width, bandH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, width, bandH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(246,250,240,.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 16; x < width; x += 32) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + bandH);
    }
    ctx.stroke(); // 세로 살
    ctx.strokeStyle = 'rgba(52,92,84,.30)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const frac of [0.3, 0.38, 0.62, 0.7]) {
      ctx.moveTo(0, y + bandH * frac);
      ctx.lineTo(width, y + bandH * frac);
    }
    ctx.stroke();
    ctx.restore(); // 가로 띠살
  }
  const saek = ['#c63a2c', '#f0c23a', '#2d5c9a', '#f3eee0', '#3d8a5c', '#e58fa6', '#f0c23a', '#6a4690'];
  for (const y of [116, height - 186 - 30]) {
    for (let i = 0, x = 0; x < width; i++, x += 32) {
      ctx.fillStyle = saek[i % saek.length];
      ctx.fillRect(x, y, 32, 30);
    }
    ctx.fillStyle = 'rgba(40,30,20,.28)';
    ctx.fillRect(0, y === 116 ? y + 30 : y - 3, width, 3);
  }
  // 제목 글씨(세로쓰기 2줄). 띄어쓰기는 글자 칸의 3분의 1만큼만 띄운다
  ctx.fillStyle = '#17120e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const col = (text, x, y, size) => {
    ctx.font = `${size}px ${font}`;
    for (const glyph of text) {
      if (glyph === ' ') {
        y += size * 0.34;
        continue;
      }
      ctx.fillText(glyph, x, y);
      y += size * 1.03;
    }
  };
  col('데굴데굴', 710, 330, 252);
  col('구슬 여행', 340, 410, 252);
  // 붉은 도장: 공과 도미노
  ctx.fillStyle = '#b3301f';
  const sealX = 150,
    sealY = 1420,
    sealSize = 128;
  ctx.beginPath();
  ctx.roundRect(sealX - sealSize / 2, sealY - sealSize / 2, sealSize, sealSize, 14);
  ctx.fill();
  ctx.fillStyle = '#e9dfc8';
  ctx.beginPath();
  ctx.arc(sealX - 24, sealY + 20, 24, 0, 7);
  ctx.fill();
  ctx.save();
  ctx.translate(sealX + 28, sealY + 4);
  ctx.rotate(-0.32);
  ctx.fillRect(-9, -42, 18, 80);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}

const rotv = (quat, vec) => {
  const [x, y, z, w] = quat,
    tx = 2 * (y * vec[2] - z * vec[1]),
    ty = 2 * (z * vec[0] - x * vec[2]),
    tz = 2 * (x * vec[1] - y * vec[0]);
  return [vec[0] + w * tx + y * tz - z * ty, vec[1] + w * ty + z * tx - x * tz, vec[2] + w * tz + x * ty - y * tx];
};
function hull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const halfHull = (ordered) => {
    const chain = [];
    for (const point of ordered) {
      while (
        chain.length > 1 &&
        (chain[chain.length - 1][0] - chain[chain.length - 2][0]) * (point[1] - chain[chain.length - 2][1]) -
          (chain[chain.length - 1][1] - chain[chain.length - 2][1]) * (point[0] - chain[chain.length - 2][0]) <=
          0
      )
        chain.pop();
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return halfHull(points).concat(halfHull([...points].reverse()));
}

/** 부품표를 정해 둔 방향의 평면에 투영해서 윤곽만 그린다 */
function project(ctx, world, ax, ay, toX, toY, scale) {
  const body = new Map(world.bodies.map((bodyDef) => [bodyDef.id, bodyDef])),
    put = (point) => [toX(point[ax]), toY(point[ay])];
  for (const visual of world.visuals) {
    if (visual.room || visual.kind === 'bulb' || /^~/.test(visual.body ?? '')) continue;
    const bodyDef = visual.body ? body.get(visual.body) : null,
      localRot = visual.rot ?? [0, 0, 0, 1],
      toWorld = (localPos) => {
        const rotated = rotv(localRot, localPos),
          visualPos = visual.pos ?? [0, 0, 0];
        let worldPos = [rotated[0] + visualPos[0], rotated[1] + visualPos[1], rotated[2] + visualPos[2]];
        if (bodyDef) {
          const turned = rotv(bodyDef.rot ?? [0, 0, 0, 1], worldPos);
          worldPos = [turned[0] + bodyDef.pos[0], turned[1] + bodyDef.pos[1], turned[2] + bodyDef.pos[2]];
        }
        return worldPos;
      };
    ctx.beginPath();
    let outline = null;
    if (visual.kind === 'box') {
      const [sizeX, sizeY, sizeZ] = visual.size;
      outline = [];
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) outline.push(put(toWorld([(x * sizeX) / 2, (y * sizeY) / 2, (z * sizeZ) / 2])));
      outline = hull(outline);
    } else if (visual.kind === 'ball') {
      const center = put(toWorld([0, 0, 0]));
      ctx.arc(center[0], center[1], visual.r * scale, 0, 7);
    } else if (visual.kind === 'cyl') {
      outline = [];
      for (let i = 0; i < 12; i++)
        for (const sign of [-1, 1])
          outline.push(
            put(toWorld([visual.r * Math.cos(i * 0.5236), (sign * visual.h) / 2, visual.r * Math.sin(i * 0.5236)])),
          );
      outline = hull(outline);
    } else if (visual.kind === 'tube') {
      for (let i = 0; i < visual.pts.length; i += 3) {
        const point = put(toWorld([visual.pts[i], visual.pts[i + 1], visual.pts[i + 2]]));
        i ? ctx.lineTo(...point) : ctx.moveTo(...point);
      }
    } else if (visual.profile) {
      for (const sign of [-1, 1])
        for (let i = 0; i < visual.profile.length; i += 2) {
          const point = put(toWorld([sign * visual.profile[i], visual.profile[i + 1], 0]));
          i ? ctx.lineTo(...point) : ctx.moveTo(...point);
        }
    } else if (visual.pts) {
      outline = [];
      for (let i = 0; i < visual.pts.length; i += 2)
        for (const sign of [-1, 1])
          outline.push(put(toWorld([visual.pts[i], visual.pts[i + 1], (sign * visual.depth) / 2])));
      outline = hull(outline);
    }
    if (outline) {
      outline.forEach((point, i) => (i ? ctx.lineTo(...point) : ctx.moveTo(...point)));
      ctx.closePath();
    }
    ctx.stroke();
  }
}

function blueprint(ctx, x0, y0, width, height, world, font) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, width, height);
  ctx.clip();
  const rand = rng(5);
  const gradient = ctx.createRadialGradient(
    x0 + width * 0.45,
    y0 + height * 0.4,
    50,
    x0 + width / 2,
    y0 + height / 2,
    width * 0.62,
  );
  gradient.addColorStop(0, '#2b5f93');
  gradient.addColorStop(1, '#1b426d');
  ctx.fillStyle = gradient;
  ctx.fillRect(x0, y0, width, height);
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.03})`;
    ctx.fillRect(x0 + rand() * width, y0 + rand() * height, 1 + rand() * 26, 1 + rand() * 2);
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  const scale = 6.5,
    centerX = x0 + width / 2 - 60,
    line = (fromX, fromY, toX, toY) => {
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
      ctx.stroke();
    };
  ctx.strokeStyle = 'rgba(214,232,248,.13)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 40; i++) line(x0 + 60 + i * 48, y0 + 40, x0 + 60 + i * 48, y0 + height - 40);
  for (let i = 0; i <= 19; i++) line(x0 + 40, y0 + 56 + i * 48, x0 + width - 40, y0 + 56 + i * 48);
  ctx.strokeStyle = 'rgba(228,240,250,.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x0 + 40, y0 + 40, width - 80, height - 80);
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 50, y0 + 50, width - 100, height - 100);
  ctx.strokeStyle = 'rgba(232,243,252,.72)';
  ctx.lineWidth = 1.15;
  const base = y0 + 410,
    plan = y0 + 712;
  project(
    ctx,
    world,
    0,
    1,
    (x) => centerX + x * scale,
    (y) => base - y * scale,
    scale,
  );
  project(
    ctx,
    world,
    0,
    2,
    (x) => centerX + x * scale,
    (z) => plan + z * scale,
    scale,
  );
  // 치수선과 중심선
  ctx.lineWidth = 1.2;
  const dim = (x1, x2, y) => {
    line(x1, y, x2, y);
    for (const [x, sign] of [
      [x1, 1],
      [x2, -1],
    ]) {
      line(x, y - 9, x, y + 9);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + sign * 14, y - 4);
      ctx.lineTo(x + sign * 14, y + 4);
      ctx.closePath();
      ctx.fill();
    }
  };
  ctx.fillStyle = 'rgba(232,243,252,.85)';
  dim(centerX - 116 * scale, centerX + 116 * scale, base + 28 + 3.6 * scale);
  ctx.setLineDash([22, 6, 4, 6]);
  line(centerX - 830, plan, centerX + 830, plan);
  line(centerX, y0 + 70, centerX, y0 + height - 70);
  ctx.setLineDash([]);
  // 표제란
  const tx = x0 + width - 330,
    ty = y0 + height - 210;
  ctx.fillStyle = 'rgba(27,66,109,.92)';
  ctx.fillRect(tx, ty, 270, 150);
  ctx.strokeRect(tx, ty, 270, 150);
  for (const frac of [0.4, 0.62, 0.81]) line(tx, ty + 150 * frac, tx + 270, ty + 150 * frac);
  line(tx + 120, ty + 60, tx + 120, ty + 150);
  ctx.fillStyle = 'rgba(236,245,252,.95)';
  ctx.font = `34px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(TITLE, tx + 140, ty + 31);
  ctx.restore();
}

/** 연필 선. 조금씩 흔들며 두 번 긋는다 */
function pencil(ctx, rand, pts, lineW = 1.6, alpha = 0.5) {
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = `rgba(58,52,48,${alpha * (0.7 + 0.3 * rand())})`;
    ctx.lineWidth = lineW * (0.7 + 0.5 * rand());
    ctx.beginPath();
    let jx = 0,
      jy = 0;
    pts.forEach(([x, y], i) => {
      jx = jx * 0.8 + (rand() - 0.5) * 0.9;
      jy = jy * 0.8 + (rand() - 0.5) * 0.9;
      i ? ctx.lineTo(x + jx, y + jy) : ctx.moveTo(x + jx, y + jy);
    });
    ctx.stroke();
  }
}
const curve = (steps, pointAt) => Array.from({ length: steps + 1 }, (_, i) => pointAt(i / steps));
function sketch(ctx, x0, y0, width, height) {
  const rand = rng(11);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, width, height);
  ctx.clip();
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(x0, y0, width, height);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(120,96,60,${rand() * 0.05})`;
    ctx.fillRect(x0 + rand() * width, y0 + rand() * height, 1 + rand() * 3, 1 + rand() * 3);
  }
  const onPage = (x, y) => [x0 + x, y0 + y],
    line = (fromX, fromY, toX, toY, lineW, alpha) =>
      pencil(
        ctx,
        rand,
        curve(24, (frac) => onPage(fromX + (toX - fromX) * frac, fromY + (toY - fromY) * frac)),
        lineW,
        alpha,
      );
  // 나선 레일과 루프
  pencil(
    ctx,
    rand,
    curve(260, (frac) => onPage(170 + Math.cos(frac * 19) * 78, 110 + frac * 210 + Math.sin(frac * 19) * 20)),
    1.8,
    0.6,
  );
  line(170, 60, 170, 390, 2.2, 0.5);
  line(180, 60, 180, 390, 1.4, 0.35);
  pencil(
    ctx,
    rand,
    curve(160, (frac) => {
      const phase = frac * 8.4;
      return frac < 0.25
        ? onPage(250 + frac * 520, 330 + frac * 120)
        : frac < 0.8
          ? onPage(
              410 + Math.sin((frac - 0.25) * 11.42) * 62 + (frac - 0.25) * 60,
              300 + Math.cos((frac - 0.25) * 11.42) * 62,
            )
          : onPage(443 + (frac - 0.8) * 640, 362 - (frac - 0.8) * 60 + phase * 0);
    }),
    2,
    0.6,
  );
  // 포물선과, 같은 시간 간격마다의 공
  const par = (frac) => onPage(610 + frac * 330, 330 - 4 * 210 * frac * (1 - frac) * 1.05 + frac * 26);
  pencil(ctx, rand, curve(60, par), 1.6, 0.5);
  for (let i = 0; i <= 10; i++) {
    const [x, y] = par(i / 10);
    ctx.fillStyle = 'rgba(170,60,40,.55)';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 7);
    ctx.fill();
    pencil(
      ctx,
      rand,
      curve(20, (frac) => [x + 7 * Math.cos(frac * 6.4), y + 7 * Math.sin(frac * 6.4)]),
      1,
      0.5,
    );
  }
  line(590, 345, 960, 345, 1.4, 0.4);
  line(610, 90, 610, 350, 1.2, 0.35);
  // 쓰러져 가는 도미노
  for (let i = 0; i < 15; i++) {
    const angle = Math.max(0, 1.22 - i * 0.17),
      x = 90 + i * 34,
      y = 620,
      cosA = Math.cos(angle),
      sinA = Math.sin(angle),
      tilted = (u, v) => onPage(x + u * cosA + v * sinA, y + u * sinA - v * cosA);
    pencil(
      ctx,
      rand,
      [
        [0, 0],
        [9, 0],
        [9, 82],
        [0, 82],
        [0, 0],
      ].flatMap((corner, j, corners) =>
        j
          ? curve(8, (frac) =>
              tilted(
                corners[j - 1][0] + (corner[0] - corners[j - 1][0]) * frac,
                corners[j - 1][1] + (corner[1] - corners[j - 1][1]) * frac,
              ),
            )
          : [],
      ),
      1.4,
      0.55,
    );
  }
  line(60, 622, 640, 622, 1.8, 0.5);
  // 깔때기의 단면과 궤적
  pencil(
    ctx,
    rand,
    curve(60, (frac) => {
      const radius = 16 + 120 * frac;
      return onPage(810 + radius, 470 + 1900 / radius);
    }),
    1.8,
    0.6,
  );
  pencil(
    ctx,
    rand,
    curve(60, (frac) => {
      const radius = 16 + 120 * frac;
      return onPage(810 - radius, 470 + 1900 / radius);
    }),
    1.8,
    0.6,
  );
  for (let i = 0; i < 5; i++) {
    const radius = 132 - i * 24,
      y = 470 + 1900 / radius;
    pencil(
      ctx,
      rand,
      curve(60, (frac) => onPage(810 + radius * Math.cos(frac * 6.3), y + radius * 0.16 * Math.sin(frac * 6.3))),
      1.1,
      0.4,
    );
  }
  // 흘려 쓴 메모(글자가 아니라 선과 기호)
  for (let row = 0; row < 9; row++) {
    const x = 300 + (row % 3) * 24,
      y = 60 + row * 17,
      span = 40 + rand() * 90;
    pencil(
      ctx,
      rand,
      curve(40, (frac) => onPage(x + frac * span, y + Math.sin(frac * span * 0.55) * 3.2 * (0.5 + rand() * 0.5))),
      1.1,
      0.4,
    );
  }
  const shade = ctx.createLinearGradient(x0, 0, x0 + width, 0);
  shade.addColorStop(0, 'rgba(90,70,40,.22)');
  shade.addColorStop(0.06, 'rgba(90,70,40,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(x0, y0, width, height);
  ctx.restore();
}

function paper(ctx, rand, x0, y0, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x0, y0, width, height);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${rand() * 0.07})` : `rgba(80,60,30,${rand() * 0.05})`;
    ctx.fillRect(x0 + rand() * width, y0 + rand() * height, 1 + rand() * 4, 1 + rand() * 2);
  }
}
/** 길이가 다른 진자 15개가 만드는 물결 */
function print1(ctx, x0, y0, width, height) {
  const rand = rng(21);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, width, height);
  ctx.clip();
  paper(ctx, rand, x0, y0, width, height, '#e8dcc2');
  const pal = ['#a8391f', '#c9792a', '#d6a441', '#5f7d5a', '#23505b', '#1d2f4f'];
  for (let j = 0; j < 15; j++) {
    const y = y0 + height * (0.1 + j * 0.056);
    for (let i = 0; i < 9; i++) {
      const swing = Math.cos((i / 9) * 2 * Math.PI * (0.55 + j * 0.062)),
        x = x0 + width / 2 + swing * width * 0.35;
      ctx.globalAlpha = 0.18 + 0.82 * (i / 8) ** 2;
      ctx.fillStyle = pal[Math.floor((j / 15) * pal.length)];
      ctx.beginPath();
      ctx.ellipse(x, y, width * 0.028, ((width * 0.028 * 58 * 512) / (44 * 1024)) * (1024 / 1024) * 1.52, 0, 0, 7);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
/** 감쇠하는 두 쌍의 진자가 그리는 궤적 */
function print2(ctx, x0, y0, width, height) {
  const rand = rng(23);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, width, height);
  ctx.clip();
  paper(ctx, rand, x0, y0, width, height, '#ded3bb');
  ctx.strokeStyle = 'rgba(28,46,74,.62)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 0; i < 9000; i++) {
    const time = i * 0.021,
      decay = Math.exp(-time * 0.0125),
      x = x0 + width / 2 + width * 0.21 * decay * (Math.sin(2.0 * time) + Math.sin(3.004 * time + 1.3)),
      y = y0 + height / 2 + height * 0.21 * decay * (Math.sin(3.0 * time + 0.4) + Math.sin(2.003 * time + 2.1));
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}
