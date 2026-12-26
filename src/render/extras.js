// 형태 자체가 변하는 것: 두루마리 종이, 도르래의 실, 전구의 필라멘트와 유리
import * as THREE from 'three';
import { HEAD, VERT, FRAG } from './glsl.js';
import { NAMES } from './materials.js';
import { LAMP_I } from './light.js';

const TAU = Math.PI * 2;

/** 매 프레임 다시 쓰는 그물망. 정점 배열은 렌더링 엔진의 "움직이는 것"과 같다 */
class Net {
  constructor(engine, mat, body, cols, rows, { flip = false, materials }) {
    const count = (cols + 1) * (rows + 1);
    this.cols = cols;
    this.rows = rows;
    this.P = new Float32Array(count * 3);
    this.N = new Float32Array(count * 3);
    this.O = new Float32Array(count * 3);
    const matBytes = new Uint8Array(count * 4),
      bodyIds = new Float32Array(count).fill(body);
    for (let i = 0; i < count; i++) matBytes.set([mat, 0, 90, 0], i * 4);
    const geom = (this.g = new THREE.BufferGeometry());
    geom.setAttribute('position', (this.aP = new THREE.BufferAttribute(this.P, 3)));
    geom.setAttribute('aN', (this.aN = new THREE.BufferAttribute(this.N, 3)));
    geom.setAttribute('aO', (this.aO = new THREE.BufferAttribute(this.O, 3)));
    geom.setAttribute('aM', new THREE.BufferAttribute(matBytes, 4, false));
    geom.setAttribute('aB', new THREE.BufferAttribute(bodyIds, 1));
    const indices = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const upper = j * (cols + 1) + i,
          lower = upper + cols + 1;
        flip
          ? indices.push(upper, lower + 1, upper + 1, upper, lower, lower + 1)
          : indices.push(upper, upper + 1, lower + 1, upper, lower + 1, lower);
      }
    geom.setIndex(indices);
    for (const attr of [this.aP, this.aN, this.aO]) attr.setUsage(THREE.DynamicDrawUsage);
    for (const [scene, material] of materials) {
      const mesh = new THREE.Mesh(geom, material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      (this.list ??= []).push(mesh);
    }
    void engine;
  }
  set(vert, pos, normal, objCoord) {
    vert *= 3;
    this.P[vert] = pos[0];
    this.P[vert + 1] = pos[1];
    this.P[vert + 2] = pos[2];
    this.N[vert] = normal[0];
    this.N[vert + 1] = normal[1];
    this.N[vert + 2] = normal[2];
    if (objCoord) {
      this.O[vert] = objCoord[0];
      this.O[vert + 1] = objCoord[1];
      this.O[vert + 2] = objCoord[2];
    }
  }
  flush() {
    this.aP.needsUpdate = this.aN.needsUpdate = this.aO.needsUpdate = true;
  }
}

const FIL_VERT = HEAD + `in vec3 position; uniform mat4 uVP; void main() { gl_Position = uVP * vec4(position, 1.); }`;

export class Extras {
  constructor(engine, world, { title }) {
    this.e = engine;
    this.world = world;
    this.scene = new THREE.Scene();
    this.glass = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = this.glass.matrixWorldAutoUpdate = false;
    this.#scroll(world.scroll, title);
    this.#rope(world);
    this.#bulb(world);
  }
  #mats(uniforms) {
    const engine = this.e,
      opts = { cls: 2, dynamic: true, uniforms };
    return [
      [engine.dynScene, engine.material(FRAG, opts)],
      [engine.dynLite, engine.material(FRAG, { ...opts, lite: true })],
      [engine.dynShade, engine.dynDepth],
    ];
  }

  // ------------------------------------------------------------ 두루마리
  #scroll(scroll, title) {
    this.S = scroll;
    const engine = this.e,
      mats = this.#mats({ tDecal: { value: title } }),
      matIdx = NAMES.indexOf('washi'),
      worldBody = engine.idx.get('~world');
    this.sheet = new Net(engine, matIdx, worldBody, 10, 40, { flip: true, materials: mats });
    this.back = new Net(engine, matIdx, worldBody, 10, 40, { materials: mats });
    this.roll = new Net(engine, matIdx, worldBody, 44, 3, { flip: true, materials: mats });
    this.ends = [-1, 1].map((sign) => new Net(engine, matIdx, worldBody, 44, 6, { flip: sign > 0, materials: mats }));
  }
  /** 풀린 길이 s. 종이는 위쪽 축에서 늘어지고, 그림을 안쪽으로 하여 말린 축이 앞쪽에 매달린다 */
  #scrollAt(unrolled) {
    const scroll = this.S,
      rest = Math.max(0, scroll.len - unrolled),
      radius = Math.sqrt(scroll.core * scroll.core + (scroll.paper * rest) / Math.PI) + scroll.paper,
      halfW = scroll.w / 2,
      sheetZ = scroll.z + 0.43;
    const rollY = scroll.y - unrolled; // 말린 축 중심의 높이
    const sheet = this.sheet;
    for (let j = 0; j <= sheet.rows; j++)
      for (let i = 0; i <= sheet.cols; i++) {
        const u = i / sheet.cols,
          v = j / sheet.rows,
          x = scroll.x - halfW + scroll.w * u,
          y = scroll.y - unrolled * v;
        // 종이의 탄력으로 가로 방향이 살짝 휜다
        const bow = 0.1 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.02)) * Math.min(1, unrolled / 8),
          dx = (0.1 * Math.PI * Math.cos(Math.PI * u) * Math.sin(Math.PI * v) * Math.min(1, unrolled / 8)) / scroll.w,
          len = Math.hypot(dx, 1);
        const vert = j * (sheet.cols + 1) + i;
        sheet.set(
          vert,
          [x, y, sheetZ + bow + 0.012],
          [-dx / len, 0, 1 / len],
          [u, 1 - (unrolled * v) / scroll.len, 0.5],
        );
        this.back.set(vert, [x, y, sheetZ + bow - 0.012], [dx / len, 0, -1 / len], [-1 - u, unrolled * v, 4]);
      }
    sheet.flush();
    this.back.flush();
    const rollZ = sheetZ + radius,
      roll = this.roll,
      turn = (this.turn = this.turnOf(unrolled));
    for (let j = 0; j <= roll.rows; j++)
      for (let i = 0; i <= roll.cols; i++) {
        const angle = (i / roll.cols) * TAU,
          cosA = Math.cos(angle),
          sinA = Math.sin(angle),
          x = scroll.x - halfW + (scroll.w * j) / roll.rows;
        roll.set(
          j * (roll.cols + 1) + i,
          [x, rollY + radius * sinA, rollZ + radius * cosA],
          [0, sinA, cosA],
          [-1 - j / roll.rows, (angle + turn) * radius, 3],
        );
      }
    roll.flush();
    // 단면: 말린 종이의 소용돌이
    this.ends.forEach((endNet, endIdx) => {
      const sign = endIdx ? 1 : -1;
      for (let j = 0; j <= endNet.rows; j++)
        for (let i = 0; i <= endNet.cols; i++) {
          const angle = (i / endNet.cols) * TAU,
            ringR = radius * (1 - 0.32 * (j / endNet.rows));
          endNet.set(
            j * (endNet.cols + 1) + i,
            [scroll.x + sign * halfW, rollY + ringR * Math.sin(angle), rollZ + ringR * Math.cos(angle)],
            [sign, 0, 0],
            [-3, ringR * 4, 5],
          );
        }
      endNet.flush();
    });
    return [scroll.x, rollY, rollZ, turn];
  }
  /** 풀린 길이로부터 축의 회전각(∫ds/r)을 구한다 */
  turnOf(unrolled) {
    const scroll = this.S,
      pitch = scroll.paper / Math.PI,
      radiusStart = Math.sqrt(scroll.core * scroll.core + pitch * scroll.len),
      radiusNow = Math.sqrt(scroll.core * scroll.core + pitch * Math.max(0, scroll.len - unrolled));
    return (2 / pitch) * (radiusStart - radiusNow);
  }

  // ------------------------------------------------------------ 실과 도르래
  #rope(world) {
    const ropeDef = (this.R = world.ropes[0]);
    this.rope = new Net(this.e, NAMES.indexOf('thread'), this.e.idx.get('~world'), 6, 74, {
      materials: this.#mats({}).slice(0, 2),
    }); // 실은 가늘어 태양의 겉보기 크기가 더 크게 작용하므로, 그림자는 드리우지 않는다
    this.ia = this.e.idx.get(ropeDef.a.body);
    this.ib = this.e.idx.get(ropeDef.b.body);
    this.len0 = 0;
  }
  #at(i, localPos) {
    const poses = this.e.bodyData,
      quatOffset = this.e.nb * 4 + i * 4,
      posOffset = i * 4,
      x = poses[quatOffset],
      y = poses[quatOffset + 1],
      z = poses[quatOffset + 2],
      w = poses[quatOffset + 3],
      tx = 2 * (y * localPos[2] - z * localPos[1]),
      ty = 2 * (z * localPos[0] - x * localPos[2]),
      tz = 2 * (x * localPos[1] - y * localPos[0]);
    return [
      poses[posOffset] + localPos[0] + w * tx + y * tz - z * ty,
      poses[posOffset + 1] + localPos[1] + w * ty + z * tx - x * tz,
      poses[posOffset + 2] + localPos[2] + w * tz + x * ty - y * tx,
    ];
  }
  #ropeAt() {
    const { wheel: wheel } = this.R,
      endA = this.#at(this.ia, this.R.a.at),
      endB = this.#at(this.ib, this.R.b.at),
      pts = [],
      wrapR = wheel.r + 0.03;
    // 도르래와의 접점
    const tan = (point, sign) => {
      const dx = point[0] - wheel.x,
        dy = point[1] - wheel.y,
        dist = Math.hypot(dx, dy),
        spread = Math.acos(wrapR / dist),
        tangentAngle = Math.atan2(dy, dx) + sign * spread;
      return tangentAngle;
    };
    let angleA = tan(endA, 1),
      angleB = tan(endB, -1);
    while (angleB < angleA) angleB += TAU;
    const touchA = [wheel.x + wrapR * Math.cos(angleA), wheel.y + wrapR * Math.sin(angleA), wheel.z],
      touchB = [wheel.x + wrapR * Math.cos(angleB), wheel.y + wrapR * Math.sin(angleB), wheel.z];
    const lenA = Math.hypot(endA[0] - touchA[0], endA[1] - touchA[1], endA[2] - touchA[2]),
      lenB = Math.hypot(endB[0] - touchB[0], endB[1] - touchB[1], endB[2] - touchB[2]),
      len = lenA + lenB + wrapR * (angleB - angleA);
    this.len0 = Math.max(this.len0, len);
    const slack = Math.max(0, this.len0 - len),
      amp = Math.min(1.6, Math.sqrt((3 * lenA * slack) / 8)); // 남는 길이만큼 거의 포물선 모양으로 처진다
    const segsA = 24,
      segsWheel = 24,
      segsB = this.rope.rows - segsA - segsWheel;
    for (let i = 0; i <= segsA; i++) {
      const frac = i / segsA,
        sag = amp * 4 * frac * (1 - frac);
      pts.push([
        endA[0] + (touchA[0] - endA[0]) * frac + sag * 0.8,
        endA[1] + (touchA[1] - endA[1]) * frac,
        endA[2] + (touchA[2] - endA[2]) * frac + sag * 0.6,
      ]);
    }
    for (let i = 1; i <= segsWheel; i++) {
      const angle = angleA + ((angleB - angleA) * i) / segsWheel;
      pts.push([wheel.x + wrapR * Math.cos(angle), wheel.y + wrapR * Math.sin(angle), wheel.z]);
    }
    for (let i = 1; i <= segsB; i++) {
      const frac = i / segsB;
      pts.push([
        touchB[0] + (endB[0] - touchB[0]) * frac,
        touchB[1] + (endB[1] - touchB[1]) * frac,
        touchB[2] + (endB[2] - touchB[2]) * frac,
      ]);
    }
    const net = this.rope,
      cols = net.cols;
    let arcLen = 0;
    for (let j = 0; j < pts.length; j++) {
      const point = pts[j],
        prev = pts[Math.max(0, j - 1)],
        next = pts[Math.min(pts.length - 1, j + 1)],
        tangent = [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]],
        len = Math.hypot(...tangent) || 1;
      tangent[0] /= len;
      tangent[1] /= len;
      tangent[2] /= len;
      if (j) arcLen += Math.hypot(point[0] - prev[0], point[1] - prev[1], point[2] - prev[2]);
      const frameU = [tangent[1], -tangent[0], 0],
        frameULen = Math.hypot(frameU[0], frameU[1]) || 1;
      frameU[0] /= frameULen;
      frameU[1] /= frameULen;
      const frameV = [
        tangent[1] * frameU[2] - tangent[2] * frameU[1],
        tangent[2] * frameU[0] - tangent[0] * frameU[2],
        tangent[0] * frameU[1] - tangent[1] * frameU[0],
      ];
      for (let i = 0; i <= cols; i++) {
        const angle = (i / cols) * TAU,
          cosA = Math.cos(angle),
          sinA = Math.sin(angle),
          normal = [
            frameU[0] * cosA + frameV[0] * sinA,
            frameU[1] * cosA + frameV[1] * sinA,
            frameU[2] * cosA + frameV[2] * sinA,
          ];
        net.set(
          j * (cols + 1) + i,
          [point[0] + normal[0] * 0.055, point[1] + normal[1] * 0.055, point[2] + normal[2] * 0.055],
          normal,
          [arcLen, 2 + cosA, sinA],
        );
      }
    }
    net.flush();
  }

  // ------------------------------------------------------------ 전구
  #bulb(world) {
    const visual = world.visuals.find((x) => x.kind === 'bulb'),
      [bx, by, bz] = visual.pos,
      center = world.marks.bulb,
      engine = this.e;
    const tube = (pts, radius, segs) => {
      const geom = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(pts.map((point) => new THREE.Vector3(...point))),
        segs,
        radius,
        5,
      );
      return geom;
    };
    // 필라멘트: 기둥 사이를 W 자로 가로지르는, 촘촘하게 감은 코일
    const zig = [
        [-1.05, 0.75],
        [-0.62, -0.75],
        [-0.2, 0.8],
        [0.2, -0.75],
        [0.62, 0.8],
        [1.05, -0.75],
      ],
      coil = [];
    for (let i = 0; i < zig.length - 1; i++) {
      const [x0, y0] = zig[i],
        [x1, y1] = zig[i + 1],
        steps = 46;
      for (let step = 0; step < steps; step++) {
        const frac = step / steps,
          angle = frac * steps * 1.05,
          x = x0 + (x1 - x0) * frac,
          y = y0 + (y1 - y0) * frac;
        coil.push([
          center[0] + x + 0.05 * Math.cos(angle),
          center[1] + y,
          center[2] + 0.05 * Math.sin(angle) + 0.25 * Math.sin(x * 2.2),
        ]);
      }
    }
    this.fil = { value: new THREE.Vector4(0, 0, 0, 0) };
    const filMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FIL_VERT,
      fragmentShader:
        HEAD +
        `uniform vec4 c; layout(location = 0) out vec4 o; void main() { o = vec4(c.rgb + vec3(.05, .045, .04), gl_FragCoord.w); }`,
      uniforms: { uVP: engine.u.uVP, c: this.fil },
      side: THREE.DoubleSide,
    });
    const add = (scene, geom, mat, order = 0) => {
      const mesh = new THREE.Mesh(geom, mat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };
    add(this.scene, tube(coil, 0.017, coil.length * 2), filMat);
    // 기둥과, 소켓 캡 위의 유리 기둥
    const wireMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FIL_VERT,
      fragmentShader:
        HEAD +
        `uniform vec4 c; uniform vec3 s; layout(location = 0) out vec4 o; void main() { o = vec4(s + c.rgb * .012, gl_FragCoord.w); }`,
      uniforms: { uVP: engine.u.uVP, c: this.fil, s: (this.wireC = { value: new THREE.Vector3(0.12, 0.12, 0.12) }) },
      side: THREE.DoubleSide,
    });
    for (const [x, y] of [
      [-1.05, 0.75],
      [1.05, -0.75],
    ])
      add(
        this.scene,
        tube(
          [
            [center[0] + x * 0.22, by + 1.1, center[2]],
            [center[0] + x * 0.3, by + 2.0, center[2]],
            [center[0] + x, center[1] - 1.1, center[2] + 0.25 * Math.sin(x * 2.2)],
            [center[0] + x, center[1] + y, center[2] + 0.25 * Math.sin(x * 2.2)],
          ],
          0.03,
          24,
        ),
        wireMat,
      );
    for (const x of [-0.2, 0.62])
      add(
        this.scene,
        tube(
          [
            [center[0], by + 2.1, center[2]],
            [center[0] + x * 0.6, center[1] + 0.2, center[2]],
            [center[0] + x, center[1] + 0.86, center[2] + 0.25 * Math.sin(x * 2.2)],
          ],
          0.014,
          16,
        ),
        wireMat,
      );
    // 유리 벌브(회전면)
    const profile = [
      [1.2, 0.12],
      [1.22, 0.7],
      [1.45, 1.4],
      [2.05, 2.3],
      [2.55, 3.3],
      [2.68, 4.1],
      [2.5, 5.0],
      [1.95, 5.85],
      [1.1, 6.42],
      [0.4, 6.6],
      [0.16, 6.72],
      [0, 6.86],
    ];
    const curve = new THREE.CatmullRomCurve3(profile.map(([radius, y]) => new THREE.Vector3(radius, y, 0)))
        .getPoints(60)
        .map((point) => new THREE.Vector2(Math.max(0, point.x), point.y)),
      bulbGeom = new THREE.LatheGeometry(curve, 72);
    bulbGeom.translate(bx, by, bz);
    const stem = new THREE.LatheGeometry(
      [
        [0.62, 0.1],
        [0.5, 0.9],
        [0.22, 1.5],
        [0.18, 2.1],
        [0.3, 2.3],
        [0, 2.4],
      ].map(([radius, y]) => new THREE.Vector2(radius, y)),
      24,
    );
    stem.translate(bx, by, bz);
    const shell = (side, gain) =>
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        side,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        uniforms: { ...engine.u, c: this.fil, uK: { value: gain } },
        defines: engine.defines,
        vertexShader:
          HEAD +
          `in vec3 position; in vec3 normal; uniform mat4 uVP; out vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = uVP * vec4(position, 1.); }`,
        fragmentShader:
          HEAD +
          `in vec3 vP, vN; layout(location = 0) out vec4 o; uniform vec4 c; uniform float uK;` +
          this.e.lightCode +
          `
        void main() { vec3 V = normalize(uEye - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float nv = clamp(dot(N, V), 0., 1.), f = .04 + .96 * pow(1. - nv, 5.); f = 2. * f / (1. + f); // 앞뒤 두 면의 반사
          vec3 r = env(vP, reflect(-V, N), .03) * uDay * f + uSunL * uDay * uSunK * window(vP) * spec(N, V, uSunDir, vec3(.08), .07, .01);
          vec3 L = uLampPos - vP; float d2 = dot(L, L); r += c.rgb * (.00022 + .0016 * pow(1. - nv, 2.)) * uK; // 안쪽의 되비침과 옅은 흐림
          float edge = pow(1. - nv, 3.); o = vec4(r, clamp(f + edge * .35 * (1. - min(uLamp.w, 1.)), 0., 1.) * .9); }`,
      });
    add(this.glass, stem, shell(THREE.FrontSide, 2), 0);
    add(this.glass, bulbGeom, shell(THREE.BackSide, 1), 1);
    add(this.glass, bulbGeom, shell(THREE.FrontSide, 1), 2);
  }

  /** s: 두루마리가 풀린 길이 */
  update(unrolled) {
    const engine = this.e,
      poses = engine.bodyData,
      temp = engine.lampT,
      x = temp / 2700;
    if (unrolled !== this.unrolled) {
      this.unrolled = unrolled;
      this.rollAt = this.#scrollAt(unrolled);
    } // 풀린 길이가 그대로이면 종이의 모양을 다시 만들지 않는다(대부분의 시간이 그렇다)
    const [rollX, rollY, rollZ, turn] = this.rollAt,
      rollSlot = engine.idx.get('~roll') * 4;
    poses.set([rollX, rollY, rollZ], rollSlot);
    poses.set([Math.sin(turn / 2), 0, 0, Math.cos(turn / 2)], engine.nb * 4 + rollSlot);
    this.#ropeAt();
    // 흑체의 색(빨강→주황→전구색). 밝기는 가시광 영역의 복사이므로 온도의 약 9 제곱으로 커진다
    const glow = x > 0.28 ? 420 * x ** 9 : 0;
    this.fil.value.set(glow, glow * 0.62 * Math.min(1, x ** 2.6), glow * 0.27 * Math.min(1, x ** 5.5), 0);
    const amb = engine.day * 0.12;
    this.wireC.value.set(amb, amb, amb);
    void LAMP_I;
  }
}
