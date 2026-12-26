// 궤적 테이프: 저장했다가 다시 읽어도 움직임이 그대로이고, 담을 수 없는 기록은 조용히 틀리지 않고 멈추는지 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeTape, Tape } from '../src/tape/tape.js';

/** 포물선을 그리며 돌아가는 물체 하나의 기록. speed: 가로 속도(cm/s) */
function record(ms, speed = 40) {
  const sampleCount = ms + 1,
    pos = new Float64Array(sampleCount * 3),
    rot = new Float64Array(sampleCount * 4),
    lamp = new Float64Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const sec = i / 1000,
      angle = 3 * sec;
    pos.set([speed * sec, 20 + 30 * sec - 490 * sec * sec * 0.01, 5 * Math.sin(2 * sec)], i * 3);
    rot.set([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)], i * 4);
    lamp[i] = 293 + 100 * sec;
  }
  return {
    ms,
    meta: { lit: 1 },
    events: [{ t: 500, type: 'flag', flag: 'lit', x: 0, y: 0, z: 0 }],
    bodies: [{ id: 'thing', pos, rot }],
    scalars: [{ id: 'lampT', tol: 4, data: lamp }],
    rolls: [],
  };
}
const decode = (rec) => {
  const bin = encodeTape(rec);
  return new Tape(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
};

test('저장했다가 다시 읽은 궤적은 원래 계산과 0.01cm 안에서 같다', () => {
  const rec = record(3000),
    tape = decode(rec),
    track = tape.byId.get('thing'),
    pos = [0, 0, 0],
    quat = [0, 0, 0, 1];
  let worst = 0,
    turn = 0;
  for (let i = 0; i <= rec.ms; i += 7) {
    tape.position(track, i, pos);
    tape.rotation(track, i, quat);
    worst = Math.max(
      worst,
      Math.hypot(
        pos[0] - rec.bodies[0].pos[i * 3],
        pos[1] - rec.bodies[0].pos[i * 3 + 1],
        pos[2] - rec.bodies[0].pos[i * 3 + 2],
      ),
    );
    turn = Math.max(
      turn,
      1 -
        Math.abs(
          quat[0] * rec.bodies[0].rot[i * 4] +
            quat[1] * rec.bodies[0].rot[i * 4 + 1] +
            quat[2] * rec.bodies[0].rot[i * 4 + 2] +
            quat[3] * rec.bodies[0].rot[i * 4 + 3],
        ),
    );
  }
  assert.ok(worst < 0.01, `위치 어긋남 ${worst}cm`);
  assert.ok(turn < 1e-4, `자세 어긋남 ${turn}`);
  assert.equal(tape.ms, 3000);
  assert.equal(tape.events[0].flag, 'lit');
  assert.ok(Math.abs(tape.scalar('lampT', 2000) - 493) < 4);
});

test('테이프에 담을 수 없는 기록은 틀린 값을 적지 않고 멈춘다', () => {
  assert.throws(() => encodeTape({ ...record(100), ms: 70000 }), /담을 수 없다/, '65.5초를 넘는 길이');
  assert.throws(() => encodeTape(record(300, 900)), /너무 커서/, '초속 6.5m 를 넘는 물체');
  assert.throws(() => new Tape(new Uint8Array(64).buffer), /테이프 파일이 아니다/);
});
