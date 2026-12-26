// 1밀리초마다의 계산 결과를 적은 수의 키프레임을 가진 3차 에르미트 곡선으로 압축한다.
// 포물선 운동은 구간 하나로 정확히 표현되고, 충돌 순간은 구간 경계가 되므로 모서리가 뭉개지지 않는다.

/**
 * data: Float64Array(n*dim) 등간격(dt=1) 표본. tol: 허용 오차
 * 반환값 { t:[표본 번호], v:[값], a:[구간 시작점 쪽 기울기], b:[구간 끝점 쪽 기울기] }(기울기는 표본 1개당)
 */
export function fitHermite(data, dim, tol) {
  const count = data.length / dim,
    tol2 = tol * tol;
  const knots = [0],
    slopesIn = [],
    slopesOut = [];
  const slopeIn = new Float64Array(dim),
    slopeOut = new Float64Array(dim);
  const tangents = (i, j) => {
    const span = j - i;
    for (let comp = 0; comp < dim; comp++) {
      const head0 = data[i * dim + comp],
        head1 = data[(i + 1) * dim + comp],
        tail0 = data[j * dim + comp],
        tail1 = data[(j - 1) * dim + comp];
      if (span === 1) {
        slopeIn[comp] = slopeOut[comp] = head1 - head0;
        continue;
      }
      const head2 = data[(i + 2) * dim + comp],
        tail2 = data[(j - 2) * dim + comp];
      slopeIn[comp] = (-3 * head0 + 4 * head1 - head2) / 2;
      slopeOut[comp] = (3 * tail0 - 4 * tail1 + tail2) / 2;
    }
  };
  const fits = (i, j) => {
    const span = j - i;
    tangents(i, j);
    if (span === 1) return true;
    const stride = span > 200 ? Math.floor(span / 100) : 1;
    for (let probe = i + 1; probe < j; probe += stride) {
      const u = (probe - i) / span,
        u2 = u * u,
        u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1,
        h10 = (u3 - 2 * u2 + u) * span,
        h01 = 3 * u2 - 2 * u3,
        h11 = (u3 - u2) * span;
      let errSq = 0;
      for (let comp = 0; comp < dim; comp++) {
        const diff =
          h00 * data[i * dim + comp] +
          h10 * slopeIn[comp] +
          h01 * data[j * dim + comp] +
          h11 * slopeOut[comp] -
          data[probe * dim + comp];
        errSq += diff * diff;
      }
      if (errSq > tol2) return false;
    }
    return true;
  };
  let i = 0;
  while (i < count - 1) {
    let good = i + 1,
      step = 1,
      bad = count;
    while (good + step < count && fits(i, good + step)) {
      good += step;
      step *= 2;
    }
    bad = Math.min(count, good + step);
    if (good < count - 1 && bad === count && fits(i, count - 1)) good = count - 1;
    while (bad - good > 1) {
      const mid = (good + bad) >> 1;
      if (fits(i, mid)) good = mid;
      else bad = mid;
    }
    fits(i, good);
    slopesIn.push(...slopeIn);
    slopesOut.push(...slopeOut);
    knots.push(good);
    i = good;
  }
  const values = [];
  for (const knot of knots) for (let comp = 0; comp < dim; comp++) values.push(data[knot * dim + comp]);
  return { t: knots, v: values, a: slopesIn, b: slopesOut };
}

/** 꺾은선 근사(온도나 두루마리 길이처럼 천천히 변하는 값) */
export function fitLinear(data, tol) {
  const count = data.length,
    knots = [0];
  let i = 0;
  const fits = (i, j) => {
    for (let probe = i + 1; probe < j; probe++)
      if (Math.abs(data[i] + ((data[j] - data[i]) * (probe - i)) / (j - i) - data[probe]) > tol) return false;
    return true;
  };
  while (i < count - 1) {
    let good = i + 1,
      step = 1;
    while (good + step < count && fits(i, good + step)) {
      good += step;
      step *= 2;
    }
    let bad = Math.min(count, good + step);
    while (bad - good > 1) {
      const mid = (good + bad) >> 1;
      if (fits(i, mid)) good = mid;
      else bad = mid;
    }
    knots.push(good);
    i = good;
  }
  return { t: knots, v: knots.map((knot) => data[knot]) };
}
