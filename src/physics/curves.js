// 매끄러운 곡선·회전면과 공 사이의 최근접점 계산.
//
// 삼각형 메시나 꺾은선으로 근사한 레일은 이음매를 넘을 때마다 공의 속도를
// 조금씩 빼앗는다(한 바퀴 2π를 N등분하면 약 4π²/N의 에너지 손실).
// 여기서는 3차 에르미트 곡선 그대로 최근접점을 풀기 때문에 그런 인위적인 손실이 없다.
//
// 어느 브라우저에서나 비트 단위로 같은 결과가 나오도록, 연산은 + - * / sqrt만 쓴다.

/** 철사(반지름 r의 원형 단면을 곡선을 따라 스윕한 것) */
export class Wire {
  constructor(def) {
    this.id = def.id;
    this.r = def.r;
    this.mu = def.mu ?? 0.3;
    this.e = def.e ?? 0.25;
    this.crr = def.crr ?? 0.0012; // 구름 저항 계수
    this.spin = def.spin ?? 0.003; // 접점 둘레의 스핀 마찰(접촉 반지름/공 반지름 × μ)
    this.sound = def.sound ?? 'rail';
    const count = (this.n = def.pts.length / 3);
    if (!(count >= 2) || count % 1)
      throw new Error(`철사에는 점이 2 개 이상 있어야 한다(${def.id ?? '이름 없음'}: ${count} 개)`);
    this.P = Float64Array.from(def.pts);
    const tangents = (this.T = new Float64Array(count * 3));
    const points = this.P;
    // 현 길이 매개변수의 중심 차분으로 접선을 구한다(C1 연속)
    for (let i = 0; i < count; i++) {
      const prevAt = Math.max(0, i - 1) * 3,
        nextAt = Math.min(count - 1, i + 1) * 3;
      let dx = points[nextAt] - points[prevAt],
        dy = points[nextAt + 1] - points[prevAt + 1],
        dz = points[nextAt + 2] - points[prevAt + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      tangents[i * 3] = dx / len;
      tangents[i * 3 + 1] = dy / len;
      tangents[i * 3 + 2] = dz / len;
    }
    this.H = new Float64Array(count - 1);
    const lo = (this.lo = [Infinity, Infinity, Infinity]);
    const hi = (this.hi = [-Infinity, -Infinity, -Infinity]);
    for (let i = 0; i < count; i++) {
      for (let axis = 0; axis < 3; axis++) {
        lo[axis] = Math.min(lo[axis], points[i * 3 + axis]);
        hi[axis] = Math.max(hi[axis], points[i * 3 + axis]);
      }
      if (i < count - 1) {
        const dx = points[i * 3 + 3] - points[i * 3],
          dy = points[i * 3 + 4] - points[i * 3 + 1],
          dz = points[i * 3 + 5] - points[i * 3 + 2];
        this.H[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (!(this.H[i] > 1e-9)) throw new Error(`철사에 같은 점이 잇달아 있다(${def.id ?? '이름 없음'}: ${i} 번째)`); // 길이 0 인 구간은 법선이 NaN 이 되어 공이 그 자리에 굳는다
      }
    }
    // 최근접점 출력값
    this.nx = 0;
    this.ny = 0;
    this.nz = 0;
    this.gap = Infinity;
    this.tx = 0;
    this.ty = 0;
    this.tz = 0;
  }

  near(x, y, z, margin) {
    const { lo, hi } = this;
    return (
      x > lo[0] - margin &&
      x < hi[0] + margin &&
      y > lo[1] - margin &&
      y < hi[1] + margin &&
      z > lo[2] - margin &&
      z < hi[2] + margin
    );
  }

  /** 전체 탐색. 가장 가까운 구간의 번호를 돌려준다 */
  locate(x, y, z) {
    const { P: points, n: count } = this;
    const stride = 4;
    let best = Infinity,
      bestAt = 0;
    for (let i = 0; i < count; i += stride) {
      const dx = points[i * 3] - x,
        dy = points[i * 3 + 1] - y,
        dz = points[i * 3 + 2] - z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < best) {
        best = distSq;
        bestAt = i;
      }
    }
    const first = Math.max(0, bestAt - stride),
      last = Math.min(count - 1, bestAt + stride);
    for (let i = first; i <= last; i++) {
      const dx = points[i * 3] - x,
        dy = points[i * 3 + 1] - y,
        dz = points[i * 3 + 2] - z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < best) {
        best = distSq;
        bestAt = i;
      }
    }
    return Math.min(bestAt, count - 2);
  }

  /** 공 중심 (x,y,z)·반지름 R에 대한 법선과 틈. seg는 탐색을 시작할 구간 */
  eval(x, y, z, radius, seg) {
    const { P: points, T: tangents, H: lengths, n: count } = this;
    let i = seg,
      u = 0.5;
    for (let hop = 0; hop < 6; hop++) {
      const startAt = i * 3,
        endAt = startAt + 3,
        segLen = lengths[i];
      const chordX = points[endAt] - points[startAt],
        chordY = points[endAt + 1] - points[startAt + 1],
        chordZ = points[endAt + 2] - points[startAt + 2];
      u =
        ((x - points[startAt]) * chordX + (y - points[startAt + 1]) * chordY + (z - points[startAt + 2]) * chordZ) /
        (segLen * segLen);
      if (u < -0.02 && i > 0) {
        i--;
        continue;
      }
      if (u > 1.02 && i < count - 2) {
        i++;
        continue;
      }
      break;
    }
    const startAt = i * 3,
      endAt = startAt + 3,
      segLen = lengths[i];
    if (u < 0) u = 0;
    else if (u > 1) u = 1;
    let nearX = 0,
      nearY = 0,
      nearZ = 0,
      d1x = 0,
      d1y = 0,
      d1z = 0;
    for (let iter = 0; iter < 3; iter++) {
      const u2 = u * u,
        u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1,
        h10 = (u3 - 2 * u2 + u) * segLen,
        h01 = 3 * u2 - 2 * u3,
        h11 = (u3 - u2) * segLen;
      const g00 = 6 * u2 - 6 * u,
        g10 = (3 * u2 - 4 * u + 1) * segLen,
        g01 = -g00,
        g11 = (3 * u2 - 2 * u) * segLen;
      const k00 = 12 * u - 6,
        k10 = (6 * u - 4) * segLen,
        k01 = -k00,
        k11 = (6 * u - 2) * segLen;
      nearX = h00 * points[startAt] + h10 * tangents[startAt] + h01 * points[endAt] + h11 * tangents[endAt];
      nearY =
        h00 * points[startAt + 1] + h10 * tangents[startAt + 1] + h01 * points[endAt + 1] + h11 * tangents[endAt + 1];
      nearZ =
        h00 * points[startAt + 2] + h10 * tangents[startAt + 2] + h01 * points[endAt + 2] + h11 * tangents[endAt + 2];
      d1x = g00 * points[startAt] + g10 * tangents[startAt] + g01 * points[endAt] + g11 * tangents[endAt];
      d1y =
        g00 * points[startAt + 1] + g10 * tangents[startAt + 1] + g01 * points[endAt + 1] + g11 * tangents[endAt + 1];
      d1z =
        g00 * points[startAt + 2] + g10 * tangents[startAt + 2] + g01 * points[endAt + 2] + g11 * tangents[endAt + 2];
      if (iter === 2) break;
      const d2x = k00 * points[startAt] + k10 * tangents[startAt] + k01 * points[endAt] + k11 * tangents[endAt];
      const d2y =
        k00 * points[startAt + 1] + k10 * tangents[startAt + 1] + k01 * points[endAt + 1] + k11 * tangents[endAt + 1];
      const d2z =
        k00 * points[startAt + 2] + k10 * tangents[startAt + 2] + k01 * points[endAt + 2] + k11 * tangents[endAt + 2];
      const ex = nearX - x,
        ey = nearY - y,
        ez = nearZ - z;
      const deriv = ex * d1x + ey * d1y + ez * d1z;
      const deriv2 = d1x * d1x + d1y * d1y + d1z * d1z + ex * d2x + ey * d2y + ez * d2z;
      if (deriv2 > 1e-12) u -= deriv / deriv2;
      if (u < 0) u = 0;
      else if (u > 1) u = 1;
    }
    let nx = x - nearX,
      ny = y - nearY,
      nz = z - nearZ;
    const dist = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9;
    this.nx = nx / dist;
    this.ny = ny / dist;
    this.nz = nz / dist;
    this.gap = dist - radius - this.r;
    const tangentLen = Math.sqrt(d1x * d1x + d1y * d1y + d1z * d1z) || 1;
    this.tx = d1x / tangentLen;
    this.ty = d1y / tangentLen;
    this.tz = d1z / tangentLen;
    this.seg = i;
    return this.gap;
  }
}

/** 회전면(깔때기 등). profile은 [반지름, 높이]의 나열이며, 두께 2r의 판으로 다룬다 */
export class Revolve {
  constructor(def) {
    this.id = def.id;
    this.cx = def.x;
    this.cz = def.z;
    this.r = def.r;
    this.mu = def.mu ?? 0.25;
    this.e = def.e ?? 0.3;
    this.crr = def.crr ?? 0.0015;
    this.spin = def.spin ?? 0.003;
    this.sound = def.sound ?? 'funnel';
    // 2차원 단면 곡선을 z=0의 철사로 재사용한다
    const count = def.profile.length / 2,
      pts = new Array(count * 3);
    let rmax = 0,
      yMin = Infinity,
      yMax = -Infinity;
    for (let i = 0; i < count; i++) {
      pts[i * 3] = def.profile[i * 2];
      pts[i * 3 + 1] = def.profile[i * 2 + 1];
      pts[i * 3 + 2] = 0;
      rmax = Math.max(rmax, def.profile[i * 2]);
      yMin = Math.min(yMin, def.profile[i * 2 + 1]);
      yMax = Math.max(yMax, def.profile[i * 2 + 1]);
    }
    this.w = new Wire({ id: def.id, r: def.r, pts });
    this.rmax = rmax;
    this.y0 = yMin;
    this.y1 = yMax;
    this.nx = 0;
    this.ny = 0;
    this.nz = 0;
    this.gap = Infinity;
  }

  near(x, y, z, margin) {
    const dx = x - this.cx,
      dz = z - this.cz,
      reach = this.rmax + margin;
    return y > this.y0 - margin && y < this.y1 + margin && dx * dx + dz * dz < reach * reach;
  }

  locate(x, y, z) {
    const dx = x - this.cx,
      dz = z - this.cz;
    return this.w.locate(Math.sqrt(dx * dx + dz * dz), y, 0);
  }

  eval(x, y, z, radius, seg) {
    const dx = x - this.cx,
      dz = z - this.cz;
    const rho = Math.sqrt(dx * dx + dz * dz) || 1e-9;
    this.w.eval(rho, y, 0, radius, seg);
    this.nx = (this.w.nx * dx) / rho;
    this.ny = this.w.ny;
    this.nz = (this.w.nx * dz) / rho;
    this.gap = this.w.gap;
    return this.gap;
  }
}
