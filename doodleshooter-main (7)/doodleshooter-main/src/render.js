// Ink renderer: scene is drawn into a data buffer (shade, inkId, normal.xy) + depth, then a
// full-screen "pen on lined paper" pass draws outlines, hatching, paper grain and ruled lines.
import * as THREE from 'three';

export const INK = { BLUE: 0, RED: 1, BLACK: 2, ORANGE: 3, GREEN: 4, PINK: 5 };
export const INK_COLORS = [
  new THREE.Vector3(0.10, 0.19, 0.76), // blue ballpoint
  new THREE.Vector3(0.86, 0.12, 0.20), // red pen
  new THREE.Vector3(0.18, 0.20, 0.26), // graphite
  new THREE.Vector3(0.92, 0.55, 0.08), // orange highlighter
  new THREE.Vector3(0.12, 0.60, 0.30), // green
  new THREE.Vector3(0.90, 0.40, 0.66), // pink eraser
];
export const LIGHT_WORLD = new THREE.Vector3(0.38, 0.82, 0.42).normalize();
export const shared = { uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 } };

const inkVert = /* glsl */`
#include <clipping_planes_pars_vertex>
varying vec3 vNormalV;
varying vec4 vColorData;
uniform float uTime;
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #ifdef USE_INSTANCING
    transformed = (instanceMatrix * vec4(transformed, 1.0)).xyz;
    objectNormal = mat3(instanceMatrix) * objectNormal;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vColorData = vec4(instanceColor, 1.0);
  #else
    vColorData = vec4(0.0, 0.0, 0.0, -1.0);
  #endif
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vNormalV = normalize(normalMatrix * objectNormal);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;

const inkFrag = /* glsl */`
precision highp float;
uniform float uInk;
uniform float uFill;
uniform float uShadeScale;
uniform float uShadeBias;
uniform vec3 uLightDir;
uniform float uCut;
varying vec3 vNormalV;
varying vec4 vColorData;
#include <clipping_planes_pars_fragment>
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vNormalV);
  // a body cut open by a clipping plane: what shows through the cut is the inside, drawn solid red
  if (uCut > 0.5 && !gl_FrontFacing) { gl_FragColor = vec4(-1.0, 1.0, -n.x, -n.y); return; }
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, uLightDir) * 0.5 + 0.5;
  float ink = uInk; float fill = uFill;
  if (vColorData.a > 0.0) { ink = vColorData.r; fill = vColorData.g; }
  float shade = clamp(ndl * uShadeScale + uShadeBias, 0.0, 1.0);
  if (fill > 0.5) shade = -1.0;
  gl_FragColor = vec4(shade, ink, n.x, n.y);
}`;

export function makeInkMaterial(opts = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uInk: { value: opts.ink ?? INK.BLUE }, uFill: { value: opts.fill ? 1 : 0 },
      uShadeScale: { value: opts.shadeScale ?? 1.0 }, uShadeBias: { value: opts.shadeBias ?? 0.0 },
      uLightDir: shared.uLightDir, uTime: shared.uTime, uCut: { value: opts.cut ? 1 : 0 },
    },
    vertexShader: inkVert, fragmentShader: inkFrag, side: opts.side ?? THREE.FrontSide,
  });
  m.inkId = opts.ink ?? INK.BLUE; m.inkOpts = opts;
  if (opts.clip) { m.clipping = true; m.clippingPlanes = [opts.clip]; }
  return m;
}
// the same ink, cut by a plane (world space) with the inside showing red: for sliced bodies
export function makeCutMaterial(base, plane) {
  const o = base.inkOpts || {}; const m = makeInkMaterial({ ...o, ink: base.uniforms.uInk.value, fill: !!o.fill, side: THREE.DoubleSide, cut: true, clip: plane });
  return m;
}
export function setInk(mat, ink) { mat.uniforms.uInk.value = ink; mat.inkId = ink; }
export function setFill(mat, fill) { mat.uniforms.uFill.value = fill ? 1 : 0; }

const postVert = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const postFrag = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tStatic; // baked once per resize: wobble.xy, paper grain, edge-weight noise
uniform vec2 uRes;
uniform float uAspect;
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uHurt;
uniform float uFlash;
uniform float uSlow;
uniform float uLineSpacing;
uniform float uLowHp;
uniform float uImpact;  // parry impact frame: the page flips to dark paper and light ink for a beat
uniform float uBurst;   // manga speed lines rushing in from the edges
uniform float uPaperStyle; // 0 ruled, 1 graph, 2 dot grid, 3 blank, 4 legal pad
uniform float uMargin;
uniform float uGrain;
uniform vec3 uPaper;
uniform vec3 uInks[6];
uniform mat4 uInvProj;
uniform mat4 uInvView;

float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float linDepth(float z) { float zn = z * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); }
vec3 inkColor(float id) {
  int i = int(id + 0.5);
  if (i <= 0) return uInks[0]; if (i == 1) return uInks[1]; if (i == 2) return uInks[2];
  if (i == 3) return uInks[3]; if (i == 4) return uInks[4]; return uInks[5];
}
float stripes(vec2 p, vec2 dir, float spacing, float width) {
  float t = dot(p, vec2(-dir.y, dir.x));
  float f = abs(fract(t / spacing) - 0.5) * spacing;
  float soft = width * 0.6;
  return 1.0 - smoothstep(width * 0.5 - soft, width * 0.5 + soft, f);
}
void main() {
  vec2 px = 1.0 / uRes;
  float sc = uRes.y / 900.0;
  vec4 st = texture2D(tStatic, vUv);
  vec2 wob = st.rg - 0.5;
  vec2 suv = vUv + wob * 2.0 * sc * px;
  vec4 s = texture2D(tScene, suv);
  float z = texture2D(tDepth, suv).x;
  float d = linDepth(z);
  float o = 1.15 * sc;
  vec2 ox = vec2(o, 0.0) * px, oy = vec2(0.0, o) * px;
  float zl = texture2D(tDepth, suv - ox).x, zr = texture2D(tDepth, suv + ox).x;
  float zu = texture2D(tDepth, suv + oy).x, zd = texture2D(tDepth, suv - oy).x;
  vec4 sl = texture2D(tScene, suv - ox), sr = texture2D(tScene, suv + ox);
  vec4 su = texture2D(tScene, suv + oy), sd = texture2D(tScene, suv - oy);
  // Edge test in inverse depth (1/d). For ANY plane - including ones seen at a
  // grazing angle, like the floor - 1/d is affine across the screen, so its second
  // difference is zero there and only real silhouettes register. Comparing it against
  // 1/d itself makes the test scale invariant, so distant outlines stay as crisp as near ones.
  float iw = 1.0 / d;
  float lap = abs(1.0 / linDepth(zl) + 1.0 / linDepth(zr) - 2.0 * iw)
            + abs(1.0 / linDepth(zu) + 1.0 / linDepth(zd) - 2.0 * iw);
  float edge = smoothstep(0.07, 0.30, lap / (iw + 1e-7));
  float nEdge = length(sl.ba - sr.ba) + length(su.ba - sd.ba);
  edge = max(edge, smoothstep(0.42, 0.85, nEdge));
  // ink colour of the front-most sample around the edge
  float zmin = z; float inkId = s.g;
  if (zl < zmin) { zmin = zl; inkId = sl.g; }
  if (zr < zmin) { zmin = zr; inkId = sr.g; }
  if (zu < zmin) { zmin = zu; inkId = su.g; }
  if (zd < zmin) { zmin = zd; inkId = sd.g; }
  float dFront = linDepth(zmin);
  bool sky = z >= 0.99999;

  // Hatching is anchored to the surface itself, not to the screen. The fragment's world position
  // is rebuilt from depth and the strokes are laid out in world units on whichever pair of axes
  // faces away from the surface normal, so the pattern stays put on a wall as you move past it.
  // Line spacing steps in powers of two with distance, which keeps the on-screen density roughly
  // constant instead of collapsing into moire on far geometry.
  float shade = s.r;
  float hatch = 0.0;
  if (!sky) {
    if (shade < 0.0) hatch = 1.0;
    else {
      vec2 hp; float sp, w;
      if (d < 2.0) {
        // the held weapon rides with the camera, so for it the screen is the stable frame
        hp = gl_FragCoord.xy + wob * 5.0 * sc;
        sp = 8.5 * sc; w = 1.5 * sc;
      } else {
        vec4 clip = vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
        vec4 vpos = uInvProj * clip; vpos /= vpos.w;
        vec3 wpos = (uInvView * vec4(vpos.xyz, 1.0)).xyz;
        vec2 nxy = s.ba;
        vec3 nView = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
        vec3 wn = normalize(mat3(uInvView) * nView);
        vec3 an = abs(wn);
        // project onto the plane the surface most faces, so strokes lie flat along it
        hp = an.y > max(an.x, an.z) ? wpos.xz : (an.x > an.z ? wpos.zy : wpos.xy);
        // pick the world spacing whose projected width is about nine pixels, quantised to powers
        // of two so the pattern only changes density in steps and never crawls as you walk
        float lod = exp2(floor(log2(max(1e-4, (0.0165 * d) / 0.16))));
        sp = 0.16 * lod; w = sp * 0.17;
        hp += (vnoise(hp * (2.5 / sp)) - 0.5) * sp * 0.4; // hand-drawn waver, fixed to the surface
      }
      const vec2 d1 = vec2(0.7071, 0.7071);
      const vec2 d2 = vec2(-0.7071, 0.7071);
      const vec2 d3 = vec2(0.2588, 0.9659);
      float h1 = stripes(hp, d1, sp, w);
      float h2 = stripes(hp, d2, sp * 1.15, w);
      float h3 = stripes(hp, d3, sp * 0.7, w);
      hatch = h1 * smoothstep(0.64, 0.5, shade);
      hatch = max(hatch, h2 * smoothstep(0.42, 0.32, shade));
      hatch = max(hatch, h3 * smoothstep(0.24, 0.14, shade));
      hatch = max(hatch, smoothstep(0.12, 0.0, shade) * 0.9);
    }
  }
  float fade = mix(1.0, 0.28, smoothstep(14.0, 110.0, d));
  float fadeE = mix(1.0, 0.45, smoothstep(30.0, 220.0, dFront));

  // paper with grain, ruled lines and a red margin
  vec2 pp = gl_FragCoord.xy;
  float grain = st.b;
  vec3 paper = uPaper * mix(1.0, 0.95 + 0.06 * grain, uGrain);
  float ls = uLineSpacing, rule = 0.0;
  if (uPaperStyle < 0.5 || uPaperStyle > 3.5) {
    float ly = mod(pp.y + ls * 0.5, ls);
    rule = 1.0 - smoothstep(0.5 * sc, 1.7 * sc, abs(ly - ls * 0.5));
  } else if (uPaperStyle < 1.5) {
    float g = ls * 0.5; vec2 m = abs(mod(pp + g * 0.5, g) - g * 0.5);
    rule = (1.0 - smoothstep(0.3 * sc, 1.2 * sc, min(m.x, m.y))) * 0.7;
  } else if (uPaperStyle < 2.5) {
    float g = ls * 0.5; vec2 m = mod(pp + g * 0.5, g) - g * 0.5;
    rule = 1.0 - smoothstep(1.1 * sc, 2.3 * sc, length(m));
  }
  paper = mix(paper, vec3(0.58, 0.70, 0.92), rule * 0.5);
  float margin = (1.0 - smoothstep(0.9 * sc, 2.3 * sc, abs(pp.x - uRes.x * 0.07))) * uMargin;
  paper = mix(paper, vec3(0.92, 0.48, 0.55), margin * 0.55);

  vec3 col = paper;
  col = mix(col, inkColor(s.g), hatch * 0.72 * fade);
  float ew = 0.75 + 0.35 * st.a;
  col = mix(col, inkColor(inkId) * 0.92, clamp(edge * ew, 0.0, 1.0) * fadeE);

  // hurt: red scribble vignette; low hp: pulsing
  // (uniform-driven branches: every pixel takes the same path, so they cost nothing when off)
  float hurt = clamp(uHurt + uLowHp * (0.35 + 0.25 * sin(uTime * 6.0)), 0.0, 1.0);
  if (hurt > 0.002) {
    vec2 vc = (vUv - 0.5) * vec2(uAspect, 1.0);
    float vig = smoothstep(0.32, 0.9, length(vc));
    float scr = 0.55 + 0.45 * stripes(pp + wob * 8.0, normalize(vec2(1.0, 0.8)), 7.0 * sc, 2.2 * sc);
    col = mix(col, uInks[1] * 0.9, hurt * vig * scr);
  }
  if (uBurst > 0.002) {
    vec2 c = (vUv - 0.5) * vec2(uAspect, 1.0); float rr = length(c);
    float a = (atan(c.y, c.x) / 6.2831853 + 0.5) * 96.0; float cell = floor(a), f = fract(a);
    float wdt = (0.08 + 0.3 * hash21(vec2(cell, 7.0))) * (0.6 + 0.4 * uBurst);
    float line = 1.0 - smoothstep(wdt * 0.5, wdt * 0.5 + 0.08, abs(f - 0.5));
    float inner = mix(0.62, 0.2, uBurst) + 0.22 * hash21(vec2(cell, 1.3));
    float mask = smoothstep(inner, inner + 0.12, rr) * step(0.35, hash21(vec2(cell, 3.1)));
    col = mix(col, uInks[2] * 0.85, line * mask * min(1.0, uBurst * 1.4));
  }
  if (uImpact > 0.002) {
    float l = dot(col, vec3(0.3, 0.5, 0.2));
    vec3 inv = mix(vec3(0.97, 0.95, 0.88), vec3(0.07, 0.08, 0.16), smoothstep(0.25, 0.9, l));
    inv = mix(inv, uInks[1], hatch * 0.35 * step(l, 0.6));
    col = mix(col, inv, uImpact);
  }
  col = mix(col, uPaper, uFlash);
  if (uSlow > 0.0) { float lum = dot(col, vec3(0.3, 0.5, 0.2)); col = mix(col, vec3(lum) * vec3(0.8, 0.86, 1.0), uSlow * 0.55); }
  gl_FragColor = vec4(col, 1.0);
}`;

// everything in the post pass that only depends on the pixel, not on the scene: drawn once per
// resize into a small texture instead of five value-noise lookups per pixel per frame
const bakeFrag = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uAspect;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  vec2 nuv = vUv * vec2(uAspect, 1.0);
  vec2 pp = gl_FragCoord.xy;
  gl_FragColor = vec4(vnoise(nuv * 6.0 + 11.3), vnoise(nuv * 6.0 + 37.0), vnoise(pp * 0.8) * 0.6 + vnoise(pp * 0.17) * 0.4, vnoise(pp * 0.35));
}`;

export class InkRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false; this.renderer.localClippingEnabled = true;
    this.maxDpr = 1.5; this.scale = 1; this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.staticRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    this.bake = new THREE.ShaderMaterial({ uniforms: { uAspect: { value: 1 } }, vertexShader: postVert, fragmentShader: bakeFrag, depthTest: false, depthWrite: false });
    this.bakeScene = new THREE.Scene(); this.bakeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bake));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.08, 420);
    const depthTexture = new THREE.DepthTexture(2, 2); depthTexture.format = THREE.DepthFormat; depthTexture.type = THREE.FloatType;
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture, depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
    this.post = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.rt.texture }, tDepth: { value: depthTexture }, tStatic: { value: this.staticRT.texture }, uRes: { value: new THREE.Vector2(2, 2) }, uAspect: { value: 1 },
        uTime: { value: 0 }, uNear: { value: this.camera.near }, uFar: { value: this.camera.far }, uHurt: { value: 0 }, uFlash: { value: 0 }, uSlow: { value: 0 },
        uLowHp: { value: 0 }, uImpact: { value: 0 }, uBurst: { value: 0 }, uPaperStyle: { value: 0 }, uMargin: { value: 1 }, uGrain: { value: 1 }, uLineSpacing: { value: 60 }, uPaper: { value: new THREE.Vector3(0.965, 0.955, 0.905) }, uInks: { value: INK_COLORS },
        uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() },
      },
      vertexShader: postVert, fragmentShader: postFrag, depthTest: false, depthWrite: false,
    });
    this.postScene = new THREE.Scene(); this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
    this._clear = new THREE.Color(1, 0, 0);
    this._ld = new THREE.Vector3();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.info = this.renderer.info;
  }
  // the most device pixels per CSS pixel we draw (the quality preset), and a 0.5-1 scale on top (auto resolution)
  setMaxPixelRatio(d) { this.maxDpr = d; this.resize(); }
  setScale(s) { this.scale = s; this.resize(); }
  // pen colour (the blue ink everything is drawn in) and the paper it is drawn on
  setPen(r, g, b) { INK_COLORS[0].set(r, g, b); }
  setPaper(style, margin, grain) {
    const u = this.post.uniforms; u.uPaperStyle.value = ({ ruled: 0, graph: 1, dots: 2, blank: 3, legal: 4 })[style] ?? 0; u.uMargin.value = margin ? 1 : 0; u.uGrain.value = grain;
    if (style === 'legal') u.uPaper.value.set(0.99, 0.95, 0.70); else u.uPaper.value.set(0.965, 0.955, 0.905);
  }
  resize() {
    const w = Math.max(2, window.innerWidth), h = Math.max(2, window.innerHeight);
    this.pixelRatio = Math.max(0.25, Math.min(window.devicePixelRatio || 1, this.maxDpr) * this.scale);
    this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(w, h, false);
    const rw = Math.max(2, Math.floor(w * this.pixelRatio)), rh = Math.max(2, Math.floor(h * this.pixelRatio));
    if (rw === this._rw && rh === this._rh && w / h === this.camera.aspect) return;
    this._rw = rw; this._rh = rh;
    this.rt.setSize(rw, rh); this.staticRT.setSize(rw, rh);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const u = this.post.uniforms; u.uRes.value.set(rw, rh); u.uAspect.value = w / h; u.uLineSpacing.value = rh / 13.5;
    this.bake.uniforms.uAspect.value = w / h;
    this.renderer.setRenderTarget(this.staticRT); this.renderer.render(this.bakeScene, this.postCam); this.renderer.setRenderTarget(null);
  }
  render(time, fx = {}) {
    shared.uTime.value = time;
    this.camera.updateMatrixWorld(); this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    shared.uLightDir.value.copy(LIGHT_WORLD).transformDirection(this.camera.matrixWorldInverse);
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.setClearColor(this._clear, 0); r.clear(true, true, false);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    const u = this.post.uniforms; u.uTime.value = time; u.uNear.value = this.camera.near; u.uFar.value = this.camera.far;
    u.uInvProj.value.copy(this.camera.projectionMatrixInverse); u.uInvView.value.copy(this.camera.matrixWorld);
    u.uHurt.value = fx.hurt || 0; u.uFlash.value = fx.flash || 0; u.uSlow.value = fx.slow || 0; u.uLowHp.value = fx.lowHp || 0; u.uImpact.value = fx.impact || 0; u.uBurst.value = fx.burst || 0;
    r.render(this.postScene, this.postCam);
  }
}
