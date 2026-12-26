// 겉모습뿐인 부품(기둥·틀·소품)이 움직이는 물체의 길을 막지 않는지, 기록해 둔 궤적으로 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { buildParts } from '../src/render/parts.js';
import { Tape } from '../src/tape/tape.js';

const at = (fileName) => new URL(`../public/assets/${fileName}`, import.meta.url);
const world = JSON.parse(fs.readFileSync(at('world.json'))),
  raw = zlib.gunzipSync(fs.readFileSync(at('motion.bin')));
const tape = new Tape(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

// 방을 뺀 정지 물체를 하나의 메시로 만들고, 삼각형마다 원래 부품 이름을 기억해 둔다
const only = { ...world, visuals: world.visuals.filter((visual) => !visual.room && visual.body === undefined) };
const { stat } = buildParts(only),
  tri = [],
  names = [];
{
  let last = -1;
  const owner = new Uint16Array(stat.n); // 부품의 경계를 꼭짓점 번호로 구한다
  const vis = only.visuals.filter((visual) => visual.kind !== 'bulb');
  let vertexStart = 0;
  for (const [i, visual] of vis.entries()) {
    const one = buildParts({ ...only, visuals: [visual] }).stat.n;
    owner.fill(i, vertexStart, vertexStart + one);
    vertexStart += one;
  }
  assert.equal(vertexStart, stat.n);
  for (const [name, idx] of stat.groups)
    for (let i = 0; i < idx.length; i += 3) {
      tri.push(idx[i], idx[i + 1], idx[i + 2]);
      const visual = vis[owner[idx[i]]];
      names.push(
        `${visual.id ?? visual.kind}:${visual.tone ?? visual.mat}@${visual.pos?.map((x) => x.toFixed(0)) ?? visual.pts?.slice(0, 3).map((x) => x.toFixed(0))}`,
      );
      last = name;
    }
  void last;
}
const g = new THREE.BufferGeometry();
g.setAttribute('position', new THREE.BufferAttribute(stat.P.slice(0, stat.n * 3), 3));
g.setIndex(tri);
const bvh = new MeshBVH(g, { indirect: true, maxLeafTris: 8 });
const p = new THREE.Vector3(),
  hit = {};

test('공은 어떤 기둥이나 틀에도 파고들지 않는다', () => {
  const bad = new Map();
  for (const b of world.bodies.filter((b) => b.ball || /^cradle/.test(b.id))) {
    const radius = b.ball?.r ?? 1.1,
      track = tape.byId.get(b.id),
      pos = [0, 0, 0],
      old = [1e9, 0, 0];
    for (let ms = 0; ms <= tape.ms; ms += 4) {
      tape.position(track, ms, pos);
      if (Math.hypot(pos[0] - old[0], pos[1] - old[1], pos[2] - old[2]) < 0.12) continue;
      old.splice(0, 3, ...pos);
      const closest = bvh.closestPointToPoint(p.set(...pos), hit, 0, radius - 0.09);
      if (!closest || closest.distance > radius - 0.09) continue;
      const key = `${b.id} × ${names[closest.faceIndex]}`,
        deepest = bad.get(key) ?? { depth: 0, t: ms };
      if (radius - closest.distance > deepest.depth) {
        deepest.depth = radius - closest.distance;
        deepest.at = pos.map((x) => +x.toFixed(1));
        deepest.tm = ms;
      }
      bad.set(key, deepest);
    }
  }
  const list = [...bad].map(
    ([pairKey, deepest]) => `${pairKey} 깊이${deepest.depth.toFixed(2)}cm t=${deepest.tm}ms ${deepest.at}`,
  );
  assert.deepEqual(list, []);
});

test('쓰러진 도미노와 움직이는 판은 기둥이나 접시에 파고들지 않는다', () => {
  const bad = new Map(),
    bodyQuat = new THREE.Quaternion(),
    toPoint = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    cornerA = new THREE.Vector3(),
    edgeAB = new THREE.Vector3(),
    edgeAC = new THREE.Vector3();
  const idx = (face) => [0, 1, 2].map((corner) => tri[face * 3 + corner]);
  for (const b of world.bodies.filter((b) => /^(dom|grow|seesaw|latch|bucket|stopper|gong)/.test(b.id))) {
    const track = tape.byId.get(b.id),
      bodyPos = [0, 0, 0],
      bodyRot = [0, 0, 0, 1];
    for (const v of world.visuals.filter((v) => v.body === b.id && (v.kind === 'box' || v.kind === 'bucket'))) {
      const [sizeX, sizeY, sizeZ] = v.size ?? [0, 0, 0],
        pts = [];
      if (v.kind === 'bucket')
        for (let i = 0; i < 24; i++)
          for (const heightFrac of [-0.48, -0.2, 0.1, 0.48])
            pts.push([(v.r + 0.1) * Math.cos(i * 0.2618), v.h * heightFrac, (v.r + 0.1) * Math.sin(i * 0.2618)]);
      else
        for (const x of [-1, 0, 1])
          for (const y of [-1, 0, 1])
            for (const z of [-1, 0, 1]) if (x || y || z) pts.push([(x * sizeX) / 2, (y * sizeY) / 2, (z * sizeZ) / 2]);
      const visualQuat = new THREE.Quaternion(...(v.rot ?? [0, 0, 0, 1])),
        visualPos = new THREE.Vector3(...(v.pos ?? [0, 0, 0]));
      for (let ms = 0; ms <= tape.ms; ms += ms === 0 ? 1 : 137) {
        tape.position(track, ms, bodyPos);
        tape.rotation(track, ms, bodyRot);
        bodyQuat.set(...bodyRot);
        for (const localPoint of pts) {
          p.set(...localPoint)
            .applyQuaternion(visualQuat)
            .add(visualPos)
            .applyQuaternion(bodyQuat);
          p.x += bodyPos[0];
          p.y += bodyPos[1];
          p.z += bodyPos[2];
          const closest = bvh.closestPointToPoint(p, hit, 0, 0.8);
          if (!closest || closest.distance < 0.1) continue;
          const [i, j, k] = idx(closest.faceIndex);
          cornerA.fromArray(stat.P, i * 3);
          edgeAB.fromArray(stat.P, j * 3).sub(cornerA);
          edgeAC.fromArray(stat.P, k * 3).sub(cornerA);
          normal.crossVectors(edgeAB, edgeAC).normalize();
          toPoint.copy(p).sub(closest.point);
          if (toPoint.dot(normal) > -closest.distance * 0.8) continue; // 바깥쪽에 있음
          const key = `${b.id} × ${names[closest.faceIndex]}`,
            deepest = bad.get(key) ?? { depth: 0 };
          if (closest.distance > deepest.depth) {
            deepest.depth = closest.distance;
            deepest.t = ms;
            deepest.at = p.toArray().map((x) => +x.toFixed(1));
          }
          bad.set(key, deepest);
        }
      }
    }
  }
  const list = [...bad].map(
    ([pairKey, deepest]) => `${pairKey} 깊이${deepest.depth.toFixed(2)}cm t=${deepest.t}ms ${deepest.at}`,
  );
  assert.deepEqual(list, []);
});
