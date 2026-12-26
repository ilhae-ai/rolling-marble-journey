// 부품표(world.json 의 visuals)에서 렌더링용 입체를 조립한다.
// 같은 코드를 Blender 로 내보낼 때도 쓰므로, 베이크한 빛과 형태가 정확히 겹친다.
//
// 정점이 가진 값
//   P 위치  N 법선  O 재질 좌표(나뭇결이나 흠집을 입체적으로 새기기 위한 좌표. x 가 섬유 방향)
//   U UV 전개도 위의 위치  M 재질 번호  T 색 번호  S 부품별 난수  B 움직이는 강체의 번호(0 은 정지)

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (vec) => {
  const len = Math.hypot(vec[0], vec[1], vec[2]) || 1;
  return [vec[0] / len, vec[1] / len, vec[2] / len];
};
const hash = (seed) => {
  let bits = (seed + 0x6d2b79f5) | 0;
  bits = Math.imul(bits ^ (bits >>> 15), bits | 1);
  bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
  return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
};

export class Writer {
  constructor(cap = 1 << 16) {
    this.n = 0;
    this.cap = cap;
    this.P = new Float32Array(cap * 3);
    this.N = new Float32Array(cap * 3);
    this.O = new Float32Array(cap * 3);
    this.U = new Float32Array(cap * 2);
    this.C = new Uint32Array(cap);
    this.M = new Uint8Array(cap);
    this.T = new Uint8Array(cap);
    this.S = new Uint8Array(cap);
    this.B = new Uint16Array(cap);
    this.charts = []; // [폭, 높이, 밀도]
    this.groups = new Map(); // 렌더링 단위 → 삼각형 번호
    this.part = null;
    this.chart = 0;
    this.count = 0;
  }
  #grow(need) {
    if (this.n + need <= this.cap) return;
    while (this.n + need > this.cap) this.cap *= 2;
    const old = this.M.length;
    for (const key of ['P', 'N', 'O', 'U', 'C', 'M', 'T', 'S', 'B']) {
      const oldArr = this[key],
        newArr = new oldArr.constructor((oldArr.length / old) * this.cap);
      newArr.set(oldArr);
      this[key] = newArr;
    }
  }
  /** 이제부터 만들 부품의 배치 위치와 재질 */
  begin({
    pos = [0, 0, 0],
    rot = [0, 0, 0, 1],
    mat = 0,
    tint = 0,
    group = 'static',
    body = 0,
    grain = 'x',
    density = 8,
    seed,
  }) {
    const id = seed ?? this.count;
    this.count++;
    const [x, y, z, w] = rot;
    this.part = {
      px: pos[0],
      py: pos[1],
      pz: pos[2],
      mat,
      tint,
      body,
      density,
      s: Math.floor(hash(id * 7919 + 13) * 255.99),
      m: [
        1 - 2 * (y * y + z * z),
        2 * (x * y - z * w),
        2 * (x * z + y * w),
        2 * (x * y + z * w),
        1 - 2 * (x * x + z * z),
        2 * (y * z - x * w),
        2 * (x * z - y * w),
        2 * (y * z + x * w),
        1 - 2 * (x * x + y * y),
      ],
      g: grain === 'y' ? 1 : grain === 'z' ? 2 : 0,
      ox: hash(id * 31 + 1) * 40,
      oy: 2 + hash(id * 31 + 2) * 7,
      oz: (hash(id * 31 + 3) - 0.5) * 12,
    };
    let groupIdx = this.groups.get(group);
    if (!groupIdx) this.groups.set(group, (groupIdx = []));
    this.idx = groupIdx;
  }
  openChart(width, height, densityScale = 1) {
    this.charts.push([Math.max(width, 0.02), Math.max(height, 0.02), this.part.density * densityScale]);
    this.chart = this.charts.length - 1;
  }
  vert(x, y, z, nx, ny, nz, u, v) {
    if (this.n >= this.cap) this.#grow(1024);
    const i = this.n++,
      part = this.part,
      rotMat = part.m,
      offset = i * 3;
    this.P[offset] = part.px + rotMat[0] * x + rotMat[1] * y + rotMat[2] * z;
    this.P[offset + 1] = part.py + rotMat[3] * x + rotMat[4] * y + rotMat[5] * z;
    this.P[offset + 2] = part.pz + rotMat[6] * x + rotMat[7] * y + rotMat[8] * z;
    this.N[offset] = rotMat[0] * nx + rotMat[1] * ny + rotMat[2] * nz;
    this.N[offset + 1] = rotMat[3] * nx + rotMat[4] * ny + rotMat[5] * nz;
    this.N[offset + 2] = rotMat[6] * nx + rotMat[7] * ny + rotMat[8] * nz;
    if (part.g === 1) {
      this.O[offset] = y + part.ox;
      this.O[offset + 1] = x + part.oy;
      this.O[offset + 2] = z + part.oz;
    } else if (part.g === 2) {
      this.O[offset] = z + part.ox;
      this.O[offset + 1] = y + part.oy;
      this.O[offset + 2] = x + part.oz;
    } else {
      this.O[offset] = x + part.ox;
      this.O[offset + 1] = y + part.oy;
      this.O[offset + 2] = z + part.oz;
    }
    this.U[i * 2] = u;
    this.U[i * 2 + 1] = v;
    this.C[i] = this.chart;
    this.M[i] = part.mat;
    this.T[i] = part.tint;
    this.S[i] = part.s;
    this.B[i] = part.body;
    return i;
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }

  // ---------------------------------------------------------------- 기본 도형
  box([sizeX, sizeY, sizeZ], radius = 0.05, seg = 2) {
    const half = [sizeX / 2, sizeY / 2, sizeZ / 2];
    radius = Math.min(radius, half[0] * 0.98, half[1] * 0.98, half[2] * 0.98);
    const knots = []; // 한 면이 45° 꺾이는 지점까지를 맡는다
    for (let i = 0; i <= seg; i++) knots.push([-1, -Math.tan((Math.PI / 4) * (1 - i / seg))]);
    for (let i = 0; i <= seg; i++) knots.push([1, Math.tan((Math.PI / 4) * (i / seg))]);
    const faces = [
      [0, 1, 2, 1],
      [0, 2, 1, -1],
      [1, 2, 0, 1],
      [1, 0, 2, -1],
      [2, 0, 1, 1],
      [2, 1, 0, -1],
    ]; // 법선 축, u 축, v 축, 방향(u×v=±n)
    for (const [axisN, axisU, axisV, sign] of faces) {
      const faceW = 2 * half[axisU],
        faceH = 2 * half[axisV],
        base = this.n,
        rowLen = knots.length;
      this.openChart(faceW, faceH);
      for (const [signV, tanV] of knots)
        for (const [signU, tanU] of knots) {
          const normal = [0, 0, 0];
          normal[axisN] = sign;
          normal[axisU] = tanU;
          normal[axisV] = tanV;
          const invLen = 1 / Math.hypot(normal[0], normal[1], normal[2]);
          const point = [0, 0, 0];
          point[axisN] = sign * (half[axisN] - radius) + radius * normal[axisN] * invLen;
          point[axisU] = signU * (half[axisU] - radius) + radius * tanU * invLen;
          point[axisV] = signV * (half[axisV] - radius) + radius * tanV * invLen;
          this.vert(
            point[0],
            point[1],
            point[2],
            normal[0] * invLen,
            normal[1] * invLen,
            normal[2] * invLen,
            point[axisU] + half[axisU],
            point[axisV] + half[axisV],
          );
        }
      const flip = sign < 0 ? !this.#cyc(axisN, axisU, axisV) : this.#cyc(axisN, axisU, axisV);
      for (let j = 0; j < rowLen - 1; j++)
        for (let i = 0; i < rowLen - 1; i++) {
          const a = base + j * rowLen + i,
            b = a + 1,
            c = a + rowLen + 1,
            d = a + rowLen;
          if (flip) this.quad(a, b, c, d);
          else this.quad(a, d, c, b);
        }
    }
  }
  #cyc(axisN, axisU, axisV) {
    return (axisU + 1) % 3 === axisV && (axisV + 1) % 3 === axisN;
  }

  /** 단면 [반지름, 높이, …] 을 y 축 둘레로 회전한다. 아래에서 위로 바깥쪽을 따라가는 방향으로 적는다 */
  lathe(profile, segs = 48, { a0: startAngle = 0, a1: endAngle = TAU, sharp = 0.6 } = {}) {
    const count = profile.length / 2,
      radii = [],
      heights = [],
      arcLens = [0];
    let rmax = 0;
    for (let i = 0; i < count; i++) {
      radii.push(profile[i * 2]);
      heights.push(profile[i * 2 + 1]);
      rmax = Math.max(rmax, radii[i]);
      if (i) arcLens.push(arcLens[i - 1] + Math.hypot(radii[i] - radii[i - 1], heights[i] - heights[i - 1]));
    }
    const segNormals = [];
    for (let i = 0; i < count - 1; i++) {
      const dr = radii[i + 1] - radii[i],
        dy = heights[i + 1] - heights[i],
        len = Math.hypot(dr, dy) || 1;
      segNormals.push([dy / len, -dr / len]);
    }
    const arcWidth = (endAngle - startAngle) * rmax,
      cuts = Math.max(1, Math.ceil(arcWidth / 60));
    for (let cutNo = 0; cutNo < cuts; cutNo++) {
      const cutStart = startAngle + ((endAngle - startAngle) * cutNo) / cuts,
        cutEnd = startAngle + ((endAngle - startAngle) * (cutNo + 1)) / cuts,
        cutSegs = Math.max(2, Math.ceil(segs / cuts));
      this.openChart(arcWidth / cuts, arcLens[count - 1]);
      for (let i = 0; i < count - 1; i++) {
        if (arcLens[i + 1] - arcLens[i] < 1e-6) continue;
        const smooth = (j, segIdx) => {
          if (j < 0 || j >= count - 1) return segNormals[segIdx];
          const cosAngle = segNormals[j][0] * segNormals[segIdx][0] + segNormals[j][1] * segNormals[segIdx][1];
          if (cosAngle < Math.cos(sharp)) return segNormals[segIdx];
          const x = segNormals[j][0] + segNormals[segIdx][0],
            y = segNormals[j][1] + segNormals[segIdx][1],
            len = Math.hypot(x, y);
          return [x / len, y / len];
        };
        const normalLo = smooth(i - 1, i),
          normalHi = smooth(i + 1, i),
          base = this.n;
        for (let j = 0; j <= cutSegs; j++) {
          const angle = cutStart + ((cutEnd - cutStart) * j) / cutSegs,
            cosA = Math.cos(angle),
            sinA = Math.sin(angle),
            u = (angle - cutStart) * rmax;
          this.vert(
            radii[i] * sinA,
            heights[i],
            radii[i] * cosA,
            normalLo[0] * sinA,
            normalLo[1],
            normalLo[0] * cosA,
            u,
            arcLens[i],
          );
          this.vert(
            radii[i + 1] * sinA,
            heights[i + 1],
            radii[i + 1] * cosA,
            normalHi[0] * sinA,
            normalHi[1],
            normalHi[0] * cosA,
            u,
            arcLens[i + 1],
          );
        }
        for (let j = 0; j < cutSegs; j++) {
          const first = base + j * 2;
          if (radii[i] > 1e-6) this.tri(first, first + 2, first + 3);
          if (radii[i + 1] > 1e-6) this.tri(first, first + 3, first + 1);
        }
      }
    }
  }

  cyl(radius, height, { bevel, segs } = {}) {
    const bevelSize = Math.min(bevel ?? 0.06, radius * 0.4, height * 0.3),
      halfHeight = height / 2,
      bevelInset = 0.293 * bevelSize;
    this.lathe(
      [
        0,
        -halfHeight,
        radius - bevelSize,
        -halfHeight,
        radius - bevelInset,
        -halfHeight + bevelInset,
        radius,
        -halfHeight + bevelSize,
        radius,
        halfHeight - bevelSize,
        radius - bevelInset,
        halfHeight - bevelInset,
        radius - bevelSize,
        halfHeight,
        0,
        halfHeight,
      ],
      segs ?? Math.max(16, Math.min(96, Math.ceil(18 + radius * 12))),
      { sharp: 0.85 },
    );
  }

  /** 철사. pts 는 [x,y,z, …] */
  tube(pts, radius, { segs = 10, caps = true, closed = false } = {}) {
    const count = pts.length / 3,
      pointAt = (i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
    const tangents = [];
    for (let i = 0; i < count; i++)
      tangents.push(
        norm(
          sub(
            pointAt(closed ? (i + 1) % count : Math.min(count - 1, i + 1)),
            pointAt(closed ? (i - 1 + count) % count : Math.max(0, i - 1)),
          ),
        ),
      );
    let frameU =
      Math.abs(tangents[0][1]) < 0.9 ? norm(cross([0, 1, 0], tangents[0])) : norm(cross([1, 0, 0], tangents[0]));
    let prev = -1;
    const per = TAU * radius,
      MAX = 70,
      ring = [];
    const total = (() => {
      let sum = 0;
      for (let i = 1; i < count; i++)
        sum += Math.hypot(
          pts[i * 3] - pts[i * 3 - 3],
          pts[i * 3 + 1] - pts[i * 3 - 2],
          pts[i * 3 + 2] - pts[i * 3 - 1],
        );
      return sum;
    })();
    const parts = Math.max(1, Math.ceil(total / MAX)),
      cut = total / parts;
    let chartNo = 0,
      acc = 0;
    this.openChart(cut, per);
    const emit = (i, texU) => {
      const tangent = tangents[i],
        frameV = cross(tangent, frameU),
        center = pointAt(i),
        first = this.n;
      for (let j = 0; j <= segs; j++) {
        const angle = (j / segs) * TAU,
          cosA = Math.cos(angle),
          sinA = Math.sin(angle),
          nx = frameU[0] * cosA + frameV[0] * sinA,
          ny = frameU[1] * cosA + frameV[1] * sinA,
          nz = frameU[2] * cosA + frameV[2] * sinA;
        this.vert(
          center[0] + nx * radius,
          center[1] + ny * radius,
          center[2] + nz * radius,
          nx,
          ny,
          nz,
          texU,
          (j / segs) * per,
        );
      }
      return first;
    };
    for (let i = 0; i < count; i++) {
      if (i) {
        acc += Math.hypot(
          pts[i * 3] - pts[i * 3 - 3],
          pts[i * 3 + 1] - pts[i * 3 - 2],
          pts[i * 3 + 2] - pts[i * 3 - 1],
        );
        const tangent = tangents[i],
          along = frameU[0] * tangent[0] + frameU[1] * tangent[1] + frameU[2] * tangent[2];
        frameU = norm([frameU[0] - along * tangent[0], frameU[1] - along * tangent[1], frameU[2] - along * tangent[2]]);
      }
      const ringStart = emit(i, acc - chartNo * cut);
      if (prev >= 0) for (let j = 0; j < segs; j++) this.quad(prev + j, prev + j + 1, ringStart + j + 1, ringStart + j);
      prev = ringStart;
      if (acc >= (chartNo + 1) * cut - 1e-6 && i < count - 1) {
        chartNo++;
        this.openChart(cut + 0.5, per);
        prev = emit(i, 0);
        acc = chartNo * cut;
      }
      ring[i ? 1 : 0] = { p: pointAt(i), t: tangents[i], u: [...frameU] };
    }
    if (caps)
      for (const end of [0, 1]) {
        const { p: capPos, t: tangent, u: capU } = ring[end] ?? ring[0],
          sign = end ? 1 : -1,
          capV = cross(tangent, capU);
        this.openChart(2 * radius, 2 * radius);
        const centerIdx = this.vert(
            capPos[0] + tangent[0] * radius * 0.35 * sign,
            capPos[1] + tangent[1] * radius * 0.35 * sign,
            capPos[2] + tangent[2] * radius * 0.35 * sign,
            tangent[0] * sign,
            tangent[1] * sign,
            tangent[2] * sign,
            radius,
            radius,
          ),
          rimStart = this.n;
        for (let j = 0; j <= segs; j++) {
          const angle = (j / segs) * TAU,
            x = Math.cos(angle),
            y = Math.sin(angle),
            normal = norm([
              capU[0] * x + capV[0] * y + tangent[0] * sign,
              capU[1] * x + capV[1] * y + tangent[1] * sign,
              capU[2] * x + capV[2] * y + tangent[2] * sign,
            ]);
          this.vert(
            capPos[0] + (capU[0] * x + capV[0] * y) * radius,
            capPos[1] + (capU[1] * x + capV[1] * y) * radius,
            capPos[2] + (capU[2] * x + capV[2] * y) * radius,
            normal[0],
            normal[1],
            normal[2],
            radius + radius * x,
            radius + radius * y,
          );
        }
        for (let j = 0; j < segs; j++)
          if (end) this.tri(centerIdx, rimStart + j, rimStart + j + 1);
          else this.tri(centerIdx, rimStart + j + 1, rimStart + j);
      }
  }

  /** XY 평면의 다각형(반시계 방향)을 Z 방향으로 밀어낸다. 볼록한 모서리는 bevel 로 둥글린다 */
  extrude(poly, depth, bevel = 0.06) {
    const count = poly.length / 2,
      pts = [];
    for (let i = 0; i < count; i++) {
      const prevPt = [poly[((i + count - 1) % count) * 2], poly[((i + count - 1) % count) * 2 + 1]],
        cornerPt = [poly[i * 2], poly[i * 2 + 1]],
        nextPt = [poly[((i + 1) % count) * 2], poly[((i + 1) % count) * 2 + 1]];
      const lenIn = Math.hypot(cornerPt[0] - prevPt[0], cornerPt[1] - prevPt[1]),
        lenOut = Math.hypot(nextPt[0] - cornerPt[0], nextPt[1] - cornerPt[1]);
      const dirIn = [(cornerPt[0] - prevPt[0]) / lenIn, (cornerPt[1] - prevPt[1]) / lenIn],
        dirOut = [(nextPt[0] - cornerPt[0]) / lenOut, (nextPt[1] - cornerPt[1]) / lenOut],
        turn = dirIn[0] * dirOut[1] - dirIn[1] * dirOut[0];
      const half = Math.atan2(turn, dirIn[0] * dirOut[0] + dirIn[1] * dirOut[1]) / 2;
      const normalIn = [dirIn[1], -dirIn[0]],
        normalOut = [dirOut[1], -dirOut[0]];
      if (turn <= 0.02) {
        pts.push([cornerPt[0], cornerPt[1], normalIn, normalOut, half]);
        continue;
      }
      const trim = Math.min(bevel * Math.tan(half), lenIn * 0.45, lenOut * 0.45),
        radius = trim / Math.tan(half),
        arcCenter = [
          cornerPt[0] - dirIn[0] * trim - normalIn[0] * radius,
          cornerPt[1] - dirIn[1] * trim - normalIn[1] * radius,
        ];
      const arcSteps = Math.max(2, Math.ceil(half / 0.35)),
        startAngle = Math.atan2(normalIn[1], normalIn[0]);
      for (let step = 0; step <= arcSteps; step++) {
        const angle = startAngle + (2 * half * step) / arcSteps,
          arcNormal = [Math.cos(angle), Math.sin(angle)];
        pts.push([arcCenter[0] + arcNormal[0] * radius, arcCenter[1] + arcNormal[1] * radius, arcNormal, arcNormal, 0]);
      }
    }
    const ptCount = pts.length,
      halfDepth = depth / 2,
      edgeBevel = Math.min(bevel, halfDepth * 0.4),
      flatHalf = halfDepth - edgeBevel;
    let per = 0;
    const arcLens = [0];
    for (let i = 0; i < ptCount; i++) {
      const cur = pts[i],
        next = pts[(i + 1) % ptCount];
      per += Math.hypot(next[0] - cur[0], next[1] - cur[1]);
      arcLens.push(per);
    }
    // 옆면. 날카로운 모서리에서는 UV 전개도도 나눈다
    const side = (start, end) => {
      this.openChart(arcLens[end] - arcLens[start], depth);
      for (let i = start; i < end; i++) {
        const cur = pts[i % ptCount],
          next = pts[(i + 1) % ptCount],
          normalCur = cur[3],
          normalNext = next[2],
          first = this.n;
        for (const [pt, normal, u] of [
          [cur, normalCur, arcLens[i] - arcLens[start]],
          [next, normalNext, arcLens[i + 1] - arcLens[start]],
        ])
          for (const z of [-flatHalf, flatHalf]) this.vert(pt[0], pt[1], z, normal[0], normal[1], 0, u, z + halfDepth);
        this.quad(first, first + 2, first + 3, first + 1);
        // 끝부분 모따기
        for (const sign of [-1, 1]) {
          const capStart = this.n,
            diag = Math.SQRT1_2;
          for (const [pt, normal, u] of [
            [cur, normalCur, arcLens[i] - arcLens[start]],
            [next, normalNext, arcLens[i + 1] - arcLens[start]],
          ]) {
            this.vert(pt[0], pt[1], sign * flatHalf, normal[0], normal[1], 0, u, sign * flatHalf + halfDepth);
            this.vert(
              pt[0] - normal[0] * edgeBevel * 0.293,
              pt[1] - normal[1] * edgeBevel * 0.293,
              sign * (flatHalf + edgeBevel * 0.707),
              normal[0] * diag,
              normal[1] * diag,
              sign * diag,
              u,
              sign * (flatHalf + edgeBevel * 0.5) + halfDepth,
            );
            this.vert(
              pt[0] - normal[0] * edgeBevel,
              pt[1] - normal[1] * edgeBevel,
              sign * halfDepth,
              0,
              0,
              sign,
              u,
              sign * halfDepth + halfDepth,
            );
          }
          if (sign > 0) {
            this.quad(capStart, capStart + 3, capStart + 4, capStart + 1);
            this.quad(capStart + 1, capStart + 4, capStart + 5, capStart + 2);
          } else {
            this.quad(capStart, capStart + 1, capStart + 4, capStart + 3);
            this.quad(capStart + 1, capStart + 2, capStart + 5, capStart + 4);
          }
        }
      }
    };
    let firstSharp = pts.findIndex((pt) => pt[2] !== pt[3]);
    if (firstSharp < 0) firstSharp = 0;
    // i0 부터 한 바퀴(배열을 회전)
    const rot = pts.slice(firstSharp).concat(pts.slice(0, firstSharp));
    pts.splice(0, ptCount, ...rot);
    per = 0;
    for (let i = 0; i < ptCount; i++) {
      const cur = pts[i],
        next = pts[(i + 1) % ptCount];
      per += Math.hypot(next[0] - cur[0], next[1] - cur[1]);
      arcLens[i + 1] = per;
    }
    let runStart = 0;
    for (let i = 1; i <= ptCount; i++)
      if (i === ptCount || pts[i][2] !== pts[i][3] || arcLens[i] - arcLens[runStart] > 40) {
        side(runStart, i);
        runStart = i;
      }
    // 뚜껑
    let minX = 1e9,
      minY = 1e9,
      maxX = -1e9,
      maxY = -1e9;
    for (const pt of pts) {
      minX = Math.min(minX, pt[0]);
      maxX = Math.max(maxX, pt[0]);
      minY = Math.min(minY, pt[1]);
      maxY = Math.max(maxY, pt[1]);
    }
    const flat = pts.map((pt) => {
      const sumX = pt[2][0] + pt[3][0],
        sumY = pt[2][1] + pt[3][1],
        len = Math.hypot(sumX, sumY) || 1,
        cosHalf = Math.max(0.35, (pt[2][0] * sumX + pt[2][1] * sumY) / len);
      return [pt[0] - (sumX / len) * (edgeBevel / cosHalf), pt[1] - (sumY / len) * (edgeBevel / cosHalf)];
    });
    const tris = earclip(flat);
    for (const sign of [-1, 1]) {
      this.openChart(maxX - minX, maxY - minY);
      const first = this.n;
      for (const pt of flat) this.vert(pt[0], pt[1], sign * halfDepth, 0, 0, sign, pt[0] - minX, pt[1] - minY);
      for (const [i, j, k] of tris)
        if (sign > 0) this.tri(first + i, first + j, first + k);
        else this.tri(first + i, first + k, first + j);
    }
  }

  ball(radius, segsU = 64, segsV = 40) {
    this.openChart(TAU * radius, Math.PI * radius, 0.25);
    const first = this.n;
    for (let j = 0; j <= segsV; j++)
      for (let i = 0; i <= segsU; i++) {
        const azimuth = (i / segsU) * TAU,
          polar = (j / segsV) * Math.PI,
          sinPolar = Math.sin(polar),
          normal = [sinPolar * Math.cos(azimuth), Math.cos(polar), sinPolar * Math.sin(azimuth)];
        this.vert(
          normal[0] * radius,
          normal[1] * radius,
          normal[2] * radius,
          normal[0],
          normal[1],
          normal[2],
          azimuth * radius,
          polar * radius,
        );
      }
    for (let j = 0; j < segsV; j++)
      for (let i = 0; i < segsU; i++) {
        const cur = first + j * (segsU + 1) + i,
          nextRow = cur + segsU + 1;
        if (j) this.tri(cur, cur + 1, nextRow + 1);
        if (j < segsV - 1) this.tri(cur, nextRow + 1, nextRow);
      }
  }

  /** 두께가 있는 회전면(깔때기·접시·종). profile 양쪽에 t 만큼 두께를 주고 가장자리를 둥글게 잇는다 */
  shell(profile, thickness, segs, opt) {
    const count = profile.length / 2,
      outer = [],
      inner = [];
    for (let i = 0; i < count; i++) {
      const prevIdx = Math.max(0, i - 1),
        nextIdx = Math.min(count - 1, i + 1),
        dr = profile[nextIdx * 2] - profile[prevIdx * 2],
        dy = profile[nextIdx * 2 + 1] - profile[prevIdx * 2 + 1],
        len = Math.hypot(dr, dy) || 1,
        normalR = dy / len,
        ny = -dr / len;
      outer.push(Math.max(0, profile[i * 2] + normalR * thickness), profile[i * 2 + 1] + ny * thickness); // 바깥(아래)쪽
      inner.unshift(Math.max(0, profile[i * 2] - normalR * thickness), profile[i * 2 + 1] - ny * thickness); // 안(위)쪽
    }
    const rim = [count - 1].map((i) => {
      const dr = profile[i * 2] - profile[i * 2 - 2],
        dy = profile[i * 2 + 1] - profile[i * 2 - 1],
        len = Math.hypot(dr, dy) || 1;
      return [profile[i * 2] + (dr / len) * thickness, profile[i * 2 + 1] + (dy / len) * thickness];
    })[0];
    const loop = [...outer, ...rim, ...inner];
    if (profile[0] > 1e-3) {
      const dr = profile[2] - profile[0],
        dy = profile[3] - profile[1],
        len = Math.hypot(dr, dy) || 1;
      loop.push(profile[0] - (dr / len) * thickness, profile[1] - (dy / len) * thickness, outer[0], outer[1]);
    }
    this.lathe(loop, segs, { sharp: 1.0, ...opt });
  }

  /** 납작한 사각형(종이·잎 등). 양면 */
  sheet(cols, rows, surface, width = 1, height = 1) {
    for (const sign of [1, -1]) {
      this.openChart(width, height);
      const first = this.n;
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          const u = i / cols,
            v = j / rows,
            point = surface(u, v),
            eps = 1e-3,
            uPlus = surface(Math.min(1, u + eps), v),
            uMinus = surface(Math.max(0, u - eps), v),
            vPlus = surface(u, Math.min(1, v + eps)),
            vMinus = surface(u, Math.max(0, v - eps));
          const normal = norm(cross(sub(uPlus, uMinus), sub(vPlus, vMinus)));
          this.vert(
            point[0] + normal[0] * 0.012 * sign,
            point[1] + normal[1] * 0.012 * sign,
            point[2] + normal[2] * 0.012 * sign,
            normal[0] * sign,
            normal[1] * sign,
            normal[2] * sign,
            u * width,
            v * height,
          );
        }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const cur = first + j * (cols + 1) + i,
            nextRow = cur + cols + 1;
          if (sign > 0) this.quad(cur, cur + 1, nextRow + 1, nextRow);
          else this.quad(cur, nextRow, nextRow + 1, cur + 1);
        }
    }
  }

  // ---------------------------------------------------------------- UV 전개도를 이미지 한 장에 채워 넣기
  pack(width, pad = 2, fit = 1) {
    const list = this.charts.map(([chartW, chartH, density], i) => {
      let pixW = Math.max(2, Math.ceil(chartW * density * fit)),
        pixH = Math.max(2, Math.ceil(chartH * density * fit)),
        turned = pixH > pixW;
      if (turned) [pixW, pixH] = [pixH, pixW];
      return { i, w: pixW, h: pixH, t: turned };
    });
    list.sort((p, q) => q.h - p.h || q.w - p.w || p.i - q.i);
    const rects = new Array(list.length),
      sky = [[0, 0, width]]; // [x, y, 폭]
    let top = 0;
    for (const item of list) {
      const boxW = item.w + pad * 2,
        boxH = item.h + pad * 2;
      if (boxW > width) throw new Error(`UV 전개도가 폭에 들어가지 않는다 ${boxW}`);
      let best = Infinity,
        bestX = 0,
        bestIdx = 0;
      for (let i = 0; i < sky.length; i++) {
        const x = sky[i][0];
        if (x + boxW > width) break;
        let y = 0,
          remaining = boxW;
        for (let j = i; remaining > 0; j++) {
          y = Math.max(y, sky[j][1]);
          remaining -= sky[j][2] - (j === i ? 0 : 0);
        }
        if (y + boxH < best) {
          best = y + boxH;
          bestX = x;
          bestIdx = i;
        }
      }
      const y = best - boxH;
      rects[item.i] = { x: bestX + pad, y: y + pad, w: item.w, h: item.h, t: item.t };
      let remaining = boxW,
        i = bestIdx;
      const add = [bestX, best, boxW];
      while (remaining > 0) {
        const seg = sky[i];
        if (seg[2] <= remaining) {
          remaining -= seg[2];
          sky.splice(i, 1);
        } else {
          seg[0] += remaining;
          seg[2] -= remaining;
          remaining = 0;
        }
      }
      sky.splice(bestIdx, 0, add);
      for (let j = 0; j < sky.length - 1;)
        if (sky[j][1] === sky[j + 1][1]) {
          sky[j][2] += sky[j + 1][2];
          sky.splice(j + 1, 1);
        } else j++;
      top = Math.max(top, best);
    }
    this.rects = rects;
    this.atlas = { width, height: top };
    const atlasUv = (this.LM = new Float32Array(this.n * 2));
    for (let i = 0; i < this.n; i++) {
      const chartNo = this.C[i],
        rect = rects[chartNo],
        [chartW, chartH] = this.charts[chartNo];
      let u = Math.min(1, Math.max(0, this.U[i * 2] / chartW)),
        v = Math.min(1, Math.max(0, this.U[i * 2 + 1] / chartH));
      if (rect.t) [u, v] = [v, u];
      atlasUv[i * 2] = rect.x + 0.5 + u * (rect.w - 1);
      atlasUv[i * 2 + 1] = rect.y + 0.5 + v * (rect.h - 1); // 픽셀 단위. 가장자리 픽셀의 중심을 쓴다
    }
    return this.atlas;
  }
}

/** 다각형을 삼각형으로 분할한다. 겹친 점은 먼저 하나로 합친다 */
function earclip(pts) {
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const prevPt = pts[(i + pts.length - 1) % pts.length];
    if (Math.hypot(pts[i][0] - prevPt[0], pts[i][1] - prevPt[1]) > 1e-5) idx.push(i);
  }
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    out = [];
  while (idx.length > 3) {
    const count = idx.length;
    let pick = -1,
      most = -1,
      flat = -1;
    for (let i = 0; i < count; i++) {
      const prevPt = pts[idx[(i + count - 1) % count]],
        earPt = pts[idx[i]],
        nextPt = pts[idx[(i + 1) % count]],
        signedArea = area(prevPt, earPt, nextPt);
      if (Math.abs(signedArea) < 1e-9) {
        flat = i;
        continue;
      }
      if (signedArea < 0 || signedArea <= most) continue;
      if (
        idx.some((other) => {
          const otherPt = pts[other];
          return (
            area(prevPt, earPt, otherPt) > 1e-9 &&
            area(earPt, nextPt, otherPt) > 1e-9 &&
            area(nextPt, prevPt, otherPt) > 1e-9
          );
        })
      )
        continue;
      most = signedArea;
      pick = i;
    }
    if (pick < 0) {
      if (flat < 0) throw new Error('다각형을 분할할 수 없다');
      idx.splice(flat, 1);
      continue;
    }
    out.push([idx[(pick + count - 1) % count], idx[pick], idx[(pick + 1) % count]]);
    idx.splice(pick, 1);
  }
  out.push(idx);
  return out;
}
export { TAU, norm, cross, sub, hash };
