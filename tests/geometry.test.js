// 렌더링용 입체가 닫혀 있고, 앞뒷면과 크기가 올바른지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writer } from '../src/render/geometry.js';

function check(name, build, theory, tol = 0.01) {
  test(`${name}: 부피가 이론값과 맞고, 뒤집힌 면이 없다`, () => {
    const writer = new Writer(64); // 용량 확장도 함께 시험한다
    writer.begin({ rot: [0.1, 0.2, 0.3, Math.sqrt(1 - 0.14)], pos: [3, -2, 5] });
    build(writer);
    const { P: positions, N: normals, idx: indices } = writer;
    let vol = 0,
      flipped = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [offsetA, offsetB, offsetC] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3],
        cornerA = [positions[offsetA] - 3, positions[offsetA + 1] + 2, positions[offsetA + 2] - 5],
        cornerB = [positions[offsetB] - 3, positions[offsetB + 1] + 2, positions[offsetB + 2] - 5],
        cornerC = [positions[offsetC] - 3, positions[offsetC + 1] + 2, positions[offsetC + 2] - 5];
      vol +=
        (cornerA[0] * (cornerB[1] * cornerC[2] - cornerB[2] * cornerC[1]) -
          cornerA[1] * (cornerB[0] * cornerC[2] - cornerB[2] * cornerC[0]) +
          cornerA[2] * (cornerB[0] * cornerC[1] - cornerB[1] * cornerC[0])) /
        6;
      const edgeAB = [cornerB[0] - cornerA[0], cornerB[1] - cornerA[1], cornerB[2] - cornerA[2]],
        edgeAC = [cornerC[0] - cornerA[0], cornerC[1] - cornerA[1], cornerC[2] - cornerA[2]],
        faceNormal = [
          edgeAB[1] * edgeAC[2] - edgeAB[2] * edgeAC[1],
          edgeAB[2] * edgeAC[0] - edgeAB[0] * edgeAC[2],
          edgeAB[0] * edgeAC[1] - edgeAB[1] * edgeAC[0],
        ];
      if (
        Math.hypot(...faceNormal) > 1e-6 &&
        faceNormal[0] * (normals[offsetA] + normals[offsetB] + normals[offsetC]) +
          faceNormal[1] * (normals[offsetA + 1] + normals[offsetB + 1] + normals[offsetC + 1]) +
          faceNormal[2] * (normals[offsetA + 2] + normals[offsetB + 2] + normals[offsetC + 2]) <=
          0
      )
        flipped++;
    }
    assert.equal(flipped, 0, '뒤집힌 면이 있다');
    assert.ok(Math.abs(vol / theory - 1) < tol, `부피 ${vol.toFixed(3)} / 이론 ${theory.toFixed(3)}`);
    // UV 전개도: 채워 넣은 뒤 모든 꼭짓점이 자기 구획 안에 있다
    writer.pack(1024, 2);
    for (let i = 0; i < writer.n; i++) {
      const rect = writer.rects[writer.C[i]];
      assert.ok(
        writer.LM[i * 2] >= rect.x &&
          writer.LM[i * 2] <= rect.x + rect.w &&
          writer.LM[i * 2 + 1] >= rect.y &&
          writer.LM[i * 2 + 1] <= rect.y + rect.h,
      );
    }
  });
}
const helix = [],
  bowl = [];
for (let i = 0; i <= 200; i++) {
  const angle = (i / 200) * 6;
  helix.push(5 * Math.cos(angle), angle, 5 * Math.sin(angle));
}
for (let i = 0; i <= 40; i++) {
  const radius = 2 + (8 * i) / 40;
  bowl.push(radius, -10 / radius);
}
check('각재', (writer) => writer.box([2, 3, 4], 0.05), 24);
check('원기둥', (writer) => writer.cyl(2, 3), Math.PI * 12);
check('회전체', (writer) => writer.lathe([0, 0, 2, 0, 2, 1, 1, 3, 0, 3], 96), Math.PI * 4 + ((Math.PI * 2) / 3) * 7);
check('철사', (writer) => writer.tube(helix, 0.2, { segs: 24 }), Math.PI * 0.04 * Math.hypot(30, 6), 0.02);
check(
  'V자 홈 각재',
  (writer) => writer.extrude([-1.5, -1.5, 1.5, -1.5, 1.5, 0.68, 0.95, 0.68, 0, 0, -0.95, 0.68, -1.5, 0.68], 10, 0.05),
  (3 * 2.18 - 0.95 * 0.68) * 10,
);
check('공', (writer) => writer.ball(1.5), (4 / 3) * Math.PI * 3.375);
check('깔때기', (writer) => writer.shell(bowl, 0.06, 96), 0.12 * 2 * Math.PI * 52.6, 0.02);

test('UV 전개도의 구획끼리는 겹치지 않는다', () => {
  const writer = new Writer();
  writer.begin({});
  for (let i = 0; i < 60; i++) writer.box([1 + (i % 7), 0.3 + (i % 5), 2 + (i % 3) * 4], 0.05);
  const { width, height } = writer.pack(512, 2),
    used = new Uint8Array(width * height);
  for (const rect of writer.rects)
    for (let y = rect.y - 1; y < rect.y + rect.h + 1; y++)
      for (let x = rect.x - 1; x < rect.x + rect.w + 1; x++) {
        assert.equal(used[y * width + x], 0);
        used[y * width + x] = 1;
      }
});
