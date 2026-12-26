// 기록한 궤적·카메라·소리·해설의 숫자가 서로 어긋나지 않는지 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Tape } from '../src/tape/tape.js';
import { Director, mood } from '../src/app/director.js';
import { Sound, strikeWave, rollWave, roomWave } from '../src/app/sound.js';
import { MELODY, freq } from '../src/machine/stage8.js';
import { ROOM } from '../src/machine/dress.js';

const file = (fileName) => fs.readFileSync(new URL(`../public/assets/${fileName}`, import.meta.url)),
  world = JSON.parse(file('world.json')),
  facts = JSON.parse(fs.readFileSync(new URL('../src/app/facts.json', import.meta.url)));
const tape = (fileName) => {
    const bytes = zlib.gunzipSync(file(fileName));
    return new Tape(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  },
  earth = tape('motion.bin');
const barHits = (motionTape) =>
  motionTape.events
    .filter((ev) => ev.type === 'hit' && (ev.na !== undefined || ev.nb !== undefined))
    .map((ev) => [ev.t, ev.na ?? ev.nb]);

test('카메라는 어떤 화면비에서도 방 안에 있고, 책상보다 내려가지 않으며, 갑자기 튀지 않는다', () => {
  const director = new Director(earth, world);
  for (const aspect of [0.42, 0.46, 0.75, 1, 1.5, 1.78, 2.3]) {
    let last = null;
    for (let ms = -3200; ms <= 30500; ms += 1000 / 60) {
      const cam = director.at(ms, aspect),
        eye = Director.eye(cam),
        where = `화면비 ${aspect} 의 ${(ms / 1000).toFixed(2)} 초`;
      assert.ok(eye.every(Number.isFinite) && cam.fov > 5 && cam.fov < 95, `${where}: 화각 ${cam.fov}`);
      assert.ok(
        eye[0] > ROOM.x0 + 5 &&
          eye[0] < ROOM.x1 - 5 &&
          eye[2] > ROOM.z0 + 5 &&
          eye[2] < ROOM.z1 - 5 &&
          eye[1] > 5 &&
          eye[1] < ROOM.y1 - 5,
        `${where}: 방 밖${eye.map((coord) => coord.toFixed(0))}`,
      );
      if (last)
        assert.ok(Math.hypot(eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]) * 60 < 420, `${where}: 너무 빠르다`);
      last = [...eye];
    }
  }
});

test('방의 불은 본편 동안에는 변하지 않고, 마지막에만 어두워진다', () => {
  assert.deepEqual(mood(23000), { day: 1, sunK: 1, ev: 0 });
  const finalMood = mood(27500);
  assert.ok(finalMood.day < 0.15 && finalMood.sunK < 0.2 && finalMood.ev > 0.5);
});

test('음판의 파형은 설계한 음높이로 울린다', () => {
  const sampleRate = 48000;
  for (const name of new Set(MELODY)) {
    const designHz = freq(name),
      wave = strikeWave({ f: [designHz, designHz * 2.756], a: [1, 0.34], t: [1.7, 0.5], c: 0.13 }, sampleRate),
      sampleCount = sampleRate / 2,
      power = (hz) => {
        let cosSum = 0,
          sinSum = 0;
        for (let i = 0; i < sampleCount; i++) {
          cosSum += wave[i] * Math.cos((2 * Math.PI * hz * i) / sampleRate);
          sinSum += wave[i] * Math.sin((2 * Math.PI * hz * i) / sampleRate);
        }
        return cosSum * cosSum + sinSum * sinSum;
      };
    let best = 0,
      bestHz = 0;
    for (let detune = -12; detune <= 12; detune++) {
      const hz = designHz * (1 + detune * 0.001),
        energy = power(hz);
      if (energy > best) {
        best = energy;
        bestHz = hz;
      }
    }
    assert.ok(
      Math.abs(bestHz / designHz - 1) < 0.009,
      `${name}: ${bestHz.toFixed(1)}Hz(설계 ${designHz.toFixed(1)}Hz)`,
    );
  }
});

test('만든 파형에는 깨진 값이나 음 찢어짐이 없다', () => {
  const waves = [
    strikeWave({ f: [200, 700], a: [1, 0.5], t: [0.1, 0.05], c: 1, beat: 1, hiss: 0.5 }, 48000),
    rollWave([[600, 0.003, 1]], 48000, 1, 3000, 1),
    ...roomWave(48000),
  ];
  for (const wave of waves) {
    let peak = 0;
    for (const sample of wave) {
      assert.ok(Number.isFinite(sample));
      peak = Math.max(peak, Math.abs(sample));
    }
    assert.ok(peak > 0.05 && peak <= 1.001, `최대 ${peak}`);
    assert.ok(Math.abs(wave.at(-1)) < 0.9);
  }
});

test('울릴 소리 목록은 시각 순으로 정렬되고, 선율의 13 음이 모두 갖춰져 있다', () => {
  const sound = new Sound(earth),
    bars = sound.list.filter((voice) => /^bar/.test(voice.v));
  assert.deepEqual(
    bars.map((voice) => +voice.v.slice(3)),
    MELODY.map((_, i) => i),
  );
  for (let i = 1; i < sound.list.length; i++) assert.ok(sound.list[i].t >= sound.list[i - 1].t);
  for (let i = 1; i < 13; i++) assert.ok(Math.abs(bars[i].t - bars[i - 1].t - 210) <= 1);
  assert.ok(sound.list.every((voice) => voice.t >= 100 && voice.g > 0 && voice.g < 2));
});

test('상사 법칙: 중력이 달라져도 자석 브레이크에 들어가기까지의 경로는 같다', () => {
  const earthPos = [0, 0, 0],
    planetPos = [0, 0, 0];
  for (const id of ['moon', 'mars', 'jupiter'])
    for (const mode of ['', '-tuned']) {
      const planet = tape(`motion-${id}${mode}.bin`);
      let worst = 0;
      for (const earthTrack of earth.bodies) {
        const planetTrack = planet.byId.get(earthTrack.id);
        for (let ms = 0; ms <= 19900; ms += 97) {
          earth.position(earthTrack, ms, earthPos);
          planet.position(planetTrack, ms, planetPos);
          worst = Math.max(
            worst,
            Math.hypot(earthPos[0] - planetPos[0], earthPos[1] - planetPos[1], earthPos[2] - planetPos[2]),
          );
        }
      }
      assert.ok(worst < 0.02, `${id}${mode}: ${worst.toFixed(4)}cm 어긋남`);
    }
});

test('자석을 맞추면 어느 천체에서든 13 음이 울리고 불이 켜진다. 맞추지 않으면 실패한다', () => {
  for (const id of ['moon', 'mars', 'jupiter']) {
    const tuned = tape(`motion-${id}-tuned.bin`),
      raw = tape(`motion-${id}.bin`);
    assert.deepEqual(
      barHits(tuned).map((barHit) => barHit[1]),
      MELODY.map((_, i) => i),
    );
    assert.ok(tuned.meta.lit > 0);
    assert.equal(raw.meta.lit, null);
  }
  assert.ok(earth.meta.lit > 0);
});

test('해설의 숫자는 지금의 장치를 측정한 것이다', () => {
  assert.equal(facts.all.bodies, world.bodies.length - 1);
  assert.equal(facts.bars.first, barHits(earth)[0][0]);
  assert.equal(facts.domino.n, world.bodies.filter((bodyDef) => /^dom\d/.test(bodyDef.id)).length);
  const near = (value, theory, tol, what) =>
    assert.ok(Math.abs(value / theory - 1) < tol, `${what}: ${value} 와 ${theory}`);
  near(facts.rail.spinShare, facts.rail.spinTheory, 0.02, '회전의 몫');
  near(facts.loop.gPeak, facts.loop.gBotT, 0.05, '루프의 바닥');
  near(facts.brake.v, facts.brake.theory, 0.05, '종단 속도');
  near(facts.cradle.vin, facts.cradle.theory, 0.02, '요람');
  near(facts.groove.a, facts.groove.withRoll, 0.07, 'V자 홈');
  near(facts.funnel.ratio, 1, 0.03, '케플러');
});
