/* ==========================================================================
   stage.js: light for the page, drawn by the graphics card.

   new Stage(canvas) can show four things at once, from back to front:
     world(name, …)   a whole scene from worlds.js: a sea, a sun, a magic circle
     emit / form      sprites by the thousand: petals, embers, butterflies, letters
     words(els, …)    the page's own text as pieces that burst, burn, fall and come back
     and over all of it a glow, shockwaves and a colour split

   Everything is measured in CSS pixels of the canvas, y down, like the page.
   Without WebGL 2, `Stage.ok` is false and every call does nothing.
   ========================================================================== */
(function () {
  "use strict";

  const QUAD = `#version 300 es
  in vec2 q; out vec2 uv;
  void main() { uv = q * .5 + .5; gl_Position = vec4(q, 0., 1.); }`;

  /* What every world can use. `p` is centred, y up, one unit is the height of the screen. */
  const WORLD_HEAD = `#version 300 es
  precision highp float;
  in vec2 uv; out vec4 o;
  uniform vec2 R; uniform float T, K, E; uniform vec3 A, B, C; uniform vec2 P, M; uniform vec4 S;
  #define TAU 6.2831853
  #define PI 3.1415927
  float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h21(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
  vec2 h22(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
  float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }
  float fb(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
  float fb3(vec2 p) { float s = 0., a = .55; for (int i = 0; i < 3; i++) { s += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
  mat2 ro(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
  float ln(float d, float w) { return smoothstep(w, 0., abs(d)); }
  float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
  float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
  float px() { return 1.5 / R.y; }
  float stars(vec2 p, float sc, float few) {
    vec2 g = floor(p * sc), f = fract(p * sc) - .5; vec2 r = h22(g + sc);
    if (r.x > few) return 0.;
    vec2 off = (h22(g + 9.7) - .5) * .6; float d = length(f - off), w = .55 + .45 * sin(T * (1. + 3. * r.y) + r.y * 40.);
    return w * (.35 + r.y) * smoothstep(.09, .0, d);
  }
  vec3 ramp(vec3 a, vec3 b, vec3 c, float x) { return x < .5 ? mix(a, b, x * 2.) : mix(b, c, x * 2. - 1.); }
  `;
  const WORLD_FOOT = `
  void main() {
    vec2 p = (uv - .5) * vec2(R.x / R.y, 1.);
    vec4 c = world(p);
    float n = (h21(gl_FragCoord.xy + fract(T) * 61.) - .5) / 160.;
    o = vec4(max(c.rgb + n * step(.001, c.a + c.r + c.g + c.b), 0.) * E, clamp(c.a, 0., 1.) * E);
  }`;

  const SPRITE_VERT = `#version 300 es
  in vec2 q; in vec4 a0; in vec4 a1; in vec4 a2; in vec4 a3;
  uniform vec2 V; out vec2 uv; out vec4 col; out float add; out float soft;
  void main() {
    vec2 c = q * a1.xy * .5;                       // width and height
    float cs = cos(a0.z), sn = sin(a0.z);
    c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
    vec2 pos = (a0.xy + c) / V * 2. - 1.;
    gl_Position = vec4(pos.x, -pos.y, 0., 1.);
    vec2 cell = vec2(mod(a0.w, 16.), floor(a0.w / 16.));
    uv = (cell + .5 + q * .484) / 16.;
    col = a2; add = a1.z; soft = a1.w;
  }`;
  const SPRITE_FRAG = `#version 300 es
  precision mediump float;
  in vec2 uv; in vec4 col; in float add, soft; out vec4 o; uniform sampler2D tex;
  void main() {
    vec4 t = texture(tex, uv, soft);
    float a = t.a * col.a;
    vec3 c = mix(col.rgb, vec3(1.), 0.) * (t.rgb / max(t.a, .001));
    o = vec4(c * a, a * (1. - add));
  }`;

  /* The page's own words, in pieces. `mode` says what is happening to them, `k` how far it has gone. */
  const WORDS_VERT = `#version 300 es
  precision highp float;
  in vec2 q; in vec4 rect; in vec4 rnd; in vec2 grp;
  uniform vec2 V, F; uniform vec4 U; uniform float k, t, L; uniform vec4 D; uniform int mode;
  out vec2 uv; out float heat; out float alpha; out vec2 qq; out float edge;
  float h(float n) { return fract(sin(n * 91.7) * 4371.3); }
  mat2 ro(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
  void main() {
    vec2 c = rect.xy, half_ = rect.zw * .5, corner = q * half_;
    uv = (c + corner - U.xy) / U.zw; qq = q; edge = 0.;
    vec2 d = vec2(0.); float z = 0., ax = 0., ay = 0., az = 0., s = 1.; heat = 0.; alpha = 1.;
    vec2 away = c - F; float dist = length(away) + .001; vec2 u = away / dist;
    vec2 r2 = rnd.xy - .5;
    if (mode == 1) {            // blown out from F
      float dl = dist / (V.x * 1.6), kk = clamp((k - dl * .35) / (1. - dl * .35), 0., 1.), e = 1. - pow(1. - kk, 3.);
      d = (u + r2 * .9) * e * (V.x * (.22 + .5 * rnd.z)); d.y += kk * kk * V.y * .35;
      az = r2.x * 14. * e; ax = r2.y * 12. * e; ay = rnd.w * 9. * e; z = (rnd.w - .3) * 500. * e;
      alpha = 1. - smoothstep(.55, 1., kk); heat = smoothstep(0., .1, kk) * (1. - smoothstep(.1, .7, kk)) * D.x;
    } else if (mode == 2) {     // burned: a front crosses, what it passes lifts off as ash
      vec2 dir = normalize(D.xy + vec2(.0001)); float along = dot(c / V - .5, dir) / (abs(dir.x) + abs(dir.y)) + .5;
      float n = along + (rnd.x - .5) * .28, l = clamp((k * 1.55 - n) / .5, 0., 1.);
      d = vec2(sin(l * 5. + rnd.y * 6.) * 26., -1.) * vec2(l, l * l * (120. + 300. * rnd.z)); d.x += l * l * 90. * (rnd.w - .3);
      az = l * r2.x * 5.; s = 1. - l * .5; alpha = 1. - smoothstep(.35, 1., l); heat = smoothstep(-.02, .03, k * 1.55 - n) * (1. - smoothstep(.0, .55, l));
    } else if (mode == 3) {     // let go: everything drops
      float dl = rnd.x * .45, kk = clamp((k - dl) / (1. - dl), 0., 1.);
      d = vec2(r2.y * 60. * kk, kk * kk * (V.y - c.y + 160.)); az = r2.x * 5. * kk; alpha = 1. - smoothstep(.92, 1., kk);
    } else if (mode == 4) {     // swallowed by F
      float dl = dist / (V.x * 1.3) * .5, kk = clamp((k - dl) / (1. - dl), 0., 1.), e = kk * kk;
      vec2 to = ro(e * (2.2 + rnd.x * 1.4)) * away * (1. - e); d = F + to - c; s = 1. - e * .85; az = e * 5. * r2.x; alpha = 1. - smoothstep(.85, 1., kk);
    } else if (mode == 5) {     // cut along a line through F, the halves slide
      vec2 dir = vec2(cos(D.x), sin(D.x)), nrm = vec2(-dir.y, dir.x); float side = sign(dot(away, nrm));
      float e = 1. - pow(1. - clamp(k * 1.6, 0., 1.), 4.); d = side * (nrm * D.y * e + dir * D.z * e);
      if (side > 0.) d.y += pow(max(k - .45, 0.) / .55, 2.) * D.w;
      heat = (1. - smoothstep(0., 40., abs(dot(away, nrm)))) * (1. - smoothstep(.1, .7, k));
    } else if (mode == 6) {     // carried by a wave
      float w = sin(c.x * D.x - t * D.y) + .5 * sin(c.x * D.x * 1.9 - t * D.y * 1.4 + 1.); d = vec2(cos(c.x * D.x - t * D.y) * 6., w * D.z) * k; az = cos(c.x * D.x - t * D.y) * .16 * k;
    } else if (mode == 7) {     // broken like glass: groups move as one
      vec2 ga = grp - F; float gd = length(ga) + 1.; vec2 gu = ga / gd; float g1 = h(grp.x * .13 + grp.y * .7), g2 = h(grp.y * .17 + grp.x * .31);
      float dl = min(gd / (V.x * .9), .5) * D.x, kk = clamp((k - dl) / (1. - dl), 0., 1.), e = kk * kk;
      float an = (g1 - .5) * 2.6 * e; vec2 local = ro(an) * (c - grp) * (1. - e * .3);
      d = grp + local + gu * e * 190. * (.4 + g2) + vec2(0., e * V.y * (.5 + g1)) - c; az = an; ay = (g2 - .5) * 5. * e; s = 1. - e * .3; alpha = 1. - smoothstep(.7, 1., kk);
      edge = smoothstep(0., .08, kk);
    } else if (mode == 8) {     // melted
      float n = h(floor(c.x / 9.)), kk = clamp((k - n * .4) / .6, 0., 1.); d.y = kk * kk * (V.y * .7) * (.4 + n); s = 1. + kk * .6; alpha = 1. - smoothstep(.6, 1., kk);
    } else if (mode == 9) {     // no weight left
      d = vec2(sin(t * .8 + rnd.x * 30.), cos(t * .7 + rnd.y * 30.) - .35) * (26. + 60. * rnd.z) * k; az = sin(t * .6 + rnd.w * 20.) * .9 * k; z = sin(t * .5 + rnd.z * 9.) * 120. * k;
    } else if (mode == 10) {    // the letters take wing
      float dl = rnd.x * .5, kk = clamp((k - dl) / (1. - dl), 0., 1.), e = kk * kk;
      d = vec2(e * V.x * (.4 + .6 * rnd.y) * D.x, -e * V.y * (.7 + .6 * rnd.z)) + vec2(0., sin(kk * 22. + rnd.w * 6.) * 16. * kk); ay = sin(kk * 60. + rnd.x * 9.) * 1.2 * step(.01, kk); az = -.3 * kk * D.x; alpha = 1. - smoothstep(.85, 1., kk);
    } else if (mode == 11) {    // the whole sheet turned over
      float a = k * 3.14159; vec2 g = c + corner - F; float zz = sin(a) * g.y, yy = cos(a) * g.y; float per = 900. / (900. + zz);
      vec2 w = F + vec2(g.x, yy) * per; vec2 n = w / V * 2. - 1.; gl_Position = vec4(n.x, -n.y, 0., 1.); alpha = .35 + .65 * abs(cos(a)); return;
    } else if (mode == 12) {    // taken apart around F, the way a hand would
      float f = smoothstep(D.x, 0., dist) * k; d = u * f * D.y + r2 * f * 34.; az = r2.x * 1.5 * f; ax = r2.y * 2.4 * f; ay = (rnd.w - .5) * 2.4 * f; z = (rnd.z - .2) * 160. * f; edge = f;
    } else if (mode == 13) {    // a bad signal: bands of it slip sideways
      float row = floor(c.y / D.x), n = h(row + floor(t * 14.) * 7.); d.x = (n > .72 ? (h(row * 3. + floor(t * 14.)) - .5) * D.y : 0.) * k; heat = 0.;
    } else if (mode == 14) {    // flown through
      float dl = rnd.x * .3, kk = clamp((k - dl) / (1. - dl), 0., 1.), e = kk * kk; s = 1. + e * 14.; d = away * e * (3. + 7. * rnd.y); alpha = 1. - smoothstep(.3, 1., kk);
    } else if (mode == 15) {    // the size of a toy, or of a giant
      s = mix(1., D.x, k); d = away * (s - 1.);
    } else if (mode == 16) {    // rain runs upward: rewound
      float dl = rnd.x * .4, kk = clamp((k - dl) / (1. - dl), 0., 1.); d.y = -kk * kk * (c.y + 200.); alpha = 1. - smoothstep(.5, 1., kk); s = 1.;
    } else if (mode == 17) {    // drawn out of a crowd of stars
      float dl = rnd.x * .5, kk = clamp((k - dl) / (1. - dl), 0., 1.), e = kk * kk * (3. - 2. * kk);
      vec2 from = rnd.yz * V * vec2(1.2, 1.1) - V * .1; d = (from - c) * e; d += vec2(sin(e * 6. + rnd.w * 9.), cos(e * 5.)) * 60. * e * (1. - e) * 4. * .5; s = 1. - e * .55; az = e * r2.x * 6.; heat = e;
      alpha = 1. - smoothstep(.93, 1., kk) * .7;
    }
    // each piece turns about its own middle, with some depth to it
    vec3 v = vec3(corner * s, 0.); if (mode == 5 || mode == 7) v.xy = corner * s;
    v.xy = ro(az) * v.xy;
    v = vec3(v.x, v.y * cos(ax), v.y * sin(ax)); v = vec3(v.x * cos(ay), v.y, v.x * sin(ay) + v.z);
    float per = 900. / max(200., 900. + z + v.z);
    vec2 w = c + d + v.xy * per; if (mode == 14 || z != 0.) w = V * .5 + (w - V * .5) * mix(1., per, .35);
    vec2 n = w / V * 2. - 1.; gl_Position = vec4(n.x, -n.y, 0., 1.);
  }`;
  const WORDS_FRAG = `#version 300 es
  precision mediump float;
  in vec2 uv; in float heat, alpha, edge; in vec2 qq; out vec4 o; uniform sampler2D tex; uniform vec3 hot; uniform vec4 tint; uniform float line;
  void main() {
    vec4 c = texture(tex, uv); c *= alpha;
    c.rgb = mix(c.rgb, tint.rgb * c.a, tint.a);
    c.rgb = mix(c.rgb, hot * c.a * 1.9, clamp(heat, 0., 1.));
    float e = smoothstep(.9, 1., max(abs(qq.x), abs(qq.y))) * edge * line * c.a;
    c += vec4(hot * e, 0.);
    o = c;
  }`;

  const COPY = `#version 300 es
  precision mediump float; in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 d; uniform float cut;
  void main() {
    vec4 c = texture(tex, uv + d * vec2(-1, -1)) + texture(tex, uv + d * vec2(1, -1)) + texture(tex, uv + d * vec2(-1, 1)) + texture(tex, uv + d * vec2(1, 1));
    c *= .25; float l = max(c.r, max(c.g, c.b)); c.rgb *= smoothstep(cut, cut + .6, l + .0001) ; o = vec4(c.rgb, 0.);
  }`;
  const GROW = `#version 300 es
  precision mediump float; in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 d; uniform float g;
  void main() {
    vec3 c = texture(tex, uv).rgb * 4.;
    c += (texture(tex, uv + vec2(d.x, 0)).rgb + texture(tex, uv - vec2(d.x, 0)).rgb + texture(tex, uv + vec2(0, d.y)).rgb + texture(tex, uv - vec2(0, d.y)).rgb) * 2.;
    c += texture(tex, uv + d).rgb + texture(tex, uv - d).rgb + texture(tex, uv + d * vec2(1, -1)).rgb + texture(tex, uv + d * vec2(-1, 1)).rgb;
    o = vec4(c / 16. * g, 0.);
  }`;
  const LAST = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o; uniform sampler2D tex, glow; uniform vec2 R; uniform float bloom, split, grey, dim; uniform vec4 W[3];
  void main() {
    vec2 u = uv, asp = vec2(R.x / R.y, 1.); float push = 0.;
    for (int i = 0; i < 3; i++) { if (W[i].w == 0.) continue; vec2 v = (u - W[i].xy) * asp; float d = length(v), b = exp(-pow((d - W[i].z) * 16., 2.)); u -= v / (d + .001) / asp * b * W[i].w; push += b * abs(W[i].w); }
    vec4 c; float s = split + push * .15;
    if (s > .0005) { vec2 q = (u - .5) * s; vec4 a = texture(tex, u + q), m = texture(tex, u), z = texture(tex, u - q); c = vec4(a.r, m.g, z.b, max(m.a, max(a.a, z.a))); } else c = texture(tex, u);
    c.rgb += texture(glow, u).rgb * bloom;
    float l = dot(c.rgb, vec3(.3, .59, .11)); c.rgb = mix(c.rgb, vec3(l), grey);
    c.rgb = c.rgb * dim; c.rgb = c.rgb / (1. + max(max(c.r, max(c.g, c.b)) - 1., 0.) * .75);
    o = vec4(c.rgb, c.a);
  }`;

  /* ---------- small helpers ---------- */
  const hex = (c) => {
    if (Array.isArray(c)) return c;
    const n = parseInt(c.slice(1), 16);
    return c.length === 4 ? [((n >> 8) & 15) / 15, ((n >> 4) & 15) / 15, (n & 15) / 15] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const val = (v, d = 0) => (v === undefined ? d : Array.isArray(v) ? rnd(v[0], v[1]) : v);
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const EASE = {
    lin: (x) => x,
    in: (x) => x * x,
    in3: (x) => x * x * x,
    out: (x) => 1 - (1 - x) * (1 - x),
    out3: (x) => 1 - (1 - x) ** 3,
    out5: (x) => 1 - (1 - x) ** 5,
    io: smooth,
    back: (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2,
  };

  /* ---------- the sprites, drawn once on a sheet of 16 by 16 ---------- */
  const CELL = 128;
  const SHAPES = {
    dot(c) { c.globalAlpha = 0.1; c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(0, 0, 23, 0, 7); c.fill(); },
    disc(c) { c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fill(); },
    star(c) { // cut like a stone: every other face lies in the shade
      for (let i = 0; i < 8; i++) { c.save(); c.rotate((Math.floor(i / 2) * Math.PI) / 2); c.fillStyle = i % 2 ? "#a4a4a4" : "#fff"; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -61); if (i % 2) c.quadraticCurveTo(-8, -21, -14.5, -14.5); else c.quadraticCurveTo(8, -21, 14.5, -14.5); c.closePath(); c.fill(); c.restore(); }
    },
    flare(c) { // a glint: one long thin star over a short one
      [[62, 5.5, 0, 1], [27, 5, Math.PI / 4, 0.85]].forEach(([r, w, a, k]) => { c.save(); c.rotate(a); c.globalAlpha = k; c.beginPath(); for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2; c[i ? "lineTo" : "moveTo"](Math.sin(t) * r, -Math.cos(t) * r); c.lineTo(Math.sin(t + Math.PI / 4) * w, -Math.cos(t + Math.PI / 4) * w); } c.fill(); c.restore(); });
    },
    star5(c) { c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 24 : 58, a = (i * Math.PI) / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); },
    streak(c) { c.globalAlpha = 0.5; c.beginPath(); c.moveTo(-62, 0); c.lineTo(46, -13); c.lineTo(62, 0); c.lineTo(46, 13); c.fill(); c.globalAlpha = 1; c.beginPath(); c.moveTo(-34, 0); c.lineTo(48, -6); c.lineTo(62, 0); c.lineTo(48, 6); c.fill(); },
    rain(c) { const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,.9)"); c.fillStyle = g; c.fillRect(-60, -3, 120, 6); },
    bar(c) { c.beginPath(); c.moveTo(-63, 0); c.quadraticCurveTo(0, -30, 63, 0); c.quadraticCurveTo(0, 30, -63, 0); c.fill(); },
    blade(c) { const g = c.createLinearGradient(-63, 0, 63, 0); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.3, "rgba(255,255,255,.7)"); g.addColorStop(0.62, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(-63, 0); c.quadraticCurveTo(6, -21, 63, 0); c.quadraticCurveTo(6, 21, -63, 0); c.fill(); },
    note(c) { c.beginPath(); c.ellipse(-26, 38, 19, 14, -0.35, 0, 7); c.ellipse(28, 26, 19, 14, -0.35, 0, 7); c.fill(); c.fillRect(-14, -44, 7, 82); c.fillRect(40, -56, 7, 82); c.beginPath(); c.moveTo(-14, -44); c.lineTo(47, -56); c.lineTo(47, -36); c.lineTo(-14, -24); c.fill(); },
    clef(c) { c.lineWidth = 6; c.strokeStyle = "#fff"; c.beginPath(); c.moveTo(6, 50); c.bezierCurveTo(-24, 58, -24, 30, -6, 34); c.moveTo(6, 50); c.bezierCurveTo(16, 20, -10, -40, 6, -58); c.bezierCurveTo(26, -44, -34, -14, -28, 10); c.bezierCurveTo(-22, 34, 30, 30, 24, 4); c.bezierCurveTo(18, -14, -14, -8, -8, 10); c.stroke(); },
    mask(c) { c.beginPath(); c.moveTo(-46, -42); c.quadraticCurveTo(0, -56, 46, -42); c.bezierCurveTo(52, 6, 30, 48, 0, 58); c.bezierCurveTo(-30, 48, -52, 6, -46, -42); c.fill(); c.globalCompositeOperation = "destination-out"; [-1, 1].forEach((m) => { c.beginPath(); c.moveTo(m * 8, -8); c.quadraticCurveTo(m * 24, -30, m * 36, -12); c.quadraticCurveTo(m * 22, -14, m * 8, -8); c.fill(); }); c.beginPath(); c.moveTo(-28, 12); c.quadraticCurveTo(0, 28, 28, 12); c.quadraticCurveTo(0, 54, -28, 12); c.fill(); },
    gear(c) { c.beginPath(); for (let i = 0; i < 40; i++) { const r = i % 4 < 2 ? 58 : 45, a = (i * Math.PI) / 20; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.arc(0, 0, 18, 0, 7, true); c.fill("evenodd"); },
    plate(c) { const g = c.createLinearGradient(-40, -40, 40, 40); g.addColorStop(0, "#fff"); g.addColorStop(1, "#c9c9c9"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 58, 0, 7); c.fill(); c.strokeStyle = "#a8a8a8"; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 38, 0, 7); c.stroke(); },
    yarn(c) { c.beginPath(); c.arc(0, 0, 56, 0, 7); c.fill(); c.clip(); c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 3; for (let i = -5; i < 6; i++) { c.beginPath(); c.ellipse(i * 9, 0, 20, 62, 0.7, 0, 7); c.stroke(); c.beginPath(); c.ellipse(0, i * 9, 62, 20, 0.5, 0, 7); c.stroke(); } },
    bell(c) { const g = c.createLinearGradient(-30, -40, 40, 40); g.addColorStop(0, "#fff"); g.addColorStop(1, "#b0b0b0"); c.fillStyle = g; c.beginPath(); c.arc(0, 4, 50, 0, 7); c.fill(); c.globalCompositeOperation = "destination-out"; c.fillRect(-50, 4, 100, 5); c.beginPath(); c.arc(0, 26, 9, 0, 7); c.fill(); c.fillRect(-3, 26, 6, 30); },
    ribbon(c) { const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, "rgba(255,255,255,.1)"); g.addColorStop(0.3, "#fff"); g.addColorStop(0.5, "#a9a9a9"); g.addColorStop(0.7, "#fff"); g.addColorStop(1, "rgba(255,255,255,.1)"); c.strokeStyle = g; c.lineWidth = 15; c.beginPath(); c.moveTo(-60, 14); c.bezierCurveTo(-20, -44, 20, 44, 60, -14); c.stroke(); },
    petal(c) { const g = c.createLinearGradient(0, 50, 0, -50); g.addColorStop(0, "#fff"); g.addColorStop(1, "#d9d9d9"); c.fillStyle = g; c.beginPath(); c.moveTo(0, 54); c.bezierCurveTo(-52, 20, -40, -46, -9, -50); c.lineTo(0, -36); c.lineTo(9, -50); c.bezierCurveTo(40, -46, 52, 20, 0, 54); c.fill(); },
    lily(c) { const g = c.createLinearGradient(-20, 0, 20, 0); g.addColorStop(0, "#9a9a9a"); g.addColorStop(0.5, "#fff"); g.addColorStop(1, "#8a8a8a"); c.fillStyle = g; c.beginPath(); c.moveTo(0, 60); c.bezierCurveTo(-26, 20, -20, -30, 10, -60); c.bezierCurveTo(16, -28, 22, 22, 0, 60); c.fill(); },
    leaf(c) { c.beginPath(); c.moveTo(0, 58); c.quadraticCurveTo(-38, 0, 0, -58); c.quadraticCurveTo(38, 0, 0, 58); c.fill(); c.globalCompositeOperation = "destination-out"; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 50); c.lineTo(0, -40); c.stroke(); },
    feather(c) { const g = c.createLinearGradient(-22, 0, 22, 0); g.addColorStop(0, "#c8c8c8"); g.addColorStop(0.5, "#fff"); g.addColorStop(1, "#b4b4b4"); c.fillStyle = g; c.beginPath(); c.moveTo(0, 62); c.bezierCurveTo(-30, 26, -24, -34, 5, -60); c.bezierCurveTo(26, -24, 22, 28, 0, 62); c.fill(); c.globalCompositeOperation = "destination-out"; c.lineWidth = 2; for (let i = 0; i < 7; i++) { const y = -30 + i * 11; c.beginPath(); c.moveTo((i % 2 ? 1 : -1) * 26, y - 9); c.lineTo(0, y + 6); c.stroke(); } },
    wing(c) { // one butterfly wing pair, seen from above; `flap` closes it
      [-1, 1].forEach((m) => { c.save(); c.scale(m, 1); const g = c.createRadialGradient(6, 0, 2, 22, -14, 52); g.addColorStop(0, "#fff"); g.addColorStop(0.6, "#d8d8d8"); g.addColorStop(1, "#7a7a7a"); c.fillStyle = g; c.beginPath(); c.moveTo(2, -2); c.bezierCurveTo(8, -52, 52, -62, 58, -40); c.bezierCurveTo(62, -14, 32, 2, 2, 2); c.fill(); c.beginPath(); c.moveTo(2, 2); c.bezierCurveTo(30, 2, 48, 16, 40, 36); c.bezierCurveTo(32, 54, 10, 34, 2, 6); c.fill(); c.restore(); }); c.fillStyle = "#4a4a4a"; c.fillRect(-2, -14, 4, 34); },
    heart(c) { c.beginPath(); c.moveTo(0, 50); c.bezierCurveTo(-78, -4, -48, -62, 0, -28); c.bezierCurveTo(48, -62, 78, -4, 0, 50); c.fill(); },
    flake(c) { c.strokeStyle = "#fff"; c.lineCap = "round"; for (let i = 0; i < 6; i++) { c.save(); c.rotate((i * Math.PI) / 3); c.lineWidth = 5; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -56); c.stroke(); c.lineWidth = 4; [-22, -38].forEach((y) => { c.beginPath(); c.moveTo(-13, y - 11); c.lineTo(0, y); c.lineTo(13, y - 11); c.stroke(); }); c.restore(); } },
    shard(c) { const g = c.createLinearGradient(-30, -50, 30, 50); g.addColorStop(0, "#fff"); g.addColorStop(0.45, "rgba(255,255,255,.35)"); g.addColorStop(0.55, "rgba(255,255,255,.75)"); g.addColorStop(1, "rgba(255,255,255,.2)"); c.fillStyle = g; c.beginPath(); c.moveTo(-8, -58); c.lineTo(34, -12); c.lineTo(14, 56); c.lineTo(-30, 18); c.closePath(); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 2.5; c.stroke(); c.beginPath(); c.moveTo(-8, -58); c.lineTo(2, 8); c.lineTo(14, 56); c.moveTo(2, 8); c.lineTo(34, -12); c.lineWidth = 1.4; c.stroke(); },
    bubble(c) { const g = c.createRadialGradient(-14, -16, 6, 0, 0, 54); g.addColorStop(0, "rgba(255,255,255,.04)"); g.addColorStop(0.78, "rgba(255,255,255,.1)"); g.addColorStop(0.96, "rgba(255,255,255,.85)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 55, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.ellipse(-20, -24, 11, 6, -0.7, 0, 7); c.fill(); },
    ring(c) { // three strokes of a dry brush
      [[0.1, 2.0, 6], [2.3, 4.0, 4.4], [4.35, 6.0, 5.2]].forEach(([a, b, w]) => { c.beginPath(); for (let i = 0; i <= 24; i++) { const t = a + ((b - a) * i) / 24, r = 56 + (w / 2) * Math.sin((i / 24) * Math.PI); c.lineTo(Math.cos(t) * r, Math.sin(t) * r); } for (let i = 24; i >= 0; i--) { const t = a + ((b - a) * i) / 24, r = 56 - (w / 2) * Math.sin((i / 24) * Math.PI); c.lineTo(Math.cos(t) * r, Math.sin(t) * r); } c.fill(); });
    },
    smoke(c) { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 4 + i * 1.15, g = c.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, 26); g.addColorStop(0, "rgba(255,255,255,.13)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); } },
    coin(c) { const g = c.createLinearGradient(-40, -40, 40, 40); g.addColorStop(0, "#fff"); g.addColorStop(0.5, "#b9b9b9"); g.addColorStop(1, "#f2f2f2"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 54, 0, 7); c.fill(); c.strokeStyle = "#7d7d7d"; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 42, 0, 7); c.stroke(); c.save(); c.scale(0.5, 0.5); c.fillStyle = "#6f6f6f"; SHAPES.star(c); c.restore(); },
    card(c) { c.beginPath(); c.roundRect(-38, -56, 76, 112, 9); c.fill(); c.strokeStyle = "#999"; c.lineWidth = 3; c.beginPath(); c.roundRect(-30, -48, 60, 96, 5); c.stroke(); c.fillStyle = "#8b8b8b"; c.save(); c.scale(0.36, 0.36); SHAPES.star(c); c.restore(); },
    paper(c) { const g = c.createLinearGradient(-40, 0, 40, 0); g.addColorStop(0, "#fff"); g.addColorStop(1, "#c4c4c4"); c.fillStyle = g; c.fillRect(-30, -46, 60, 92); },
    bit(c) { c.fillRect(-40, -40, 80, 80); },
    tri(c) { c.beginPath(); c.moveTo(0, -54); c.lineTo(50, 40); c.lineTo(-50, 40); c.fill(); },
    stake(c) { const g = c.createLinearGradient(0, -14, 0, 14); g.addColorStop(0, "#8d8d8d"); g.addColorStop(0.5, "#fff"); g.addColorStop(1, "#777"); c.fillStyle = g; c.beginPath(); c.moveTo(62, 0); c.lineTo(10, 13); c.lineTo(-40, 9); c.lineTo(-60, 14); c.lineTo(-60, -14); c.lineTo(-40, -9); c.lineTo(10, -13); c.fill(); },
    paw(c) { [[0, 18, 26, 21], [-30, -10, 11, 15], [-11, -30, 11, 15], [11, -30, 11, 15], [30, -10, 11, 15]].forEach(([x, y, a, b]) => { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill(); }); },
    jelly(c) { const g = c.createLinearGradient(0, -46, 0, 50); g.addColorStop(0, "#fff"); g.addColorStop(0.5, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(-42, 2); c.bezierCurveTo(-42, -62, 42, -62, 42, 2); c.quadraticCurveTo(30, -8, 21, 2); c.quadraticCurveTo(10, -8, 0, 2); c.quadraticCurveTo(-10, -8, -21, 2); c.quadraticCurveTo(-30, -8, -42, 2); c.fill(); c.strokeStyle = g; c.lineWidth = 3.4; [-28, -12, 4, 20, 32].forEach((x, i) => { c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x - 9, 20, x + 11, 34, x - 3 + (i % 2) * 6, 58); c.stroke(); }); },
    web(c) { c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 2; c.beginPath(); c.moveTo(-60, 0); c.quadraticCurveTo(0, 20, 60, 0); c.stroke(); },
    drop(c) { c.beginPath(); c.moveTo(0, -56); c.bezierCurveTo(12, -20, 34, 0, 34, 22); c.arc(0, 22, 34, 0, Math.PI); c.bezierCurveTo(-34, 0, -12, -20, 0, -56); c.fill(); },
  };

  class Sheet {
    constructor() {
      this.canvas = document.createElement("canvas");
      this.canvas.width = this.canvas.height = CELL * 16;
      this.ctx = this.canvas.getContext("2d");
      this.at = new Map();
      this.dirty = true;
      this.next = 0;
    }
    slot() {
      const i = this.next;
      this.next = this.next === 255 ? 64 : this.next + 1; // the shapes stay, old letters make room
      return i;
    }
    paint(i, draw) {
      const c = this.ctx;
      const x = (i % 16) * CELL;
      const y = Math.floor(i / 16) * CELL;
      c.save();
      c.clearRect(x, y, CELL, CELL);
      c.beginPath();
      c.rect(x + 1, y + 1, CELL - 2, CELL - 2);
      c.clip();
      c.translate(x + CELL / 2, y + CELL / 2);
      c.fillStyle = "#fff";
      draw(c);
      c.restore();
      this.dirty = true;
    }
    /* A shape by name, or any letter: "♚", "爆", "爆|serif". */
    cell(name) {
      const known = this.at.get(name);
      if (known !== undefined) return known;
      const i = this.slot();
      for (const [k, v] of this.at) if (v === i) this.at.delete(k);
      this.at.set(name, i);
      if (SHAPES[name]) this.paint(i, SHAPES[name]);
      else {
        const [ch, face] = name.split("|");
        const font = face === "serif" ? `900 104px "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif` : face === "mono" ? `700 100px "JetBrains Mono", monospace` : `700 100px "Space Grotesk", "Segoe UI Symbol", "Noto Sans Symbols 2", "Yu Gothic", sans-serif`;
        this.paint(i, (c) => {
          c.font = font;
          c.textAlign = "center";
          c.textBaseline = "alphabetic";
          const m = c.measureText(ch);
          const wide = Math.max(m.actualBoundingBoxLeft + m.actualBoundingBoxRight, 1);
          const tall = Math.max(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, 1);
          const k = Math.min(1.25, 116 / wide, 116 / tall);
          c.scale(k, k);
          c.fillText(ch, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
        });
      }
      return i;
    }
  }
  let sheet = null;

  /* ---------- painted layers ----------
     A world may stand on finished paintings: WORLD_ART names them, ART says where each one lies in the picture.
     They are fetched when somebody comes near, live on the graphics card while they are shown, and are let go after. */
  const paintings = new Map();
  const small = Math.min(screen.width, screen.height) < 700 && matchMedia("(pointer: coarse)").matches; // a phone needs fewer dots
  const Paint = (window.Paint = {
    /* The names a world needs; a world with several faces has one list for each value of S.x. */
    of(world, face = null) {
      const list = (window.WORLD_ART || {})[world];
      if (!list) return [];
      if (typeof list[0] === "string") return list;
      return face === null ? [...new Set(list.flat())] : list[face] || list[0];
    },
    src: (name) => `art/${name}.webp`,
    fetch(name) {
      if (paintings.has(name)) return paintings.get(name);
      const it = { name, img: new Image(), bits: null, ok: null };
      paintings.set(name, it);
      it.img.decoding = "async";
      it.img.src = Paint.src(name);
      it.ready = it.img.decode()
        .then(() => {
          const k = small ? 0.6 : 1;
          const how = { premultiplyAlpha: "premultiply", resizeWidth: Math.round(it.img.naturalWidth * k), resizeHeight: Math.round(it.img.naturalHeight * k), resizeQuality: "medium" };
          return createImageBitmap(it.img, how).catch(() => null);
        })
        .then((bits) => { it.bits = bits; it.ok = true; })
        .catch(() => { it.ok = false; });
      return it;
    },
    /* true when all of them are here, null while they are on their way, false when one cannot be had */
    here(names) {
      const all = names.map((n) => Paint.fetch(n).ok);
      return all.includes(false) ? false : all.includes(null) ? null : true;
    },
    drop(names) { names.forEach((n) => { const it = paintings.get(n); if (it && it.bits) it.bits.close(); paintings.delete(n); }); },
  });

  /* ---------- the stage ---------- */
  const PRINTED = { pop: 1, flat_: 1, labyrinth: 1, phantom: 1, sky: 1, board: 1, field: 1, static_: 1, fog: 1, speed: 1, fire: 0.55, circle: 0.5, wings: 0.45, hall: 0.5, sun: 0.2 };
  const MAX = 9000;
  const STRIDE = 16; // floats per sprite

  class Stage {
    constructor(canvas, { bloom = 0.9, scale = 1, idle = null } = {}) {
      this.canvas = canvas;
      this.bloom = bloom;
      this.want = scale;
      this.scale = scale;
      this.idle = idle;
      this.worlds = [];
      this.sprites = [];
      this.text = null; // the words that are being played with
      this.also = []; // and what plays beside them
      this.tick = null;
      this.waves = [];
      this.split = 0;
      this.flat = 0;
      this.grey = 0;
      this.dim = 1;
      this.sx = this.sy = 0;
      this.programs = new Map();
      this.layers = new Map(); // painted layers on the graphics card
      this.raf = 0;
      this.last = 0;
      this.slow = 0;
      this.w = this.h = 0;
      this.pointer = [0, 0];
      const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
      this.gl = gl;
      if (!gl) return;
      this.lost = false;
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; this.stop(); });
      canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.programs.clear(); this.layers.clear(); this.targets = null; this.build(); });
      this.build();
    }

    build() {
      const gl = this.gl;
      this.half = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
      gl.getExtension("OES_texture_float_linear");
      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      this.full = gl.createVertexArray();
      gl.bindVertexArray(this.full);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      // sprites: one square, drawn many times
      this.data = new Float32Array(MAX * STRIDE);
      this.inst = gl.createBuffer();
      this.spriteVao = gl.createVertexArray();
      gl.bindVertexArray(this.spriteVao);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
        gl.vertexAttribDivisor(i + 1, 1);
      }
      gl.bindVertexArray(null);
      this.sheetTex = this.texture();
      sheet = sheet || new Sheet();
      this.seen = -1;
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
    }

    texture(filter) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    program(key, vs, fs) {
      if (this.programs.has(key)) return this.programs.get(key);
      const gl = this.gl;
      const p = gl.createProgram();
      const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return s;
      });
      ["q", "a0", "a1", "a2", "a3"].forEach((n, i) => gl.bindAttribLocation(p, i, n));
      if (key === "words") ["q", "rect", "rnd", "grp"].forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p);
      const out = { p, parts, key, at: null, ok: null };
      this.programs.set(key, out);
      return out;
    }
    /* Linked and usable? Asked only when it is first drawn, so compiling can happen off the main thread. */
    use(prog) {
      const gl = this.gl;
      if (prog.ok === null) {
        prog.ok = gl.getProgramParameter(prog.p, gl.LINK_STATUS);
        if (!prog.ok) console.warn("stage:", prog.key, prog.parts.map((s) => gl.getShaderInfoLog(s)).join("\n"));
        prog.at = {};
        if (prog.ok) {
          const n = gl.getProgramParameter(prog.p, gl.ACTIVE_UNIFORMS);
          for (let i = 0; i < n; i++) {
            const name = gl.getActiveUniform(prog.p, i).name.replace("[0]", "");
            prog.at[name] = gl.getUniformLocation(prog.p, name);
          }
        }
      }
      if (prog.ok) gl.useProgram(prog.p);
      return prog.ok;
    }
    warm(names) {
      if (!this.gl || this.lost) return;
      names.forEach((n) => window.WORLDS && window.WORLDS[n] && this.program(`w:${n}`, QUAD, WORLD_HEAD + window.WORLDS[n] + WORLD_FOOT));
      names.forEach((n) => Paint.of(n).forEach(Paint.fetch));
    }
    /* A painted layer as a texture; made when it is first drawn. */
    layer(name) {
      if (this.layers.has(name)) return this.layers.get(name);
      const it = Paint.fetch(name);
      if (!it.ok) return null;
      const gl = this.gl;
      const tex = this.texture(gl.LINEAR_MIPMAP_LINEAR);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, it.bits || it.img); } catch { it.ok = false; gl.deleteTexture(tex); return null; } // a page opened as a file may not do this
      gl.generateMipmap(gl.TEXTURE_2D);
      if (it.bits) { it.bits.close(); it.bits = null; }
      this.layers.set(name, tex);
      return tex;
    }
    /* Puts the world's layers where its shader looks for them: L0, L1, … and Q0, Q1, … */
    hang(w) {
      const u = w.prog.at;
      const gl = this.gl;
      const names = Paint.of(w.name, w.s[0]);
      const all = names.map((name) => this.layer(name)); // first all of them: making one uses the place of the last
      names.forEach((name, i) => {
        if (u[`L${i}`] === undefined) return;
        gl.activeTexture(gl.TEXTURE1 + i);
        gl.bindTexture(gl.TEXTURE_2D, all[i] || this.sheetTex); // while a picture is on its way: with none at all, nothing would be drawn
        gl.uniform1i(u[`L${i}`], 1 + i);
        gl.uniform4fv(u[`Q${i}`], window.ART[name]);
      });
    }
    /* Lets go of every painted layer that is not on, not in `keep` and not in the stage's own `keeps`. */
    tidy(all = false, keep = []) {
      const on = new Set(all ? [] : [...keep, ...(this.keeps || []), ...this.worlds.flatMap((w) => Paint.of(w.name))]);
      const old = [...this.layers.keys()].filter((n) => !on.has(n));
      old.forEach((n) => { this.gl.deleteTexture(this.layers.get(n)); this.layers.delete(n); });
      Paint.drop(old);
    }

    resize() {
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (!w || !h) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
      const W = Math.max(2, Math.round(w * dpr));
      const H = Math.max(2, Math.round(h * dpr));
      this.w = w;
      this.h = h;
      if (this.canvas.width === W && this.canvas.height === H && this.targets) return true;
      this.canvas.width = W;
      this.canvas.height = H;
      const gl = this.gl;
      if (this.targets) this.targets.forEach((t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); });
      const make = (tw, th) => {
        const tex = this.texture();
        if (this.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fb, w: tw, h: th };
      };
      this.targets = [make(W, H)];
      const base = Math.min(1, 900 / H); // the glow is the same size on every screen
      for (let i = 0, d = 2 / base; i < 5; i++, d *= 2) this.targets.push(make(Math.max(2, Math.round(W / d)), Math.max(2, Math.round(H / d))));
      return true;
    }

    /* ---------- what can be put on it ---------- */
    toP(x, y) { return [(x / this.w - 0.5) * (this.w / this.h), 0.5 - y / this.h]; }

    /* A scene. `ms` long; `rest` is how bright it stays afterwards, for `stay` ms, so words can be read over it. */
    world(name, { ms = 3000, fadeIn = 260, fadeOut = 900, rest = 0, stay = 0, peak = 1, a = "#ffffff", b = "#888888", c = "#000000", at = null, s = [0, 0, 0, 0], k = null, delay = 0, speed = 1, ease = "lin" } = {}) {
      if (!this.gl || this.lost || !window.WORLDS || !window.WORLDS[name]) return null;
      const w = { name, prog: this.program(`w:${name}`, QUAD, WORLD_HEAD + window.WORLDS[name] + WORLD_FOOT), t: -delay / 1000, ms, fadeIn, fadeOut, rest, stay, peak, A: hex(a), B: hex(b), C: hex(c), at, s, k: k || ((x) => EASE[ease](clamp(x))), speed, gone: 0, seed: Math.random() * 40 };
      this.worlds.push(w);
      this.start();
      return w;
    }
    envelope(w) {
      const t = w.t * 1000;
      if (t < 0) return 0;
      let e = w.peak * smooth(t / Math.max(1, w.fadeIn));
      if (t > w.ms) {
        const back = smooth((t - w.ms) / w.fadeOut);
        e = w.peak * (1 - back) + w.rest * back;
        if (w.rest && t > w.ms + w.fadeOut + w.stay) e = w.rest * (1 - smooth((t - w.ms - w.fadeOut - w.stay) / 1600));
      }
      if (w.gone) e *= 1 - smooth((performance.now() - w.gone) / w.goneMs);
      return e;
    }
    /* Everything that is on fades within `ms`. */
    clear(ms = 400) {
      const now = performance.now();
      this.worlds.forEach((w) => { if (!w.gone) { w.gone = now; w.goneMs = ms; } });
      this.sprites.forEach((s) => { if (s.age < s.life - ms / 1000) s.life = Math.max(s.age, 0) + ms / 1000; });
      this.sprites = this.sprites.filter((s) => s.age >= 0);
      this.queue = [];
    }

    /* Sprites. Numbers may be [from, to]; a colour, a list of colours. `over` spreads them in time. */
    emit(o) {
      if (!this.gl || this.lost) return;
      const list = Array.isArray(o.s) ? o.s : [o.s || "dot"];
      const cells = list.map((n) => sheet.cell(n));
      const cols = (Array.isArray(o.c) && typeof o.c[0] !== "number" ? o.c : [o.c || "#ffffff"]).map(hex);
      const room = Math.min(o.n || 1, MAX - this.sprites.length);
      for (let i = 0; i < room; i++) {
        const c = cols[(Math.random() * cols.length) | 0];
        const spot = o.at ? (typeof o.at === "function" ? o.at(i, room) : o.at) : [[0, this.w], [0, this.h]];
        const dir = (val(o.dir, 0) * Math.PI) / 180;
        const v = val(o.v, 0);
        const size = val(o.size, 20);
        const life = val(o.life, 1500) / 1000;
        const d = o.depth ? rnd(0.45, 1.5) : 1; // near ones are larger and faster
        const p = {
          x: val(spot[0]), y: val(spot[1]), vx: (Math.cos(dir) * v + val(o.vx, 0)) * d, vy: (Math.sin(dir) * v + val(o.vy, 0)) * d,
          g: val(o.g, 0), drag: val(o.drag, 0), rot: (val(o.rot, 0) * Math.PI) / 180, vr: (val(o.spin, 0) * Math.PI) / 180,
          size: size * d, end: o.end === undefined ? 1 : val(o.end, 1), wide: val(o.wide, 1), along: o.along || 0,
          cell: cells[(Math.random() * cells.length) | 0], r: c[0], gr: c[1], b: c[2], a: val(o.a, 1), add: o.add === undefined ? 1 : o.add,
          age: -(val(o.delay, 0) + (o.over ? (o.even ? (i / room) * o.over : Math.random() * o.over) : 0)) / 1000, life,
          fin: (o.fin === undefined ? 0.15 : o.fin) * life, fout: (o.fout === undefined ? 0.4 : o.fout) * life,
          sway: val(o.sway, 0), sf: val(o.swayF, 1.2), flap: val(o.flap, 0), twinkle: val(o.twinkle, 0), ph: Math.random() * 6.28, turb: val(o.turb, 0),
          soft: o.depth && d > 1.35 ? 2.2 : d < 0.6 ? 1 : 0, tx: null, blade: o.blade || 0, bounce: o.bounce || 0, orbit: o.orbit || null, hit: o.hit || null,
        };
        if (o.toward) { const a = Math.atan2(o.toward[1] - p.y, o.toward[0] - p.x); p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; }
        if (o.from) { const a = Math.atan2(p.y - o.from[1], p.x - o.from[0]); p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; }
        this.sprites.push(p);
      }
      this.start();
    }

    /* A straight stroke from one place to another: a beam, a thread, one leg of a lightning bolt. */
    stroke(a, b, { w = 24, c = "#ffffff", ms = 300, s = "bar", delay = 0, end = 0.2, fin = 0.04, fout = 0.6, alpha = 1, add = 1, blade = 0 } = {}) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.emit({ s, c, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rot: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, size: w, wide: (len / w) * 1.02, keep: 1, life: ms, delay, end, fin, fout, a: alpha, add, blade: blade || 0.02 });
    }

    /* Points on the ink of a word: where `n` sprites should stand to write it. */
    ink(text, { size = 300, n = 700, font = `900 100px "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif`, x = this.w / 2, y = this.h / 2 } = {}) {
      const c = document.createElement("canvas");
      const k = 100;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.font = font;
      const wide = Math.max(40, Math.ceil(ctx.measureText(text).width) + 20);
      c.width = wide;
      c.height = 140;
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.fillText(text, wide / 2, 72);
      const px = ctx.getImageData(0, 0, wide, 140).data;
      const on = [];
      for (let j = 0; j < 140; j++) for (let i = 0; i < wide; i++) if (px[(j * wide + i) * 4 + 3] > 120) on.push([i, j]);
      if (!on.length) return [];
      const f = size / k;
      return Array.from({ length: n }, () => {
        const [i, j] = on[(Math.random() * on.length) | 0];
        return [x + (i + Math.random() - wide / 2) * f, y + (j + Math.random() - 72) * f];
      });
    }
    /* Sprites that gather into a word, hold it, and let go. */
    form(text, { n = 700, size = 300, x, y, s = "dot", c = "#ffffff", px = [5, 12], gather = 1100, hold = 900, release = 1200, add = 1, from = null, burst = 260, font, flap = 0, delay = 0, g = 0 } = {}) {
      if (!this.gl || this.lost) return;
      const pts = this.ink(text, { size, n, x, y, font });
      const cols = (Array.isArray(c) ? c : [c]).map(hex);
      const cells = (Array.isArray(s) ? s : [s]).map((q) => sheet.cell(q));
      pts.forEach(([tx, ty]) => {
        if (this.sprites.length >= MAX) return;
        const col = cols[(Math.random() * cols.length) | 0];
        const at = from ? [val(from[0]), val(from[1])] : [rnd(-0.1, 1.1) * this.w, rnd(-0.1, 1.1) * this.h];
        const late = rnd(0, gather * 0.35);
        this.sprites.push({
          x: at[0], y: at[1], vx: rnd(-60, 60), vy: rnd(-60, 60), g: 0, drag: 0, rot: rnd(0, 6.28), vr: rnd(-1.5, 1.5), size: val(px), end: 1, wide: 1, along: 0, cell: cells[(Math.random() * cells.length) | 0],
          r: col[0], gr: col[1], b: col[2], a: 1, add, age: -delay / 1000, life: (gather + hold + release) / 1000, fin: 0.2, fout: (release / 1000) * 0.9, sway: 0, sf: 1, flap, twinkle: 0.35, ph: rnd(0, 6.28), turb: 0, soft: 0,
          tx, ty, x0: at[0], y0: at[1], t0: late / 1000, t1: gather / 1000, t2: (gather + hold) / 1000, burst, fg: g, bend: rnd(-140, 140),
        });
      });
      this.start();
    }

    /* A wave through everything on this stage. `power` in screen heights; negative pulls in. */
    wave(x, y, { power = 0.05, ms = 900, reach = 1.4, delay = 0 } = {}) {
      this.waves.push({ x, y, power, ms, reach, t: -delay });
      if (this.waves.length > 3) this.waves.shift();
      this.start();
    }
    jolt(px = 10, ms = 420) { this.shaking = { px, ms, t: 0 }; this.start(); }
    tear(amount = 0.02, ms = 400) { this.tearing = { amount, ms, t: 0 }; this.start(); }

    /* ---------- the page's words as material ---------- */
    capture(els, grain, skip) {
      const box = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const c = document.createElement("canvas");
      c.width = Math.round(this.w * dpr);
      c.height = Math.round(this.h * dpr);
      const ctx = c.getContext("2d", { willReadFrequently: grain !== "char" });
      ctx.scale(dpr, dpr);
      ctx.textBaseline = "alphabetic";
      const chars = [];
      const range = document.createRange();
      const segs = typeof Intl !== "undefined" && Intl.Segmenter ? null : null;
      void segs;
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.bottom < box.top || r.top > box.bottom || !r.width) continue;
        const o = Number(getComputedStyle(el).opacity);
        if (o < 0.06 || (skip && skip(el))) continue;
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walk.nextNode())) {
          const st = getComputedStyle(node.parentElement);
          const up = st.textTransform === "uppercase";
          ctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
          ctx.fillStyle = st.webkitTextFillColor && st.webkitTextFillColor !== "rgba(0, 0, 0, 0)" ? st.webkitTextFillColor : st.color;
          ctx.globalAlpha = o;
          const m = ctx.measureText("Mg");
          const text = node.data;
          for (let i = 0; i < text.length; i++) {
            const code = text.codePointAt(i);
            const step = code > 0xffff ? 2 : 1;
            const ch = text.slice(i, i + step);
            if (ch.trim()) {
              range.setStart(node, i);
              range.setEnd(node, i + step);
              const q = range.getBoundingClientRect();
              if (q.width && q.bottom > box.top && q.top < box.bottom) {
                const x = q.left - box.left;
                const y = q.top - box.top;
                const lift = (q.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
                ctx.fillText(up ? ch.toUpperCase() : ch, x, y + lift);
                chars.push([x + q.width / 2, y + q.height / 2, q.width * 1.06 + 2, q.height]);
              }
            }
            i += step - 1;
          }
        }
      }
      let pieces = chars;
      if (grain !== "char" && chars.length) {
        // squares of `grain` pixels, only where there is ink
        const g = grain;
        const cols = Math.ceil(this.w / g);
        const rows = Math.ceil(this.h / g);
        const small = document.createElement("canvas");
        small.width = cols;
        small.height = rows;
        const sc = small.getContext("2d", { willReadFrequently: true });
        sc.imageSmoothingQuality = "medium";
        sc.drawImage(c, 0, 0, c.width, c.height, 0, 0, (this.w / g), (this.h / g));
        const px = sc.getImageData(0, 0, cols, rows).data;
        pieces = [];
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (px[(j * cols + i) * 4 + 3] > 6) pieces.push([(i + 0.5) * g, (j + 0.5) * g, g, g]);
      }
      return { c, pieces: pieces.slice(0, 26000) };
    }
    /* Play something on the words of `els`. `out` ms to go, `hold` ms away, `back` ms to return. */
    words(els, { mode = "burst", grain = 5, out = 900, hold = 300, back = 700, at = null, set = [0, 0, 0, 0], hot = "#ffb056", tint = null, ease = "lin", easeBack = "io", line = 0, backMode = null, skip = null, amp = 1, onHide = null, onShow = null, beside = false, shot = null } = {}) {
      if (!this.gl || this.lost || !this.resize()) return false;
      if (!beside) this.wordsDone();
      shot = shot || this.capture(els, grain, skip);
      if (!shot.pieces.length) return false;
      const gl = this.gl;
      const n = shot.pieces.length;
      const arr = new Float32Array(n * 10);
      // glass: the pieces of one splinter share a middle
      const seeds = mode === "shatter" ? Array.from({ length: 46 }, () => [rnd(0, this.w), rnd(0, this.h)]) : null;
      shot.pieces.forEach((p, i) => {
        let gx = p[0], gy = p[1];
        if (seeds) { let best = 1e12; for (const s of seeds) { const d = (s[0] - p[0]) ** 2 * 0.5 + (s[1] - p[1]) ** 2; if (d < best) { best = d; gx = s[0]; gy = s[1]; } } }
        arr.set([p[0], p[1], p[2], p[3], Math.random(), Math.random(), Math.random(), Math.random(), gx, gy], i * 10);
      });
      const vao = gl.createVertexArray();
      const buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([i, size, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, off); gl.vertexAttribDivisor(i, 1); });
      gl.bindVertexArray(null);
      const tex = this.texture();
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shot.c);
      const MODES = { burst: 1, ash: 2, drop: 3, swallow: 4, cut: 5, wave: 6, shatter: 7, melt: 8, float: 9, wing: 10, turn: 11, apart: 12, signal: 13, through: 14, toy: 15, up: 16, stars: 17 };
      const play = { vao, buf, tex, n, area: shot.area || [0, 0, 0, 0], mode: MODES[mode], backMode: MODES[backMode] || MODES[mode], out, hold, back, t: 0, at: at || [this.w / 2, this.h / 2], set: [0, 1, 2, 3].map((i) => set[i] || 0), hot: hex(hot), tint, ease, easeBack, line, amp, onShow, k: null };
      if (beside) this.also.push(play);
      else this.text = play;
      if (onHide) onHide();
      this.start();
      return play;
    }
    /* A picture as a grid of tiles, ready for words(null, { shot }). `r` is where it stands on the stage. */
    picture(img, r, tile = 22) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const c = document.createElement("canvas");
      c.width = Math.max(2, Math.round(r.width * dpr));
      c.height = Math.max(2, Math.round(r.height * dpr));
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      const k = Math.max(c.width / iw, c.height / ih); // as object-fit: cover does
      c.getContext("2d").drawImage(img, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k);
      const cols = Math.max(1, Math.round(r.width / tile));
      const rows = Math.max(1, Math.round(r.height / tile));
      const w = r.width / cols, h = r.height / rows;
      const pieces = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) pieces.push([r.left + (i + 0.5) * w, r.top + (j + 0.5) * h, w + 0.6, h + 0.6]);
      return { c, pieces, area: [r.left, r.top, r.width, r.height] };
    }
    wordsDone(one) {
      if (one && one !== this.text) {
        if (!this.also.includes(one)) return;
        this.also = this.also.filter((t) => t !== one);
        return this.free(one);
      }
      const t = this.text;
      if (!t) return;
      this.text = null;
      this.free(t);
    }
    free(t) {
      const gl = this.gl;
      gl.deleteVertexArray(t.vao);
      gl.deleteBuffer(t.buf);
      gl.deleteTexture(t.tex);
      if (t.onShow) t.onShow();
    }

    /* ---------- the loop ---------- */
    start() {
      if (this.raf || this.inside || !this.gl || this.lost) return; // inside a frame: it asks for the next one itself
      this.last = 0;
      this.raf = requestAnimationFrame((n) => this.frame(n));
    }
    stop() {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.worlds = [];
      this.sprites = [];
      this.waves = [];
      this.wordsDone();
      this.also.slice().forEach((t) => this.wordsDone(t));
      this.shaking = this.tearing = null;
      if (this.gl && !this.lost) {
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
        this.gl.clearColor(0, 0, 0, 0);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);
      }
    }
    /* only a picture that stands still, and it is on the canvas already */
    get stands() { return this.worlds.length && this.worlds.every((w) => w.hold && (w.shown = (w.shown || 0) + 1) > 3) && !(this.sprites.length || this.text || this.also.length || this.waves.length || this.shaking || this.tearing); }
    get busy() { return this.worlds.length || this.sprites.length || this.text || this.also.length || this.waves.length || this.shaking || this.tearing; }

    frame(now) {
      this.raf = 0;
      this.inside = true;
      const gap = this.last ? now - this.last : 16;
      this.last = now;
      // a slow graphics card gives up pixels, not frames
      if (gap < 250) {
        this.slow = this.slow * 0.9 + gap * 0.1;
        if (this.slow > 30 && this.scale > 0.34 && now - (this.changed || 0) > 500) { this.scale = Math.max(0.34, this.scale * 0.8); this.changed = now; this.slow = 20; }
        else if (this.slow < 13 && this.scale < this.want && now - (this.changed || 0) > 4000) { this.scale = Math.min(this.want, this.scale * 1.12); this.changed = now; }
      }
      // half the pictures are enough for something that only drifts
      this.owed = (this.owed || 0) + Math.min(0.25, gap / 1000);
      if (!this.calm || !(this.odd = !this.odd)) {
        const real = this.owed;
        const by = Math.min(0.05, real);
        this.owed = 0;
        try {
          if (this.tick) this.tick(by);
          if (this.resize()) {
            this.step(by, real);
            this.draw();
          }
        } finally {
          this.inside = false;
        }
      }
      this.inside = false;
      if (this.stands) return;
      if (this.busy) this.raf = requestAnimationFrame((n) => this.frame(n));
      else {
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
        this.gl.clearColor(0, 0, 0, 0);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        if (this.idle) this.idle();
      }
    }

    /* `real` is the time that went by: words keep to it, so that a slow machine does not hold them back. */
    step(dt, real = dt) {
      this.worlds.forEach((w) => (w.t += w.hold ? 0 : dt)); // `hold`: a still picture
      this.worlds = this.worlds.filter((w) => {
        if (w.gone && performance.now() - w.gone > w.goneMs) return false;
        const end = w.ms + w.fadeOut + (w.rest ? w.stay + 1600 : 0);
        return w.t * 1000 < end;
      });
      const alive = [];
      for (const s of this.sprites) {
        s.age += dt;
        if (s.age >= s.life) continue;
        alive.push(s);
        if (s.age < 0) continue;
        if (s.tx !== null) {
          if (s.age < s.t2) {
            const q = smooth((s.age - s.t0) / (s.t1 - s.t0));
            const arc = Math.sin(q * Math.PI) * s.bend;
            const dx = s.tx - s.x0;
            const dy = s.ty - s.y0;
            const len = Math.hypot(dx, dy) + 1;
            s.x = s.x0 + dx * q - (dy / len) * arc + (q === 1 ? Math.sin(s.age * 3 + s.ph) * 1.2 : 0);
            s.y = s.y0 + dy * q + (dx / len) * arc + (q === 1 ? Math.cos(s.age * 2.6 + s.ph) * 1.2 : 0);
            s.vx = s.vy = 0;
          } else {
            if (!s.let) { s.let = true; const a = Math.random() * 6.28; const v = rnd(0.2, 1) * s.burst; s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v; }
            s.vy += s.fg * dt;
            s.vx *= 1 - 1.4 * dt;
            s.vy *= 1 - 1.4 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
          }
        } else {
          s.vy += s.g * dt;
          if (s.drag) { const f = Math.exp(-s.drag * dt); s.vx *= f; s.vy *= f; }
          if (s.turb) { s.vx += Math.sin(s.y * 0.011 + s.age * 1.7 + s.ph) * s.turb * dt; s.vy += Math.cos(s.x * 0.013 + s.age * 1.3 + s.ph * 2) * s.turb * dt; }
          if (s.orbit) { const dx = s.orbit[0] - s.x, dy = s.orbit[1] - s.y, l = Math.hypot(dx, dy) + 20; s.vx += ((dx / l) * s.orbit[2] - (dy / l) * s.orbit[3]) * dt; s.vy += ((dy / l) * s.orbit[2] + (dx / l) * s.orbit[3]) * dt; }
          s.x += s.vx * dt + (s.sway ? Math.cos(s.age * s.sf * 3 + s.ph) * s.sway * dt : 0);
          s.y += s.vy * dt;
          if (s.bounce && s.y > this.h - 10 && s.vy > 0) { s.y = this.h - 10; s.vy *= -s.bounce; s.vx *= 0.8; s.vr *= 0.6; }
        }
        s.rot += s.vr * dt;
      }
      this.sprites = alive;
      this.waves.forEach((w) => (w.t += dt * 1000));
      this.waves = this.waves.filter((w) => w.t < w.ms);
      ["shaking", "tearing"].forEach((n) => { const s = this[n]; if (s) { s.t += dt * 1000; if (s.t > s.ms) this[n] = null; } });
      [this.text, ...this.also].forEach((x) => {
        if (!x) return;
        x.t += real * 1000;
        if (x.t > x.out + x.hold + x.back) this.wordsDone(x);
      });
    }

    draw() {
      const gl = this.gl;
      const [scene, ...glow] = this.targets;
      gl.viewport(0, 0, scene.w, scene.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // worlds
      gl.bindVertexArray(this.full);
      for (const w of this.worlds) {
        const e = this.envelope(w);
        if (e <= 0.002 || !this.use(w.prog)) continue;
        const u = w.prog.at;
        const at = w.at ? this.toP(w.at[0], w.at[1]) : [0, 0];
        gl.uniform2f(u.R, scene.w, scene.h);
        gl.uniform1f(u.T, w.t * w.speed + (w.s[3] === -1 ? w.seed : 0));
        gl.uniform1f(u.K, w.k((w.t * 1000) / w.ms, w.t));
        gl.uniform1f(u.E, e);
        gl.uniform3fv(u.A, w.A);
        gl.uniform3fv(u.B, w.B);
        gl.uniform3fv(u.C, w.C);
        gl.uniform2fv(u.P, at);
        gl.uniform2fv(u.M, this.pointer);
        gl.uniform4fv(u.S, w.s);
        this.hang(w);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // printed scenes (paper, comics, daylight) are bright already: they hardly glow
      this.flat = this.worlds.reduce((m, w) => (PRINTED[w.name] || w.print ? Math.max(m, (w.print || PRINTED[w.name]) * this.envelope(w) * (w.t > 0 ? 1 : 0)) : m), 0);
      this.drawWords();
      this.drawSprites();
      this.finish(scene, glow);
    }

    drawSprites() {
      const gl = this.gl;
      const d = this.data;
      let n = 0;
      for (const s of this.sprites) {
        if (s.age < 0 || n >= MAX) continue;
        let a = s.a;
        if (s.age < s.fin) a *= s.age / s.fin;
        const left = s.life - s.age;
        if (left < s.fout) a *= left / s.fout;
        if (s.twinkle) a *= 1 - s.twinkle * (0.5 + 0.5 * Math.sin(s.age * 9 + s.ph));
        if (a <= 0.004) continue;
        let size = s.size * (1 + (s.end - 1) * (s.age / s.life));
        let long = s.size * s.wide;
        if (s.blade) { // a cut: there at once in full length, then only thinner
          const q = s.age / s.life;
          long *= 1 - (1 - Math.min(1, q / s.blade)) ** 3;
          size = s.size * (q < s.blade ? 1 : (1 - (q - s.blade) / (1 - s.blade)) ** 1.6);
        }
        const o = n * STRIDE;
        const speed = s.along ? Math.hypot(s.vx, s.vy) : 0;
        d[o] = s.x;
        d[o + 1] = s.y;
        d[o + 2] = s.along ? Math.atan2(s.vy, s.vx) : s.rot;
        d[o + 3] = s.cell;
        d[o + 4] = s.along ? size + speed * s.along : s.blade ? long : size * s.wide * (s.flap ? 0.18 + 0.82 * Math.abs(Math.sin(s.age * s.flap + s.ph)) : 1);
        d[o + 5] = size;
        d[o + 6] = s.add;
        d[o + 7] = s.soft;
        d[o + 8] = s.r;
        d[o + 9] = s.gr;
        d[o + 10] = s.b;
        d[o + 11] = a;
        n++;
      }
      if (!n) return;
      const prog = this.program("sprites", SPRITE_VERT, SPRITE_FRAG);
      if (!this.use(prog)) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sheetTex);
      if (sheet.dirty || this.seen !== sheet.next) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        this.seen = sheet.next;
        sheet.dirty = Stage.all.some((s) => s !== this && s.seen !== sheet.next);
      }
      gl.uniform2f(prog.at.V, this.w, this.h);
      gl.bindVertexArray(this.spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * STRIDE));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      this.count = n;
    }

    drawWords() {
      if (this.text) this.drawPieces(this.text);
      this.also.forEach((x) => this.drawPieces(x));
    }
    drawPieces(x) {
      const gl = this.gl;
      const prog = this.program("words", WORDS_VERT, WORDS_FRAG);
      if (!this.use(prog)) return this.wordsDone(x);
      let k = 0;
      let mode = x.mode;
      if (x.k !== null) k = x.k;
      else if (x.t < x.out) k = EASE[x.ease](x.t / x.out);
      else if (x.t < x.out + x.hold) k = 1;
      else { k = 1 - EASE[x.easeBack](clamp((x.t - x.out - x.hold) / x.back)); mode = x.backMode; }
      const u = prog.at;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, x.tex);
      gl.uniform2f(u.V, this.w, this.h);
      gl.uniform4f(u.U, x.area[0], x.area[1], x.area[2] || this.w, x.area[3] || this.h);
      gl.uniform2fv(u.F, x.at);
      gl.uniform1f(u.k, k * x.amp);
      gl.uniform1f(u.t, x.t / 1000);
      gl.uniform4fv(u.D, x.set);
      gl.uniform1i(u.mode, mode);
      gl.uniform3fv(u.hot, x.hot);
      gl.uniform1f(u.line, x.line);
      const tint = x.tint ? hex(x.tint) : [1, 1, 1];
      gl.uniform4f(u.tint, tint[0], tint[1], tint[2], x.tint ? clamp(k * 1.5) * 0.85 : 0);
      gl.bindVertexArray(x.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, x.n);
    }

    finish(scene, glow) {
      const gl = this.gl;
      gl.bindVertexArray(this.full);
      gl.activeTexture(gl.TEXTURE0);
      let lit = this.bloom > 0;
      if (lit) {
        const down = this.program("copy", QUAD, COPY);
        const up = this.program("grow", QUAD, GROW);
        lit = this.use(down);
        if (lit) {
          gl.disable(gl.BLEND);
          let from = scene;
          glow.forEach((t, i) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
            gl.viewport(0, 0, t.w, t.h);
            gl.bindTexture(gl.TEXTURE_2D, from.tex);
            gl.uniform2f(down.at.d, 0.5 / t.w, 0.5 / t.h);
            gl.uniform1f(down.at.cut, i ? -1 : 0.55);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            from = t;
          });
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          if (this.use(up)) {
            for (let i = glow.length - 1; i > 0; i--) {
              const t = glow[i - 1];
              gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
              gl.viewport(0, 0, t.w, t.h);
              gl.bindTexture(gl.TEXTURE_2D, glow[i].tex);
              gl.uniform2f(up.at.d, 1 / glow[i].w, 1 / glow[i].h);
              gl.uniform1f(up.at.g, 0.85);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
          }
        }
      }
      const last = this.program("last", QUAD, LAST);
      if (!this.use(last)) return;
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, scene.w, scene.h);
      let dx = 0;
      let dy = 0;
      if (this.shaking) {
        const q = (1 - this.shaking.t / this.shaking.ms) ** 2 * this.shaking.px * (scene.h / this.h);
        dx = Math.round(rnd(-q, q));
        dy = Math.round(rnd(-q, q));
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.viewport(dx - q, dy - q, scene.w + q * 2, scene.h + q * 2);
      }
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, glow[0].tex);
      const u = last.at;
      gl.uniform1i(u.tex, 0);
      gl.uniform1i(u.glow, 1);
      gl.uniform2f(u.R, scene.w, scene.h);
      gl.uniform1f(u.bloom, lit ? this.bloom * (1 - 0.88 * this.flat) : 0);
      gl.uniform1f(u.split, this.split + (this.tearing ? this.tearing.amount * (1 - this.tearing.t / this.tearing.ms) : 0));
      gl.uniform1f(u.grey, this.grey);
      gl.uniform1f(u.dim, this.dim);
      const W = new Float32Array(12);
      this.waves.forEach((w, i) => {
        if (w.t < 0) return;
        const q = w.t / w.ms;
        W.set([w.x / this.w, 1 - w.y / this.h, w.power < 0 ? w.reach * (1 - q) : w.reach * EASE.out(q), w.power * (1 - q)], i * 4);
      });
      gl.uniform4fv(u.W, W);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND);
    }
  }
  Stage.all = [];
  Stage.make = (canvas, opts) => {
    if (!Stage.ok) return null;
    const s = new Stage(canvas, opts);
    if (!s.gl) return null;
    Stage.all.push(s);
    return s;
  };
  Stage.ok = (() => {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return false;
      const x = gl.getExtension("WEBGL_lose_context");
      if (x) x.loseContext();
      return true;
    } catch (e) { return false; }
  })();
  Stage.ease = EASE;
  window.Stage = Stage;
})();
