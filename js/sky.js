// The sky: one WebGL canvas that persists through the whole app.
// Draw order each frame:
//   1. background pass (void, nebula, dawn, the center light, radiating rings,
//      streak rings of light, film grain)
//   2. text planes (the mantra, the user's handwritten sentence) with a
//      writing reveal and an ember-edged dissolve
//   3. particles from every layer, additive
// If WebGL is unavailable a simpler Canvas 2D renderer draws the same state.
import { approach, clamp } from './util.js';

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const BG_VS = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const BG_FS = HEAD + `
uniform vec2 uRes;
uniform float uScale;
uniform float uTime;
uniform vec4 uCenter;
uniform vec2 uRings;
uniform vec4 uStreak;
uniform float uVeil;
uniform float uDawn;
uniform vec2 uPar;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  vec2 uv = px / uRes;
  float m = min(uRes.x, uRes.y);

  vec3 top = vec3(0.043, 0.051, 0.165);
  vec3 bot = vec3(0.018, 0.022, 0.085);
  vec3 col = mix(top, bot, smoothstep(0.0, 1.0, uv.y));

  vec2 q = (px + uPar) / m;
  float n1 = fbm(q * 1.3 + vec2(uTime * 0.0045, -uTime * 0.003));
  float n2 = fbm(q * 2.6 + vec2(-uTime * 0.003, uTime * 0.002) + 5.0);
  col += vec3(0.165, 0.122, 0.322) * smoothstep(0.42, 0.85, n1) * 0.42;
  col += vec3(0.07, 0.12, 0.32) * smoothstep(0.5, 0.9, n2) * 0.30;
  col += vec3(0.32, 0.14, 0.11) * uDawn * pow(smoothstep(0.45, 1.0, uv.y), 2.0) * 0.40;
  vec2 vv = uv - 0.5;
  col *= 1.0 - dot(vv, vv) * 0.85;

  vec2 c = uCenter.xy;
  vec2 dv = px - c;
  float dd = length(dv);
  float d = dd / m;
  float s = max(uCenter.w, 0.05);
  float I = uCenter.z;
  vec3 gold = vec3(0.949, 0.769, 0.420);
  vec3 core = vec3(1.0, 0.945, 0.812);
  float cf = exp(-pow(d / (0.011 * s), 2.0));
  float halo = exp(-d / (0.04 * s)) * 0.5;
  float wide = exp(-d / (0.2 * s)) * 0.14;
  col += (gold * (halo + wide) + core * cf * 1.3) * I;

  if (uRings.x > 0.001) {
    float rr = 0.0;
    for (int k = 0; k < 5; k++) {
      float rk = fract(uRings.y + float(k) * 0.2);
      float r = rk * 0.8;
      float w = 0.003 + rk * 0.007;
      rr += exp(-pow((d - r) / w, 2.0)) * pow(1.0 - rk, 1.6) * smoothstep(0.0, 0.05, rk);
    }
    col += gold * rr * uRings.x * 0.5;
  }

  if (uStreak.y > 0.001) {
    float a01 = fract(atan(dv.x, -dv.y) / 6.2831853 + 1.0);
    float st = 0.0;
    for (int j = 0; j < 5; j++) {
      float fj = clamp(uStreak.x - float(j), 0.0, 1.0);
      float R = uStreak.z + float(j) * uStreak.w;
      float band = exp(-pow((dd - R) / 1.1, 2.0)) + exp(-pow((dd - R) / 4.5, 2.0)) * 0.3;
      float on = fj > 0.999 ? 1.0 : (1.0 - smoothstep(fj - 0.004, fj + 0.004, a01)) * step(0.0005, fj);
      float ghost = (j == 0 || uStreak.x > float(j)) ? 0.08 : 0.0;
      st += band * max(on, ghost);
      if (fj > 0.0005 && fj < 0.999) {
        float ta = fj * 6.2831853;
        vec2 tp = c + R * vec2(sin(ta), -cos(ta));
        st += exp(-pow(length(px - tp) / 2.6, 2.0)) * 1.1;
      }
    }
    col += gold * st * uStreak.y;
  }

  col += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 91.0) - 0.5) * 0.016;
  col *= 1.0 - uVeil;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const PT_VS = `
attribute vec2 aPos; attribute float aSize; attribute vec4 aCol;
uniform vec2 uRes; uniform float uScale;
varying vec4 vCol;
void main(){
  vec2 c = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  gl_PointSize = max(aSize * uScale, 1.0);
  vCol = aCol;
}`;

const PT_FS = `
precision mediump float;
varying vec4 vCol;
uniform float uVeil;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 5.0) * 0.75 + exp(-r2 * 22.0);
  gl_FragColor = vec4(vCol.rgb * a * vCol.a * (1.0 - uVeil), 1.0);
}`;

const PL_VS = `
attribute vec2 aPos;
uniform vec2 uRes; uniform vec4 uRect;
varying vec2 vUv;
void main(){
  vUv = aPos;
  vec2 p = uRect.xy + aPos * uRect.zw;
  vec2 c = p / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const PL_FS = HEAD + `
uniform sampler2D uTex;
uniform float uAlpha;
uniform float uReveal;
uniform float uDissolve;
uniform float uSettle;
uniform float uVeil;
uniform float uLines;
uniform float uPadUv;
uniform float uLineHUv;
uniform vec4 uLD[6];
uniform vec3 uInk;
uniform vec3 uGlowC;
varying vec2 vUv;
void main(){
  vec4 t = texture2D(uTex, vUv);
  float sharp = t.r; float glow = t.g; float nz = t.b;
  float mask = 1.0; float nib = 0.0;
  if (uReveal < 0.9999) {
    float li = clamp(floor((vUv.y - uPadUv) / uLineHUv), 0.0, uLines - 1.0);
    vec4 ld = uLD[0];
    for (int i = 1; i < 6; i++) { if (float(i) == li) ld = uLD[i]; }
    float lp = clamp((uReveal - ld.z) / max(ld.w, 0.0001), 0.0, 1.0);
    float edge = mix(ld.x, ld.y, lp);
    mask = (1.0 - smoothstep(edge - 0.03, edge + 0.004, vUv.x)) * step(0.0001, lp);
    nib = exp(-pow((vUv.x - edge) / 0.01, 2.0)) * step(0.0001, lp) * step(lp, 0.9999);
  }
  float body = mix(glow * 0.75, sharp, uSettle);
  float th = uDissolve * 1.2 - 0.1;
  float alive = uDissolve > 0.0 ? smoothstep(th, th + 0.035, nz) : 1.0;
  float ember = uDissolve > 0.0 ? (1.0 - smoothstep(0.0, 0.06, abs(nz - th))) * glow : 0.0;
  vec3 col = uInk * body * alive
    + uGlowC * glow * (0.42 + 0.4 * (1.0 - uSettle)) * alive
    + vec3(1.0, 0.5, 0.18) * ember * 1.6
    + vec3(1.0, 0.96, 0.85) * nib * glow * 1.8;
  gl_FragColor = vec4(col * mask * uAlpha * (1.0 - uVeil), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function program(gl, vs, fs, attribs) {
  const v = compile(gl, gl.VERTEX_SHADER, vs);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram();
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p));
    return null;
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

const STRIDE = 7; // x, y, size, r, g, b, a

export class Sky {
  constructor(canvas) {
    this.canvas = canvas;
    this.w = 1;
    this.h = 1;
    this.m = 1;
    this.scale = 1;
    this.maxScale = Math.min(window.devicePixelRatio || 1, 2);
    this.time = 0;
    // center position as fractions of the viewport; intensity; halo scale
    this.center = { x: 0.5, y: 0.45, tx: 0.5, ty: 0.45, i: 0, ti: 1, s: 1, ts: 1, rate: 1.7 };
    this.flare = 0;
    this.boost = 0;
    this.tboost = 0;
    this.ring = { amp: 0, tamp: 0, speed: 0.12, phase: 0 };
    this.streak = { fill: 0, glow: 0.65, vis: 0, tvis: 0 };
    this.veil = 1;
    this.tveil = 0;
    this.dawn = 0;
    this.tdawn = 0;
    this.par = { x: 0, y: 0, tx: 0, ty: 0 };
    this.layers = [];
    this.planes = [];
    this.cap = 4096;
    this.buf = new Float32Array(this.cap * STRIDE);
    this.gl = null;
    this.ctx2d = null;
    this.frameTimes = [];
    if (!this.initGL()) this.init2D();
    this.resize();
  }

  get cx() {
    return this.center.x * this.w;
  }
  get cy() {
    return this.center.y * this.h;
  }

  initGL() {
    let gl = null;
    try {
      gl = this.canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }
    if (!gl) return false;
    const bg = program(gl, BG_VS, BG_FS, ['aPos']);
    const pt = program(gl, PT_VS, PT_FS, ['aPos', 'aSize', 'aCol']);
    const pl = program(gl, PL_VS, PL_FS, ['aPos']);
    if (!bg || !pt || !pl) {
      // replace the canvas so a 2D context can be created
      const fresh = this.canvas.cloneNode();
      this.canvas.replaceWith(fresh);
      this.canvas = fresh;
      return false;
    }
    this.gl = gl;
    this.prog = { bg, pt, pl };
    this.tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.pbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    if (!this._lossBound) {
      this._lossBound = true;
      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.lost = true;
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false;
        this.planes.forEach((p) => (p.tex = null));
        this.initGL();
        this.resize();
      });
    }
    return true;
  }

  init2D() {
    this.ctx2d = this.canvas.getContext('2d');
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.w = w;
    this.h = h;
    this.m = Math.min(w, h);
    this.scale = Math.min(this.maxScale, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.scale);
    this.canvas.height = Math.round(h * this.scale);
    this._bgGrad = null;
  }

  // Lower resolution if frames are consistently slow (mid-range Android).
  watchPerformance(dt) {
    const ft = this.frameTimes;
    ft.push(dt);
    if (ft.length < 120) return;
    const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
    ft.length = 0;
    if (avg > 0.021 && this.maxScale > 1) {
      this.maxScale = Math.max(1, this.maxScale - 0.25);
      this.resize();
    }
  }

  setCenter(x, y, { i, s, rate, instant } = {}) {
    const c = this.center;
    c.tx = x;
    c.ty = y;
    if (i != null) c.ti = i;
    if (s != null) c.ts = s;
    if (rate != null) c.rate = rate;
    if (instant) {
      c.x = x;
      c.y = y;
      if (i != null) c.i = i;
      if (s != null) c.s = s;
    }
  }

  flash(amount = 0.8) {
    this.flare = Math.max(this.flare, amount);
  }

  addLayer(layer) {
    if (!this.layers.includes(layer)) this.layers.push(layer);
    return layer;
  }

  removeLayer(layer) {
    this.layers = this.layers.filter((l) => l !== layer);
  }

  addPlane(raster, opts = {}) {
    const plane = {
      raster,
      x: this.w / 2,
      y: this.h / 2,
      scale: 1,
      alpha: 0,
      reveal: 1,
      settle: 1,
      dissolve: 0,
      ink: [1.0, 0.88, 0.6],
      glow: [0.95, 0.62, 0.26],
      tex: null,
      ...opts,
    };
    this.planes.push(plane);
    return plane;
  }

  removePlane(plane) {
    if (!plane) return;
    this.planes = this.planes.filter((p) => p !== plane);
    if (plane.tex && this.gl) this.gl.deleteTexture(plane.tex);
    plane.tex = null;
  }

  planeRect(p) {
    const w = p.raster.w * p.scale;
    const h = p.raster.h * p.scale;
    return { x: p.x - w / 2, y: p.y - h / 2, w, h };
  }

  update(dt) {
    this.time += dt;
    const c = this.center;
    c.x = approach(c.x, c.tx, c.rate, dt);
    c.y = approach(c.y, c.ty, c.rate, dt);
    c.i = approach(c.i, c.ti, 1.6, dt);
    c.s = approach(c.s, c.ts, 2.2, dt);
    this.flare = approach(this.flare, 0, 1.1, dt);
    this.boost = approach(this.boost, this.tboost, 4, dt);
    const r = this.ring;
    r.amp = approach(r.amp, r.tamp, 2.5, dt);
    r.phase = (r.phase + dt * r.speed) % 1;
    this.streak.vis = approach(this.streak.vis, this.streak.tvis, 1.4, dt);
    this.veil = approach(this.veil, this.tveil, 1.8, dt);
    this.dawn = approach(this.dawn, this.tdawn, 0.6, dt);
    this.par.x = approach(this.par.x, this.par.tx, 2, dt);
    this.par.y = approach(this.par.y, this.par.ty, 2, dt);
    for (const L of this.layers) if (L.update) L.update(dt, this);
  }

  collect() {
    let n = 0;
    for (const L of this.layers) {
      if (n >= this.cap) break;
      n += L.write(this.buf, n, this.cap - n, this) || 0;
    }
    return n;
  }

  centerIntensity() {
    return this.center.i * (1 + this.flare + this.boost);
  }

  render() {
    if (this.gl) this.renderGL();
    else if (this.ctx2d) this.render2D();
  }

  renderGL() {
    const gl = this.gl;
    if (this.lost) return;
    const { bg, pt, pl } = this.prog;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    // background
    gl.disable(gl.BLEND);
    gl.useProgram(bg.p);
    gl.uniform2f(bg.u.uRes, this.w, this.h);
    gl.uniform1f(bg.u.uScale, this.scale);
    gl.uniform1f(bg.u.uTime, this.time);
    gl.uniform4f(bg.u.uCenter, this.cx, this.cy, this.centerIntensity(), this.center.s);
    gl.uniform2f(bg.u.uRings, this.ring.amp, this.ring.phase);
    const R0 = this.m * 0.085;
    gl.uniform4f(bg.u.uStreak, this.streak.fill, this.streak.glow * this.streak.vis, R0, Math.max(5, this.m * 0.016));
    gl.uniform1f(bg.u.uVeil, this.veil);
    gl.uniform1f(bg.u.uDawn, this.dawn);
    gl.uniform2f(bg.u.uPar, this.par.x, this.par.y);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    // text planes
    if (this.planes.length) {
      gl.useProgram(pl.p);
      gl.uniform2f(pl.u.uRes, this.w, this.h);
      gl.uniform1f(pl.u.uVeil, this.veil);
      gl.uniform1i(pl.u.uTex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      for (const p of this.planes) {
        if (p.alpha <= 0.002) continue;
        if (!p.tex) {
          p.tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, p.tex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.raster.canvas);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } else {
          gl.bindTexture(gl.TEXTURE_2D, p.tex);
        }
        const r = this.planeRect(p);
        const ras = p.raster;
        gl.uniform4f(pl.u.uRect, r.x, r.y, r.w, r.h);
        gl.uniform1f(pl.u.uAlpha, p.alpha);
        gl.uniform1f(pl.u.uReveal, p.reveal);
        gl.uniform1f(pl.u.uDissolve, p.dissolve);
        gl.uniform1f(pl.u.uSettle, p.settle);
        gl.uniform1f(pl.u.uLines, ras.nLines);
        gl.uniform1f(pl.u.uPadUv, ras.padUv);
        gl.uniform1f(pl.u.uLineHUv, ras.lineHUv);
        gl.uniform4fv(pl.u.uLD, ras.lineData);
        gl.uniform3fv(pl.u.uInk, p.ink);
        gl.uniform3fv(pl.u.uGlowC, p.glow);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // particles
    const n = this.collect();
    if (n > 0) {
      gl.useProgram(pt.p);
      gl.uniform2f(pt.u.uRes, this.w, this.h);
      gl.uniform1f(pt.u.uScale, this.scale);
      gl.uniform1f(pt.u.uVeil, this.veil);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf.subarray(0, n * STRIDE));
      const B = STRIDE * 4;
      gl.enableVertexAttribArray(1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, B, 0);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, B, 8);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, B, 12);
      gl.drawArrays(gl.POINTS, 0, n);
    }
  }

  // Simpler renderer for devices without WebGL.
  render2D() {
    const c = this.ctx2d;
    const { w, h, m } = this;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.globalCompositeOperation = 'source-over';
    if (!this._bgGrad) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0b0d2a');
      g.addColorStop(1, '#05061a');
      this._bgGrad = g;
    }
    c.fillStyle = this._bgGrad;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const fade = 1 - this.veil;
    const I = clamp(this.centerIntensity() * fade, 0, 3);
    const cx = this.cx, cy = this.cy;
    const R = m * 0.35 * this.center.s;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, `rgba(255,241,207,${Math.min(1, I)})`);
    g.addColorStop(0.04, `rgba(242,196,107,${0.6 * Math.min(1, I)})`);
    g.addColorStop(0.25, `rgba(242,196,107,${0.12 * Math.min(1, I)})`);
    g.addColorStop(1, 'rgba(242,196,107,0)');
    c.fillStyle = g;
    c.fillRect(cx - R, cy - R, R * 2, R * 2);
    if (this.ring.amp > 0.01) {
      for (let k = 0; k < 5; k++) {
        const rk = (this.ring.phase + k * 0.2) % 1;
        c.strokeStyle = `rgba(242,196,107,${this.ring.amp * Math.pow(1 - rk, 1.6) * 0.5 * fade})`;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(cx, cy, rk * 0.8 * m, 0, Math.PI * 2);
        c.stroke();
      }
    }
    const sv = this.streak.glow * this.streak.vis * fade;
    if (sv > 0.01) {
      const R0 = m * 0.085, gap = Math.max(5, m * 0.016);
      for (let j = 0; j < 5; j++) {
        const f = clamp(this.streak.fill - j, 0, 1);
        if (f <= 0 && j > 0) break;
        c.strokeStyle = `rgba(242,196,107,${0.08 * sv})`;
        c.lineWidth = 1.2;
        c.beginPath();
        c.arc(cx, cy, R0 + j * gap, 0, Math.PI * 2);
        c.stroke();
        if (f > 0) {
          c.strokeStyle = `rgba(242,196,107,${sv})`;
          c.beginPath();
          c.arc(cx, cy, R0 + j * gap, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
          c.stroke();
        }
      }
    }
    for (const p of this.planes) {
      if (p.alpha <= 0.002) continue;
      const r = this.planeRect(p);
      c.globalAlpha = clamp(p.alpha * (1 - p.dissolve) * fade);
      c.save();
      c.beginPath();
      c.rect(r.x, r.y, r.w * clamp(p.reveal * 1.05), r.h);
      c.clip();
      c.drawImage(p.raster.sharp, r.x, r.y, r.w, r.h);
      c.restore();
      c.globalAlpha = 1;
    }
    const n = this.collect();
    const b = this.buf;
    for (let i = 0; i < n; i++) {
      const k = i * STRIDE;
      const a = b[k + 6] * fade;
      if (a < 0.02) continue;
      const s = Math.max(1, b[k + 2] * 0.45);
      c.fillStyle = `rgba(${(b[k + 3] * 255) | 0},${(b[k + 4] * 255) | 0},${(b[k + 5] * 255) | 0},${Math.min(1, a)})`;
      c.fillRect(b[k] - s / 2, b[k + 1] - s / 2, s, s);
    }
    c.globalCompositeOperation = 'source-over';
  }
}

// Helper for layers: write one particle.
export function put(buf, i, x, y, size, r, g, b, a) {
  const k = i * STRIDE;
  buf[k] = x;
  buf[k + 1] = y;
  buf[k + 2] = size;
  buf[k + 3] = r;
  buf[k + 4] = g;
  buf[k + 5] = b;
  buf[k + 6] = a;
}
