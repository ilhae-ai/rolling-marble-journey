// 촬영 후 처리: 초점 흐림 → 블룸 → 톤 매핑(AgX)
import * as THREE from 'three';
import { HEAD } from './glsl.js';

const TRI = (() => {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return geom;
})();
const VS =
  HEAD +
  `in vec3 position; out vec2 uv; void main() { uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const FS =
  HEAD +
  `in vec2 uv; layout(location = 0) out vec4 o; uniform vec2 px; float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }\n`;

/** 절반 크기로 줄이면서, 흐림 반지름(착란원)을 w 에 넣는다 */
const HALF =
  FS +
  `uniform sampler2D t; uniform vec4 L; // L: 렌즈 계수, 1/초점 거리, 상한
float coc(float w) { return clamp(L.x * (L.y - w), -L.z, L.z); }
void main() {
  vec4 s = vec4(0.); float k = 0., c = 0., far = 0.;
  for (int i = 0; i < 4; i++) { vec4 q = texture(t, uv + px * (vec2(i & 1, i >> 1) - .5)); float w = 1. / (1. + luma(q.rgb)), r = coc(q.a); s.rgb += q.rgb * w; k += w; c = abs(r) > abs(c) ? r : c; }
  o = vec4(s.rgb / k, c);
}`;
/** 앞쪽 흐림이 어디까지 퍼지는지(16 픽셀마다의 최댓값) */
const TILE =
  FS +
  `uniform sampler2D t; void main() { float m = 0.; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) m = max(m, -texture(t, uv + px * (vec2(x, y) * 2. - 3.)).a); o = vec4(m); }`;
const WIDE =
  FS +
  `uniform sampler2D t; uniform float R; void main() { float m = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 d = vec2(x, y); float v = texture(t, uv + d * px).r; m = max(m, v * step(max(length(d) - 1.5, 0.) * 8., v)); } o = vec4(m); }`;
/** 둥근 조리개 모양으로 모은다. 뒤쪽의 흐림은 앞쪽의 선명한 물체로 번지지 않는다 */
const GATHER =
  FS +
  `uniform sampler2D t, n; uniform float jit;
void main() {
  vec4 c = texture(t, uv); float near = texture(n, uv).r, own = abs(c.a), R = max(own, near);
  if (R < .35) { o = vec4(c.rgb, 0.); return; }
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + jit * 3.7, vec2(.06711056, .00583715)))), cover = 0.; vec3 s = c.rgb; float tot = 1.;
  int N = int(clamp(R * R * 1.4, 12., float(TAPS)));
  for (int i = 0; i < N; i++) {
    float r = R * sqrt((float(i) + .5) / float(N)); a += 2.39996323; vec4 q = textureLod(t, uv + vec2(cos(a), sin(a)) * r * px, 0.);
    float z = abs(q.a); if (q.a > c.a) z = min(z, own * 1.6); // 뒤에 있는 것은 자신의 흐림보다 크게 퍼지지 않는다
    float m = smoothstep(r - .7, r + .7, z); if (q.a < -.4) cover += m; s += mix(s / tot, q.rgb, m); tot += 1.;
  }
  o = vec4(s / tot, clamp(max(smoothstep(.35, 1.1, own), cover / float(N) * 2.2), 0., 1.));
}`;
/** 모은 점 사이의 틈을 흐림 크기에 맞춰 고르게 메운다 */
const FILL =
  FS +
  `uniform sampler2D t, n; void main() {
  vec4 c = texture(t, uv); float R = max(abs(texture(n, uv).a), c.a * 1.5) * .42; vec3 s = c.rgb; float k = 1., a = c.a;
  if (R > .4) for (int i = 0; i < 8; i++) { float q = 6.2831853 * (float(i) + .5) / 8., r = R * (i % 2 == 0 ? 1. : .55); vec2 u = uv + vec2(cos(q), sin(q)) * r * px; vec4 v = texture(t, u); float w = step(.3, v.a) * smoothstep(0., .5, min(v.a, c.a) + .5 - abs(v.a - c.a)); s += v.rgb * w; a += v.a * w; k += w; }
  o = vec4(s / k, a / k);
}`;
const DOWN =
  FS +
  `uniform sampler2D t; void main() { vec3 s = texture(t, uv).rgb * 4.; for (int i = 0; i < 4; i++) s += texture(t, uv + px * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb; o = vec4(s / 8., 1.); }`;
const UP =
  FS +
  `uniform sampler2D t, b; uniform float k; void main() { vec3 s = vec3(0.); const float h = .5;
  s += texture(t, uv + vec2(-2. * h, 0.) * px).rgb + texture(t, uv + vec2(2. * h, 0.) * px).rgb + texture(t, uv + vec2(0., 2. * h) * px).rgb + texture(t, uv + vec2(0., -2. * h) * px).rgb;
  s += 2. * (texture(t, uv + vec2(-h, h) * px).rgb + texture(t, uv + vec2(h, h) * px).rgb + texture(t, uv + vec2(h, -h) * px).rgb + texture(t, uv + vec2(-h, -h) * px).rgb);
  o = vec4(mix(texture(b, uv).rgb, s / 12., k), 1.); }`;
const FINAL =
  FS +
  `uniform sampler2D t, d, b; uniform vec4 E, R; uniform vec2 size; uniform float seed, sharp; // E: 노출, 블룸, 비네팅, 입자  R: 전체 안에서의 위치와 크기
const mat3 IN = mat3(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859);
const mat3 OUT = mat3(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405);
const mat3 TO2020 = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956), TO709 = mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187);
vec3 agx(vec3 c) {
  c = IN * (TO2020 * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  c = pow(max(c, 0.), vec3(1.16)); float l = luma(c); c = l + (c - l) * 1.2; // 대비를 살짝 조이고 색을 되살린다
  return clamp(TO709 * pow(max(OUT * c, 0.), vec3(2.2)), 0., 1.);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = texture(t, uv).rgb; vec2 U = R.xy + uv * R.zw;
  if (sharp > 0.) { // 작게 그려 확대했을 때만, 주변 4 점의 밝기 범위 안에서 윤곽을 선명하게 한다
    vec3 a = texture(t, uv + vec2(px.x, 0.)).rgb, e = texture(t, uv - vec2(px.x, 0.)).rgb, f = texture(t, uv + vec2(0., px.y)).rgb, g = texture(t, uv - vec2(0., px.y)).rgb;
    c = clamp(c + (c * 4. - a - e - f - g) * sharp, min(c, min(min(a, e), min(f, g))), max(c, max(max(a, e), max(f, g))));
  }
  #ifdef DOF
  vec4 q = texture(d, uv); c = mix(c, q.rgb, q.a);
  #endif
  c = mix(c, texture(b, U).rgb, E.y);
  vec2 p = (U - .5) * size / min(size.x, size.y); float v = 1. / (1. + dot(p, p) * E.z); c *= v * v * E.x;
  c = agx(c); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  vec2 g = floor(U * size / max(1., E.w > 0. ? size.y / 1500. : 1.)); float n = hash(g + seed * 61.7) + hash(g + 19.3 + seed * 37.1) - 1., y = luma(c);
  c += n * (E.w * (1. - y) * (.35 + y) + .6 / 255.);
  o = vec4(c, 1.);
}`;
/** 누적 촬영: 지금까지의 평균에 새 한 장을 섞는다. 튀는 밝은 점은 60 에서 자른다 */
const ACC =
  FS +
  `uniform sampler2D t, p; uniform float k, seed; float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() { ivec2 i = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(p, i, 0), c = min(texelFetch(t, i, 0), vec4(60.)); if (k > .999) { o = c; return; } vec4 m = mix(a, c, k); o = m * (1. + (h(gl_FragCoord.xy + seed * 7.31) - .5) * .0009); }`;

export class Post {
  constructor(engine) {
    this.e = engine;
    this.gl = engine.gl;
    this.scene = new THREE.Scene();
    this.mesh = new THREE.Mesh(TRI);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.scene.matrixWorldAutoUpdate = false;
    const uniform = (value) => ({ value: value }),
      makeMat = (frag, uniforms, defines = {}, extra = {}) =>
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: VS,
          fragmentShader: frag,
          uniforms: { px: uniform(new THREE.Vector2()), ...uniforms },
          defines,
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
          ...extra,
        });
    this.half = makeMat(HALF, { t: uniform(null), L: uniform(new THREE.Vector4()) });
    this.tile = makeMat(TILE, { t: uniform(null) });
    this.wide = makeMat(WIDE, { t: uniform(null), R: uniform(0) });
    this.gather = makeMat(
      GATHER,
      { t: uniform(null), n: uniform(null), jit: uniform(0) },
      { TAPS: engine.q.taps ?? 48 },
    );
    this.fill = makeMat(FILL, { t: uniform(null), n: uniform(null) });
    this.down = makeMat(DOWN, { t: uniform(null) });
    this.up = makeMat(UP, { t: uniform(null), b: uniform(null), k: uniform(0.6) });
    const finalUniforms = {
      t: uniform(null),
      d: uniform(null),
      b: uniform(null),
      E: uniform(new THREE.Vector4()),
      size: uniform(new THREE.Vector2()),
      seed: uniform(0),
      sharp: uniform(0),
      R: uniform(new THREE.Vector4(0, 0, 1, 1)),
    };
    this.final = makeMat(FINAL, finalUniforms, { DOF: 1 });
    this.finalSharp = makeMat(FINAL, finalUniforms);
    this.copy = makeMat(FS + 'uniform sampler2D t; void main() { o = texture(t, uv); }', { t: uniform(null) });
    this.acc = makeMat(ACC, { t: uniform(null), p: uniform(null), k: uniform(1), seed: uniform(0) });
    this.rt = {};
    this.size = [0, 0];
  }
  #rt(key, width, height, opts = {}) {
    const target = this.rt[key];
    if (target && target.width === width && target.height === height) return target;
    if (target) {
      target.setSize(width, height);
      return target;
    }
    return (this.rt[key] = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      ...opts,
    }));
  }
  target(width, height) {
    return this.#rt('hdr', width, height, { depthBuffer: true, samples: this.e.q.msaa });
  }
  #pass(mat, src, dst, values = {}) {
    const uniforms = mat.uniforms;
    if (src) {
      uniforms.t.value = src.texture;
      uniforms.px.value.set(1 / src.width, 1 / src.height);
    }
    for (const key in values) uniforms[key].value = values[key];
    this.mesh.material = mat;
    this.gl.setRenderTarget(dst);
    this.gl.render(this.scene, this.e.dummy);
  }
  /** 화면의 점 (u, v) 에 찍힌 물체까지의 깊이(cm). 어느 기기에서나 읽을 수 있도록 8 비트 × 3 에 담아 꺼낸다 */
  depthAt(u, v) {
    if (!this.rt.hdr) return Infinity;
    const pickTarget = this.#rt('pick', 1, 1, {
        type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
      }),
      bytes = new Uint8Array(4);
    this.pick ??= new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VS,
      fragmentShader:
        FS +
        'uniform sampler2D t; uniform vec2 q; void main() { float a = clamp(textureLod(t, q, 0.).a * 1.9, 0., .9999); vec3 e = fract(a * vec3(1., 256., 65536.)); o = vec4(e - e.yzz * vec3(1. / 256., 1. / 256., 0.), 1.); }',
      uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, q: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.pick.uniforms.q.value.set(u, v);
    this.#pass(this.pick, this.rt.hdr, pickTarget);
    this.gl.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, bytes);
    const invDepth = (bytes[0] + bytes[1] / 256 + bytes[2] / 65536) / 255 / 1.9;
    return invDepth > 0 ? 1 / invDepth : Infinity;
  }

  /**
   * opt.accum: { i } 누적 촬영의 i 번째 장. 흐림은 렌즈 위의 위치를 옮긴 다중 노출로 만들므로 후처리에서는 만들지 않는다
   * opt.hold:  아직 톤 매핑하지 않는다  opt.tile: 큰 한 장의 일부(블룸은 keepBloom 으로 저장해 둔 전체의 것을 쓴다)
   */
  finish(cam, width, height, opt = {}) {
    const halfW = Math.max(1, width >> 1),
      halfH = Math.max(1, height >> 1);
    let src = this.rt.hdr;
    if (opt.accum) {
      const frame = opt.accum.i,
        accOut = this.#rt(frame % 2 ? 'accB' : 'accA', width, height),
        accPrev = this.#rt(frame % 2 ? 'accA' : 'accB', width, height);
      this.acc.uniforms.p.value = accPrev.texture;
      this.#pass(this.acc, src, accOut, { k: 1 / (frame + 1), seed: frame });
      src = accOut;
      if (opt.hold) return;
    }
    const lens = !opt.accum && cam.aperture > 0 && this.e.q.dof,
      half = this.#rt('half', halfW, halfH),
      tile = opt.tile,
      use = tile && this.rt.keep;
    // 착란원 지름 = 구경 × 상거리 × |1/초점 거리 − 1/거리|(얇은 렌즈 공식). 절반 크기 이미지의 반지름으로 바꾸므로 1/4
    this.half.uniforms.L.value.set(
      lens ? (cam.aperture * this.e.pxPerRad) / 4 : 0,
      1 / cam.focus,
      Math.max(3, height * 0.0085),
      0,
    );
    this.#pass(this.half, src, half);
    if (lens) {
      const tileW = Math.max(1, halfW >> 3),
        tileH = Math.max(1, halfH >> 3),
        tileRt = this.#rt('ta', tileW, tileH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
        wideRt = this.#rt('tb', tileW, tileH);
      this.#pass(this.tile, half, tileRt);
      this.#pass(this.wide, tileRt, wideRt);
      const dofRt = this.#rt('dof', halfW, halfH);
      this.gather.uniforms.n.value = wideRt.texture;
      this.gather.uniforms.jit.value = opt.noise ?? 0;
      this.#pass(this.gather, half, dofRt);
      this.fill.uniforms.n.value = half.texture;
      this.#pass(this.fill, dofRt, this.#rt('dof2', halfW, halfH));
    }
    // 블룸
    const levels = 6;
    let bloomSrc = half;
    if (use) bloomSrc = this.rt.keep;
    else {
      for (let i = 1; i <= levels; i++) {
        const dst = this.#rt(`d${i}`, Math.max(1, halfW >> i), Math.max(1, halfH >> i));
        this.#pass(this.down, bloomSrc, dst);
        bloomSrc = dst;
      }
      for (let i = levels - 1; i >= 1; i--) {
        const dst = this.#rt(`u${i}`, Math.max(1, halfW >> i), Math.max(1, halfH >> i));
        this.up.uniforms.b.value = this.rt[`d${i}`].texture;
        this.#pass(this.up, bloomSrc, dst, { k: 0.62 });
        bloomSrc = dst;
      }
    }
    if (opt.keepBloom) {
      const dst = this.#rt('keep', bloomSrc.width, bloomSrc.height);
      this.#pass(this.copy, bloomSrc, dst);
      return;
    }
    const finalMat = lens ? this.final : this.finalSharp;
    finalMat.uniforms.d.value = lens ? this.rt.dof2.texture : null;
    finalMat.uniforms.b.value = bloomSrc.texture;
    finalMat.uniforms.E.value.set(2 ** (cam.ev ?? 0), cam.bloom ?? 0.045, cam.vignette ?? 0.16, opt.grain ?? 0.022);
    const full = tile ? [tile.W, tile.H] : (opt.size ?? [width, height]);
    finalMat.uniforms.size.value.set(...full);
    tile
      ? finalMat.uniforms.R.value.set(tile.x / tile.W, tile.y / tile.H, width / tile.W, height / tile.H)
      : finalMat.uniforms.R.value.set(0, 0, 1, 1);
    finalMat.uniforms.sharp.value = opt.sharp ?? 0;
    finalMat.uniforms.seed.value = (opt.noise ?? 0) % 64;
    this.#pass(finalMat, src, opt.out ?? null);
  }
}
