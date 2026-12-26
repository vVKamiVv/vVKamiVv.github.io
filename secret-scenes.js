/* ==========================================================================
   secret-scenes.js: the drawn scenes of the page's secrets (secrets.js plays them).

   A scene is a row of cuts. What stands still in a cut is painted (art/*.webp, listed in art-index.js);
   what moves is drawn here in GLSL on top of it and between its layers: fire, water, rain, light,
   petals, a pencil that writes. stage.js puts the two together.

     vec3 pic(vec2 p)      p is centred, y up, one unit is the height of the window
     T, K                  seconds since the cut; how far it has gone, 0 to 1
     S                     settings of the cut, M where the pointer leans
     view(p)               every window shape sees the same picture, 2.5 wide and 1.8 high at the most
     L0 … L7, Q0 … Q7      the painted layers of the cut and where each one lies in the picture
     back / wide / lay     a layer that fills everything, one that only runs on sideways, one that ends
     part                  one drawing out of a sheet with several
     over(c, layer)        lays it on
   The lines are written over the lowest quarter: what matters stays above it.
   ========================================================================== */
(function () {
  "use strict";
  if (!window.WORLDS) return;

  const INK = /* glsl */ `
  uniform sampler2D L0, L1, L2, L3, L4, L5, L6, L7; uniform vec4 Q0, Q1, Q2, Q3, Q4, Q5, Q6, Q7;
  float Z = 1.;
  float sat(float x) { return clamp(x, 0., 1.); }
  vec3 H(int h) { return vec3(float((h >> 16) & 255), float((h >> 8) & 255), float(h & 255)) / 255.; }
  float tw() { return floor(T * 12.); }
  float W() { return R.x / R.y * .5; }
  vec2 view(vec2 p) { float w = W(); Z = w < .42 ? .42 / w : w > 1.25 ? max(1.25 / w, .8) : 1.; return p * Z; }
  /* a tall window: 1, a wide one: 0 */
  float tall() { return smoothstep(.72, .5, W()); }
  float edge() { return min(W() * Z, 1.25); }
  float cE(float d) { float e = px() * Z; return smoothstep(e, -e, d); }
  float ov(float v, float e, float s) { return smoothstep(e - s, e + s, v); }
  float rise(float a, float b) { float x = sat((T - a) / (b - a)); return 1. - pow(1. - x, 3.); }
  float pop(float a, float b) { float x = sat((T - a) / (b - a)) - 1.; return 1. + 2.7 * x * x * x + 1.7 * x * x; }
  vec2 tu(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c + p.y * s, p.y * c - p.x * s); }
  vec2 kick(float at, float power) { float t = T - at; if (t < 0. || t > .45) return vec2(0.); float n = floor(t * 24.), a = power * pow(1. - t / .45, 2.); return vec2((mod(n, 2.) * 2. - 1.) * a, (h11(n) - .5) * a * 1.6); }

  /* ---------- painted layers ---------- */
  float turn(float x, float a, float b) { float w = b - a, m = mod(x - a, 2. * w); return a + (m > w ? 2. * w - m : m); }
  /* k: how much larger than painted it is shown */
  vec4 tex(sampler2D t, vec4 q, vec2 p, float k) { vec2 s = q.yw - q.xz; float l = log2(max(float(textureSize(t, 0).y) / s.y * Z / (R.y * k), 1.)); return textureLod(t, vec2((p.x - q.x) / s.x, (q.w - p.y) / s.y), max(l - .25, 0.)); }
  vec3 back(sampler2D t, vec4 q, vec2 p) { return tex(t, q, vec2(turn(p.x, q.x, q.y), turn(p.y, q.z, q.w)), 1.).rgb; }
  vec4 wide(sampler2D t, vec4 q, vec2 p) { if (p.y > q.w) return vec4(0.); if (p.y < q.z) p.y = 2. * q.z - p.y; return tex(t, q, vec2(turn(p.x, q.x, q.y), p.y), 1.); }
  vec4 lay(sampler2D t, vec4 q, vec2 p, float k) { p /= k; if (p.x < q.x || p.x > q.y || p.y < q.z || p.y > q.w) return vec4(0.); return tex(t, q, p, k); }
  /* one drawing of a sheet: c its middle there, h half its size, p measured from its middle here */
  vec4 part(sampler2D t, vec4 q, vec2 c, vec2 h, vec2 p, float k) { p /= k; if (abs(p.x) > h.x || abs(p.y) > h.y) return vec4(0.); return tex(t, q, c + p, k); }
  vec3 over(vec3 c, vec4 a) { return c * (1. - a.a) + a.rgb; }
  vec3 over(vec3 c, vec4 a, float k) { return c * (1. - a.a * k) + a.rgb * k; }
  /* the shadow a layer throws */
  vec3 shade(vec3 c, float a, vec3 dark, float k) { return mix(c, c * dark, a * k); }

  /* ---------- what moves ---------- */
  /* a stroke of a wide brush from a to b, w half its width: x is ink, y how near to its middle */
  vec2 brush(vec2 p, vec2 a, vec2 b, float w, float seed, float dry) {
    vec2 d = b - a; float len = max(length(d), 1e-4); d /= len; vec2 q = p - a; float u = dot(q, d) / len, v = dot(q, vec2(-d.y, d.x));
    v += (ns(vec2(u * 5. + seed * 3.1, seed)) - .5) * w * .5;
    float prof = smoothstep(-.03, .06, u) * mix(1., .16, smoothstep(.1, 1.04, u)) * step(u, 1.12);
    float ww = w * prof, y = v / max(ww, 1e-4), e = px() * Z / max(ww, px() * Z);
    float rag = (ns(vec2(u * 24. + seed, y * 1.5 + seed * 7.)) - .5) * .4;
    float hair = ns(vec2(u * 6. + seed * 5.3, y * 9. + seed * 11.)) * .62 + ns(vec2(u * 17. - seed, y * 21.)) * .38;
    float gap = ov(hair + (1. - abs(y)) * .16, dry * .62 + smoothstep(.35, 1.1, u) * .34 + .04, .035);
    return vec2(smoothstep(1. + e, 1. - e, abs(y) + rag) * gap * step(1e-4, prof), sat(1. - abs(y)));
  }
  float haste(vec2 p, vec2 c, float seed, float open) { vec2 q = p - c; float a = atan(q.y, q.x) * 26., i = floor(a), h = h11(i + seed * 17.), k = h11(i * 1.7 + seed * 5.), r = length(q); float w = .5 * k * smoothstep(open + h * .5, open + h * .5 + .9, r); return step(.35, h) * ov(w, abs(fract(a) - .5), .04 / r); }
  float star4(vec2 q, float r) { q = abs(q) / r; return (pow(q.x, .52) + pow(q.y, .52) - 1.) * r * .4; }
  float taper(vec2 p, vec2 a, vec2 b, float wa, float wb) { vec2 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / max(dot(ba, ba), 1e-6)); return length(pa - ba * h) - mix(wa, wb, h); }
  float arcHorn(vec2 p, float r, float a0, float a1, float w0, float w1) { float a = atan(p.y, p.x); float t = sat((a - a0) / (a1 - a0)); float ac = mix(a0, a1, t); return length(p - vec2(cos(ac), sin(ac)) * r) - mix(w0, w1, pow(t, .82)); }
  /* sunbeams from a place, wide and soft: 0 to 1 */
  float beams(vec2 p, vec2 from, float n, float seed) { vec2 q = p - from; float a = atan(q.x, -q.y); return smoothstep(.45, .8, ns(vec2(a * n + T * .05, seed)) * .7 + ns(vec2(a * n * 2.3 - T * .08, seed + 5.)) * .3); }
  /* motes of light in the air */
  float motes(vec2 p, float sc, vec2 vel, float few, float seed) {
    float o = 0.; vec2 q = p * sc - vel * T; vec2 g = floor(q);
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) {
      vec2 c2 = g + vec2(float(i), float(j)); if (h21(c2 + seed * 3.1) > few) continue; vec2 h = h22(c2 + seed);
      vec2 at = c2 + .5 + (h - .5) * .72 + .12 * vec2(sin(T * 1.4 + h.x * 18.), cos(T * 1.1 + h.y * 18.));
      float d = length(q - at), r = .035 + .06 * h.y * h.y;
      o = max(o, (smoothstep(r, r * .3, d) + .35 * smoothstep(r * 3.4, 0., d)) * (.55 + .45 * sin(T * 2.6 + h.x * 30.)));
    }
    return o;
  }
  float heart(vec2 q, float r) {
    q /= r; q.x = abs(q.x); q.y += .52;
    if (q.y + q.x > 1.) return (length(q - vec2(.25, .75)) - .353553) * r;
    return sqrt(min(dot(q - vec2(0., 1.), q - vec2(0., 1.)), dot(q - .5 * max(q.x + q.y, 0.), q - .5 * max(q.x + q.y, 0.)))) * sign(q.x - q.y) * r;
  }
  /* one drawn petal, lying along x; y of the answer: its shaded half */
  vec2 petal(vec2 q, float r) { q /= r; float w = .6 * pow(max(0., 1. - q.x * q.x), .62) * (1. + .3 * q.x); float d = max(max(abs(q.y) - w, abs(q.x) - 1.), q.x - .78 - abs(q.y) * 1.5); return vec2(cE(d * r), step(.02 + .14 * q.x, q.y)); }
  vec2 petals(vec2 p, float sc, vec2 wind, float few, float seed) {
    vec2 o = vec2(0.); p -= wind * T; vec2 g = floor(p * sc);
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) { vec2 c = g + vec2(float(i), float(j)); vec2 h = h22(c + seed); if (h21(c + seed * 3.) > few) continue; vec2 at = (c + .5 + (h - .5) * .9) / sc; at += .16 / sc * vec2(sin(T * 1.3 + h.x * 20.), cos(T * 1.7 + h.y * 20.)); if (dot(p - at, p - at) * sc * sc > .11) continue; float tilt = .5 + .5 * abs(sin(T * (1. + h.y * 2.) + h.x * 9.)); vec2 q = tu(p - at, h.x * TAU + T * (h.y - .5) * 2.); q.y /= tilt; vec2 r = petal(q, .25 / sc * (.6 + .6 * h.y)); if (r.x > .01) o = r; }
    return o;
  }
  /* painted petals on the wind (the sheet "petals" has four side by side) */
  vec4 blossom(sampler2D t, vec4 l, vec2 p, float sc, vec2 wind, float few, float seed) {
    vec4 o = vec4(0.); p -= wind * T; vec2 g = floor(p * sc);
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) {
      vec2 c = g + vec2(float(i), float(j)); if (h21(c + seed * 3.) > few) continue; vec2 h = h22(c + seed);
      vec2 at = (c + .5 + (h - .5) * .9) / sc + .16 / sc * vec2(sin(T * 1.3 + h.x * 20.), cos(T * 1.7 + h.y * 20.));
      float r = (.34 + .34 * h.y) / sc; vec2 q = p - at; if (dot(q, q) > r * r * .5) continue;
      q = tu(q, h.x * TAU + T * (h.y - .5) * 2.4); q.y /= .4 + .6 * abs(sin(T * (.9 + h.y * 1.8) + h.x * 9.));
      vec4 s = part(t, l, vec2(floor(h.x * 4.) + .5, .5), vec2(.48), q, r); o = o * (1. - s.a) + s;
    }
    return o;
  }
  /* a flame that stands on 0,0. q in the picture's own measure, h its height; in three colours from the rim in */
  float lick(vec2 q, float h, float seed) {
    float t = tw() / 12., y = q.y / h, x = q.x / h; if (y < -.12 || y > 1.) return 1.;
    x += (ns(vec2(y * 2.1 - t * 2.6, seed)) - .5) * .62 * sat(y * 1.2) + (ns(vec2(y * 5.6 - t * 5.2, seed + 3.7)) - .5) * .17 * sat(y * 2.);
    float w = .27 * pow(1. - max(y, 0.), .85) * smoothstep(-.12, .2, y) * (.82 + .3 * ns(vec2(y * 5. - t * 4.4, seed + 8.)));
    return (abs(x) - w) * h;
  }
  vec3 blaze(vec3 c, vec2 q, float h, float seed, vec3 rim, vec3 mid, vec3 core) {
    if (h < .004 || abs(q.x) > h * .7 || q.y < -h * .15 || q.y > h * 1.25) return c;
    float t = fract(tw() / 12. * 1.3 + h11(seed)); vec2 s = q - vec2((h11(seed + 2.) - .5) * h * .3, h * (.8 + .4 * t));
    c = mix(c, rim, cE(length(s * vec2(1.5, 1.)) - h * .05 * (1. - t)));
    c = mix(c, rim, cE(lick(q, h, seed))); c = mix(c, mid, cE(lick(q - vec2(0., h * .012), h * .76, seed + 1.3)));
    return mix(c, core, cE(lick(q - vec2(0., h * .02), h * .46, seed + 2.9)));
  }
  /* the ground: from a place on the picture to a place on it, for an eye h above and the horizon at y0 */
  vec2 floorAt(vec2 p, float y0, float h) { float z = h / max(y0 - p.y, 1e-3); return vec2(p.x * z, z); }
  /* the gold butterfly, painted; flap 0 closed to 1 open, r half its span */
  vec4 fly(sampler2D t, vec4 l, vec2 q, float r, float flap) { q.x /= .16 + .84 * flap; return lay(t, l, q, r); }
  /* rain in front of everything: x where it is */
  float rain(vec2 p, float n, float slant, float speed, float seed) { vec2 r = tu(p, slant); vec2 g = r * vec2(n, 2.6); g.y += h11(floor(g.x) + seed) * 9. + T * speed; vec2 i = floor(g), f = fract(g); float h = h21(i + seed); return step(.62, h) * smoothstep(.5, .1, abs(f.x - .5) * (3. + 6. * h)) * smoothstep(0., .5, f.y) * smoothstep(1., .8, f.y); }
  `;
  const FOOT = /* glsl */ `
  vec4 world(vec2 p) {
    vec3 c = pic(p + M * .006);
    vec2 vig = uv - .5;
    c = clamp(c, 0., 1.); c *= 1. - .3 * dot(vig, vig);
    c += (h21(gl_FragCoord.xy + tw() * 17.) - .5) * .016;
    return vec4(c, 1.);
  }`;

  window.WORLD_KIT = { INK, FOOT }; // page-worlds.js uses them too

  /* `art`: the painted layers a cut needs, in the order of L0, L1, …; a list for each value of S.x where they differ */
  const cuts = {
    /* ---------- Haruhi: the page in the order it was aired ---------- */
    order: [
      { art: ["order0_cards", "order0_bow"], still: ["order0_bow"], pic: `
      vec2 slot(float i, float n) { return n > .5 ? vec2((mod(i, 2.) - .5) * .41, .33 - floor(i / 2.) * .56) : vec2((i - 1.5) * .43, .06); }
      vec3 pic(vec2 p) {
        float n = step(W(), .6), s = n > .5 ? .8 : min(1., W() / .88) * .8; p = view(p) + kick(1.75, .03);
        float a = atan(p.x, p.y + 1.1); vec3 c = mix(H(0xffd44e), H(0xffba2a), smoothstep(.47, .53, abs(fract(a * 4. + T * .07) - .5) * 2.));
        c *= .955 + .09 * ns(ro(.5) * p * vec2(7., 46.));
        vec2 g = ro(.7) * p * 30.; c = mix(c, H(0xff9a1a), cE((length(fract(g) - .5) - .44 * smoothstep(.3, -.62, p.y)) / 30.));
        vec2 st = brush(p, vec2(-1.3, -.36), vec2(1.45, .42), .17, 3., .12); c = mix(c, H(0xd9303c), st.x * rise(0., .25)); st = brush(p, vec2(-1.3, -.44), vec2(1.45, .30), .035, 8., .2); c = mix(c, H(0xffffff), st.x * rise(.1, .4) * .9);
        c = mix(c, H(0xffffff), .8 * haste(p, vec2(0., .05), floor(T * 12.), .5) * smoothstep(1.7, 1.78, T) * smoothstep(2.3, 1.9, T));
        for (int pass = 0; pass < 2; pass++) for (float f = 0.; f < 4.; f++) {
          float x = sat((T - 1. - f * .13) / .62), k = x * x * (3. - 2. * x), up = f < 2. ? 1. : -1.; if ((pass == 1) != (up > 0.)) continue;
          vec2 at = mix(slot(f, n), slot(mod(f + 2., 4.), n), k) * (n > .5 ? 1. : min(1., W() / .88)); at.y += sin(k * PI) * .2 * up + (1. - rise(.08 * f, .42 + .08 * f)) * 1.3 + .008 * sin(T * 1.6 + f * 1.4);
          float z = s * (1. + .16 * sin(k * PI) * up); vec2 q = tu(p - at, (h11(f + 3.) - .5) * .14 - sin(k * PI) * .3 * up);
          vec2 cc = vec2(f * .5 + .25, .33), hh = vec2(.245, .325);
          c = mix(c, H(0xb4500c), .62 * part(L0, Q0, cc, hh, q - vec2(.02, -.028) * (1. + sin(k * PI)), z).a);
          c = over(c, part(L0, Q0, cc, hh, q, z));
          float gl = abs(q.x + q.y * .5 - mix(-.5, .5, fract(T * .22 - f * .12)) ); c += .22 * cE(gl - .02) * part(L0, Q0, cc, hh, q, z).a;
        }
        float b = pop(1.65, 1.95); if (T > 1.65) { vec2 q = tu(p - vec2(0., n > .5 ? .73 : .43 * s / .8), .06 * sin(T * 1.7)); c = mix(c, H(0xb4500c), .5 * lay(L1, Q1, q - vec2(.012, -.018), .62 * b).a); c = over(c, lay(L1, Q1, q, .62 * b)); c = mix(c, H(0xffffff), smoothstep(1.95, 1.65, T) * lay(L1, Q1, q, .62 * b).a); }
        return c;
      }` },
      { art: ["order1_sky", "order1_yard", "order1_bamboo", "order1_wish"], still: ["order1_sky", "order1_yard"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y0 = .11, n = tall(); vec3 c = back(L0, Q0, p + M * .004);
        c += (stars(p + 1.7, 20., .3) + stars(p + 4., 9., .22) * 1.3) * step(y0, p.y) * H(0xdfe8ff);
        float sh = fract(T * .13 + .3); vec2 a = mix(vec2(.5, .62), vec2(-.35, .34), sh * 5.), d = normalize(vec2(-.85, -.28)); if (sh < .2) c = mix(c, H(0xffffff), cE(taper(p, a, a - d * .2, .0024, .0003)) * smoothstep(.2, .1, sh));
        vec4 y_ = wide(L1, Q1, p); c = over(c, y_);
        if (p.y < y0) {
          vec2 g = floorAt(p, y0, .84), q = vec2(g.x * .8, (g.y - 3.1) * .62); float l = 0., k = T * 1.9, e = .008 * g.y;
          #define CH(a, b, n) { vec2 A_ = a, B_ = b; float u = sat(k - n); if (u > 0.) { float d = seg(q, A_, mix(A_, B_, u)); l = max(l, smoothstep(.052 + e, .052 - e, d + (ns(q * 26.) - .5) * .05)); } }
          float nz = (ns(q * 24.) - .5) * .03;
          l = max(l, smoothstep(.05 + e, .05 - e, max(abs(length(q) - 1.15) + nz, q.y - .88)) * step(fract(atan(q.x, -q.y) / TAU + .5), k * .3));
          l = max(l, smoothstep(.042 + e, .042 - e, abs(length(q - vec2(.96, .34)) - .19) + nz) * sat(k * .45 - 1.1));
          CH(vec2(-1.55, -.08), vec2(1.48, -.08), 0.) CH(vec2(-.18, -1.18), vec2(-.18, 1.08), .45)
          CH(vec2(-1.25, .62), vec2(.24, .62), .9) CH(vec2(.24, .62), vec2(.78, -.68), 1.3) CH(vec2(.78, -.68), vec2(-.98, -.68), 1.7)
          CH(vec2(-1.25, .62), vec2(-.98, -.68), 2.1) CH(vec2(-.65, .36), vec2(.36, -.36), 2.55)
          CH(vec2(.42, .48), vec2(1.38, .48), 2.95) CH(vec2(1.38, .48), vec2(1.08, -.42), 3.35) CH(vec2(-1.42, -.42), vec2(-1.12, .22), 3.7)
          float dust = .62 + .38 * smoothstep(.2, .6, ns(q * vec2(40., 30.)) * .6 + ns(q * 9.) * .4);
          float free = 1. - smoothstep(.03, .16, max(y_.r - y_.b * .8, y_.r - .55)); /* not over the cart and the sack */
          c = mix(c, H(0xf2f5ff), l * dust * .92 * free); c += H(0x7aa8ff) * l * free * (.10 + .10 * sin(T * 1.6)) * rise(3.6, 5.);
        }
        c += H(0xcfe0ff) * .35 * motes(p, 5., vec2(.03, .06), .14, 11.) * step(-.3, p.y);
        float s = mix(1., .72, n); vec2 o = vec2(-edge() - .01, min(.5 * Z, .9) - .035); float w = -.27 + .014 * sin(T * .9); vec2 b = p - o + M * .012;
        for (float i = 0.; i < 5.; i++) {
          float x = (.24 + i * .185) * s; vec2 at = vec2(x * cos(w), x * sin(w)) - vec2(0., .004); float sw = .13 * sin(T * 1.25 + i * 1.7) + .05 * sin(T * 2.9 + i); vec2 q = tu(b - at, sw), v = q + vec2(0., .055 * s);
          c = mix(c, H(0xaebbe0), cE(max(abs(q.x) - .0011, abs(q.y + .028 * s) - .03 * s)));
          c = over(c, part(L3, Q3, vec2(.062 + i * .124, .15), vec2(.06, .145), v + vec2(0., .114 * s), s));
        }
        c = over(c, lay(L2, Q2, tu(b, w), s));
        return c;
      }` },
    ],

    /* the same two weeks */
    august: [
      { art: ["august0_sky", "august0_town", "august0_front"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float cam = T * .010; vec3 c = back(L0, Q0, p + vec2(cam * .5, 0.) + M * .003);
        for (float f = 0.; f < 3.; f++) {
          float u = T * .30 + f * .37, t = fract(u), n = floor(u); vec2 at = vec2(-.34 + .5 * h11(n * 3. + f * 7.), .22 + .16 * h11(n * 5. + f)) - vec2(cam, 0.); vec3 k = f < 1. ? H(0xff5a78) : f < 2. ? H(0xffc42e) : H(0x3fd8f0);
          if (t < .22) { vec2 a = vec2(at.x, mix(-.02, at.y, t / .22)); c = mix(c, H(0xfff2c0), cE(taper(p, a, a - vec2(0., .05), .003, .0004))); continue; }
          float g = (t - .22) / .78, out_ = 1. - pow(1. - g, 3.), l = length(p - at);
          for (float ring_ = 0.; ring_ < 3.; ring_++) for (float i = 0.; i < 13. - ring_ * 3.; i++) {
            float an = (i + .5 * ring_ + .3 * h11(i + ring_ * 9. + n)) / (13. - ring_ * 3.) * TAU, r = (.20 - .06 * ring_) * (.86 + .2 * h11(i * 3. + n + ring_)); vec2 d = vec2(cos(an), sin(an)), a = at + d * r * out_ - vec2(0., .085 * g * g), e = at + d * r * max(0., 1. - pow(1. - max(g - .16, 0.), 3.)) - vec2(0., .085 * max(g - .16, 0.) * max(g - .16, 0.));
            float w = .0056 * (1. - .7 * g) * step(h11(i * 7. + floor(T * 9.)), 1.4 - g); c = mix(c, k, cE(taper(p, a, e, w, .0005)) * smoothstep(1., .7, g)); c = mix(c, H(0xfffbe8), cE(length(p - a) - w * .9) * smoothstep(1., .8, g));
          }
          l = max(l, .02);
          c += k * .10 * exp(-l * 9.) * (1. - g);
        }
        c = over(c, wide(L1, Q1, p + vec2(cam, 0.) + M * .008));
        c += H(0xffd9a0) * .10 * beams(p, vec2(-.9, .9), 5., 2.) * smoothstep(-.4, .5, p.y);
        c = over(c, wide(L2, Q2, p + vec2(cam * 2.4, .003 * sin(T * .8)) + M * .024));
        c += H(0xfff0c8) * .4 * motes(p, 5., vec2(.08, .03), .12, 4.);
        return c;
      }` },
      { art: ["august1_day", "august1_eve", "august1_dusk", "august1_night"], still: (s) => ["august1_dusk"], pic: `
      vec3 day_(vec2 q, float n) { return n < 1. ? back(L0, Q0, q) : n < 2. ? back(L1, Q1, q) : n < 3. ? back(L2, Q2, q) : back(L3, Q3, q); }
      vec3 pic(vec2 p) {
        float n_ = step(W(), .6); p = view(p); p.y -= mix(.06, .16, n_); vec2 b = n_ > .5 ? vec2(.19, .36) : vec2(.4, .25); float zz = n_ > .5 ? 1.45 : 2.1, first = n_ > .5 ? .36 : min(.42, .38 / edge());
        float sp = T * (.55 + .5 * T), z = fract(sp), n = floor(sp); vec3 c = H(0x10141f);
        for (float i = 0.; i < 7.; i++) {
          float s = pow(1.9, i - z) * first; vec2 q = tu(p, (i - z) * .11) * s; float out_ = box(q, b); if (i > .5 && out_ > .03) continue;
          if (i > .5) { c = mix(c, c * .45, cE((box(q - vec2(.006, -.01), b) - .018) / s)); c = mix(c, H(0xfbf6e8), cE((out_ - .017) / s)); c = mix(c, H(0xcfc4aa), cE(abs(out_ - .004) / s - .0012)); }
          vec3 d = day_(q * zz, mod(n + i, 4.)); if (i < .5) d = mix(d, H(0x10141f), step(0., out_) * .8); c = mix(c, d, i < .5 ? 1. : cE(out_ / s));
        }
        if (z < .08) c += .10 * (1. - z / .08);
        c = mix(c, H(0xffffff), .35 * haste(p, vec2(0.), floor(T * 10.), .62) * smoothstep(1.2, 3.5, T));
        return c;
      }` },
      { art: ["august2_desk", "august2_ink", "august2_pen"], still: ["august2_desk", "august2_ink"], pic: `
      const mat3 PG = mat3(1.2656, .1924, 0., -.07033, -2.69032, -.44512, .56793, .66787, 1.0966), GP = mat3(.78227, .06221, .02525, .0518, -.40924, -.16611, -.43669, .21702, 1.);
      vec3 pic(vec2 p) {
        p = view(p); p -= vec2(.0, -.02) * (1. - tall()); p /= 1. + .05 * K; float day = rise(.2, 5.);
        vec3 c = back(L0, Q0, p); vec3 h = PG * vec3(p, 1.); vec2 g = h.xy / h.z;
        float side = step(.5, g.x), line = floor((g.y - .1015) / .0625 + .5), k = min(K * 1.2, 1.) * 24., done = side * 12. + line, u = (g.x - (side > .5 ? .53 : .05)) / .42;
        vec4 ink = lay(L1, Q1, p, 1.); c = over(c, ink, step(u, sat(k - done) * 1.06));
        /* red rings round what is finished */
        for (float i = 0.; i < 3.; i++) { float at = i < 1. ? 6. : i < 2. ? 12. : 23.4; vec2 o = i < 1. ? vec2(.40, .30) : i < 2. ? vec2(.38, .79) : vec2(.75, .80); vec2 v = (g - o) * vec2(1.6, 1.); float a = fract(atan(v.y, v.x) / TAU + .3), r = length(v) - .055 - .006 * a; float t = sat((k - at) * .8); c = mix(c, H(0xd9303c), .9 * smoothstep(.0075, .004, abs(r)) * step(a, t)); }
        /* the sun goes round while you write */
        vec2 l = tu(p - vec2(-.35 + .5 * day, .12), .32); float pane = max(step(abs(l.x - .25), .21), step(abs(l.x + .25), .21)) * max(step(abs(l.y - .23), .2), step(abs(l.y + .23), .2)); pane *= 1. - .5 * smoothstep(.5, .75, ns(l * vec2(5., 7.) + T * .15));
        c = mix(c * vec3(.80, .80, .90), c * mix(vec3(1.10, 1.07, .98), vec3(1.16, .98, .78), day), pane);
        float dn = min(floor(k), 23.), pg = step(12., dn), f = fract(k), ln_ = mod(dn, 12.); vec2 tp = vec2((pg > .5 ? .53 : .05) + .42 * (k >= 24. ? 1. : f * .94), .1015 + ln_ * .0625 + .006 * sin(tw() * 2.6)); vec3 v = GP * vec3(tp, 1.); vec2 tip = v.xy / v.z + .003 * vec2(sin(tw() * 1.9), cos(tw() * 3.1));
        vec4 pen = lay(L2, Q2, p - tip + vec2(0., -.0238), 1.); c = shade(c, lay(L2, Q2, tu(p - tip, -.16) + vec2(-.004, -.0238), 1.).a, vec3(.50, .46, .62), .7); c = over(c, pen);
        c += H(0xfff1cc) * .4 * motes(p, 6., vec2(.02, .04), .14, 7.) * pane;
        return c;
      }` },
    ],

    /* the closed space, and the way out */
    closed: [
      { art: ["closed0_far", "closed0_near", "closed0_giant"], still: ["closed0_far", "closed0_near"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float up = rise(.4, 5.), n = tall(); vec3 c = back(L0, Q0, p + vec2(T * .002, 0.) + M * .004); c *= .92 + .10 * fb3(p * vec2(1.6, 3.6) + vec2(T * .05, 0.));
        /* the giant of light: it grows out of the streets, leans, looks at nothing */
        vec2 at = vec2(mix(.14, .06, n), -.26 - .5 * (1. - up)); vec2 l = tu(p - at + M * .010, .025 * sin(T * .7)) / .92; l.x += .010 * sin(l.y * 5. - T * 1.4) * sat(l.y);
        float near_ = exp(-max(box(l - vec2(0., .36), vec2(.10, .34)), 0.) * 7.) * up; c += H(0x3a94ff) * .40 * near_;
        vec4 g = lay(L2, Q2, l, 1.) * smoothstep(-.30, -.22, p.y); float run = .5 + .5 * sin(l.y * 34. - T * 2.6 + 3. * ns(l * 8.)); vec3 gc = g.rgb + g.a * H(0x9ce2ff) * .26 * smoothstep(.55, .95, run); c = c * (1. - g.a * .9) + gc;
        c += H(0xa8dcff) * .5 * exp(-length((p - at - vec2(0., .1)) * vec2(1., 2.4)) * 7.) * smoothstep(.1, .5, up);
        vec4 b = wide(L1, Q1, p + M * .016 + vec2(T * .004, 0.)); b.rgb += b.a * H(0x4aa6ff) * .22 * near_ * smoothstep(-.5, -.1, p.y); c = over(c, b);
        /* dust where it stands */
        float smoke = smoothstep(.45, .8, fb3(vec2(p.x * 3. - T * .05, p.y * 5. + T * .10)) + .35 - abs(p.y + .20) * 2.6 - abs(p.x - at.x) * .8); c = mix(c, H(0x9fc4e4), smoke * .5 * up);
        /* red lights, round and round, each with a tail */
        for (float i = 0.; i < 4.; i++) { float s = T * (.95 + .16 * i) + i * 1.7, on = smoothstep(.8 + i * .25, 1.2 + i * .25, T); vec2 last = vec2(0.); for (float j = 0.; j < 9.; j++) { float u = s - j * .055; vec2 a = vec2(at.x, .14) + vec2(cos(u) * (.34 + .05 * i), sin(u + i) * .16 + .04 * i); if (j > .5) c = mix(c, H(0xff2634), on * (1. - j / 9.) * cE(seg(p, last, a) - .0062 * (1. - j / 9.))); last = a; } vec2 a = vec2(at.x, .14) + vec2(cos(s) * (.34 + .05 * i), sin(s + i) * .16 + .04 * i); float r = length(p - a); c += H(0xff2838) * .45 * exp(-r * 24.) * on; c = mix(c, H(0xffe9e0), cE(star4(tu(p - a, T * 3.), .026)) * on); }
        return c;
      }` },
      { art: ["closed0_far", "closed0_near", "closed1_day"], still: ["closed1_day"], pic: `
      vec3 grey_(vec2 p) { return over(back(L0, Q0, p), wide(L1, Q1, p)); }
      vec3 pic(vec2 p) {
        p = view(p) + kick(.35, .035); vec2 o = vec2(.12, .10); vec3 day = back(L2, Q2, p + vec2(T * .004, 0.)); day += H(0xfff4c8) * .22 * beams(p, vec2(-.7, 1.1), 6., 3.) * rise(1.6, 3.5);
        vec2 q = p * 5.6, g = floor(q); float d1 = 9., d2 = 9.; vec2 id = g; for (int a = -1; a < 2; a++) for (int b2 = -1; b2 < 2; b2++) { vec2 c2 = g + vec2(float(a), float(b2)); vec2 r = c2 + .5 + (h22(c2 + 5.) - .5) * .85; float d = length(q - r); if (d < d1) { d2 = d1; d1 = d; id = r; } else if (d < d2) d2 = d; }
        float far = length(id / 5.6 - o), t = T - .4 - far * 1.7 - .5 * h21(id), wait = step(far * .5, T - .3), rim = d2 - d1; vec3 c;
        /* a piece holds, turns pale, then falls away and the day is behind it */
        float gone = sat(t * 1.5), keep = 1. - step(.999, gone); vec2 v = p + vec2((h21(id + 1.) - .5) * .05, .10 * gone) * gone; c = grey_(v); float hh = h21(id + 2.); c = mix(c, c * 1.35 + .10, step(.6, hh) * wait * .8); c = mix(c, H(0xf4fbff), smoothstep(.05, .012, rim) * wait);
        c = mix(c, H(0xffffff), smoothstep(0., .2, gone) * (.35 + .3 * hh) * keep); float in_ = smoothstep(gone * .85 - .02, gone * .85 + .02, rim) * keep; vec3 back_ = mix(day, H(0xffffff), smoothstep(.5, .0, t) * .55 * step(0., t)); c = mix(back_, c, t < 0. ? 1. : in_);
c = mix(c, H(0xffffff), .75 * haste(p, o, floor(T * 10.), .30) * step(.35, T) * smoothstep(1.1, .4, T));
        for (float i = 0.; i < 14.; i++) { float h = h11(i * 3.3), k = h11(i * 5.7), s = T - .5 - h * .9; if (s < 0. || s > 1.8) continue; vec2 a = o + vec2((h - .5) * 1.6, (k - .4) * .7) * (.4 + s * .5) - vec2(0., s * s * .35); vec2 r = tu(p - a, s * (4. + 6. * k) + h * 9.); r.x /= .25 + .75 * abs(cos(s * 6. + h * 9.)); float d = max(abs(r.x) * 1.2 + r.y * .5, -r.y - .6 * r.x) - .016 - .022 * k; c = mix(c, mix(H(0xffffff), H(0x9cc4e4), step(0., r.x)), cE(d) * .92); }
        vec4 f = vec4(0.); vec2 pe = petals(p, 6., vec2(.10, -.03), .12, 4.); c = mix(c, mix(H(0xffffff), H(0xdcecff), pe.y), pe.x * rise(2.2, 3.4));
        return c;
      }` },
    ],

    /* ---------- Monogatari: the road that does not arrive ---------- */
    snail: [
      { art: ["snail0_sky", "snail0_signs", "snail0_board"], still: ["snail0_sky", "snail0_signs"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float n = tall(), w = T * .022; vec3 c = back(L0, Q0, p + vec2(w * .3, 0.) + M * .003);
        vec2 sp = p - vec2(mix(-.16, -.05, n), .33); float sr = length(sp), sa = atan(sp.y, sp.x) - T * .35; c = mix(c, H(0xd98f24), .42 * smoothstep(.10, .06, abs(fract(sr * 13. - sa / TAU) - .5)) * smoothstep(.22, .10, sr) * smoothstep(.0, .03, sr));
        c = over(c, wide(L1, Q1, p + vec2(w, 0.) + M * .010)); c += H(0xffe6a0) * .12 * beams(p, vec2(.4, .9), 5., 8.);
        /* the nearest ones cannot make up their mind */
        for (float k = 0.; k < 4.; k++) {
          float s = mix(.24 + .05 * k, .17 + .035 * k, n), x = (k < 1. ? -.62 : k < 2. ? .58 : k < 3. ? -.33 : .30) * mix(1., .66, n) - w * (1.5 + k * .4) * (k < 2. ? 1. : 1.5) + M.x * .03; float in_ = pop(.5 + k * .55, 1.0 + k * .55); if (T < .5 + k * .55) continue; float top = mix(.30, .42, n) - .05 * k + .02 * h11(k); top -= (1. - in_) * .8;
          vec2 q = tu(p - vec2(x, top), .02 * sin(T * 1.3 + k)); float pole = max(abs(q.x) - s * .045, q.y - s * .55); c = mix(c, H(0x33304c), cE(pole - .0035)); c = mix(c, q.x < -s * .01 ? H(0xe8e4e4) : H(0x9a94ac), cE(pole));
          for (float j = 0.; j < 3.; j++) { float r = h11(k * 5.1 + j * 7.), u = T * (.7 + .5 * r) + r * 9., i = floor(u), f = fract(u), d0 = h11(i + r * 31.) > .5 ? 1. : -1., d1 = h11(i + 1. + r * 31.) > .5 ? 1. : -1., m = smoothstep(.72, 1., f), wd = mix(d0, d1, m); if (abs(wd) < .06) wd = .06; vec2 v = q - vec2(0., s * (.30 - j * .60)); v = tu(v, (r - .5) * .16); v.x /= wd; float pick = mod(j + k, 3.); c = over(c, part(L2, Q2, vec2(.06, .56 - pick * .56), vec2(.90, .30), v, s * .62)); }
        }
        c += H(0xfff0c0) * .35 * motes(p, 5., vec2(-.05, .03), .12, 5.);
        return c;
      }` },
      { art: ["snail1_sky", "snail1_road", "snail1_pack"], pic: `
      vec3 pic(vec2 p) {
        float n = tall(); p = view(p); p.x -= .11 * n; p /= 1. + .04 * K; vec3 c = back(L0, Q0, p + vec2(T * .003, 0.) + M * .003); vec2 s = p - vec2(.06, .05); float r = length(s);
        c += H(0xffb45c) * .34 * exp(-r * 4.2); c += H(0xffd890) * .20 * beams(p, vec2(.06, .05), 7., 2.) * exp(-r * 1.5) * step(.0, p.y); c = mix(c, H(0xfff2cc), cE(r - .052 - .0015 * sin(T * 3.)));
        c = over(c, wide(L1, Q1, p + M * .008)); vec2 g = floorAt(p, .02, .2); c += H(0xffb058) * .34 * exp(-abs(p.x - .06) * 7.) * smoothstep(-.5, .02, p.y) * step(p.y, .02) * (.75 + .25 * ns(vec2(g.x * 6., g.y * 9. - T * 1.4)));
        c += H(0xffc070) * .10 * exp(-r * 1.6);
        /* two crows go home */
        for (float i = 0.; i < 3.; i++) { vec2 a = vec2(.75 - T * .035 - i * .07, .26 + .03 * i + .012 * sin(T + i * 2.)); vec2 q = (p - a) / .022; float b = sin(floor(T * 9.) * .9 + i * 2.), x = abs(q.x); c = mix(c, H(0x35163c), cE(max(abs(q.y - b * .55 * x * (1.5 - x)) - .16 * (1.05 - x), x - 1.) * .022)); }
        vec2 q = p - vec2(mix(0., .04, n), .003 * sin(T * 2.)) + M * .016; vec4 k = lay(L2, Q2, q, 1.); c = over(c, k); c += k.a * H(0xffc070) * .16 * smoothstep(-.32, -.15, p.x) * (.8 + .2 * sin(T * 1.3));
        c += H(0xffcf88) * .5 * motes(p, 5., vec2(-.05, .03), .16, 23.);
        return c;
      }` },
    ],

    /* three bites. S.x: how many so far */
    stutter: [
      { art: [["stutter_1"], ["stutter_1"], ["stutter_2"], ["stutter_3"]], pic: `
      vec3 pic(vec2 p) {
        p = view(p) + kick(.06, .05); float n = S.x, s = min(1.32, W() * Z / .46), dy = mix(.08, .14, tall()); p.y -= dy;
        vec3 bg = n < 1.5 ? H(0xffd93d) : n < 2.5 ? H(0x35c4d8) : H(0xff5d8f), b2 = n < 1.5 ? H(0xffc61a) : n < 2.5 ? H(0x1ca9c2) : H(0xf23f74), dk = n < 1.5 ? H(0xe8860c) : n < 2.5 ? H(0x0c6f94) : H(0xb01450);
        vec3 c = mix(bg, b2, smoothstep(.47, .53, abs(fract((p.x + p.y) * 3.5 + T * .05) - .5) * 2.)); c *= .96 + .08 * ns(ro(.8) * p * vec2(6., 50.)); vec2 g = ro(.7) * p * 26.; c = mix(c, dk, .55 * cE((length(fract(g) - .5) - .40 * smoothstep(-.1, .8, length(p * vec2(.8, 1.)))) / 26.));
        vec2 q = tu(p, -.07 + .04 * n + .010 * sin(T * 2.)); vec4 sh = lay(L0, Q0, q - vec2(.022, -.030), s); c = mix(c, H(0x191320), .82 * sh.a); c = over(c, lay(L0, Q0, q, s * (1. + .06 * smoothstep(.16, .0, T))));
        vec2 at = (n < 1.5 ? vec2(.40, .15) : n < 2.5 ? vec2(-.41, -.11) : vec2(.05, .24)) * s;
        for (float i = 0.; i < 16.; i++) { float h = h11(i + n * 9.), k = h11(i * 2.3 + n), t = T * .85; if (t > 1.2) break; vec2 v = vec2((h - .5) * 1.8, .45 + k) * vec2(1., .8); vec2 a = at + v * t * .7 + vec2(0., -1.1 * t * t); vec2 r = tu(q - a, h * 9. + tw() * .5); float d = max(abs(r.x) + abs(r.y) * .7, abs(r.y) * 1.2) - .010 - .014 * k; c = mix(c, H(0x191320), cE(d - .004)); c = mix(c, h > .35 ? H(0xfff8e8) : bg, cE(d)); }
        c = mix(c, H(0x191320), .75 * haste(q, at, floor(T * 10.), .34) * smoothstep(.55, .08, T));
        if (T < .06) c = vec3(1.) - c;
        return c;
      }` },
    ],

    /* the crossing. S.x 0: night, and something without a name coming up; 1: morning */
    farewell: [
      { art: [["fare_skyn", "fare_night"], ["fare_skyd", "fare_day"]], pic: `
      float walker(vec2 v, float go) { v.y += .004; float d = min(length(v - vec2(0., .0235)) - .0062, taper(v, vec2(0., .013), vec2(0., -.002), .0062, .0048)); float s = go > .5 ? .011 : .0028; d = min(d, min(taper(v, vec2(0., -.002), vec2(-s, -.024), .0036, .0026), taper(v, vec2(0., -.002), vec2(s, -.024), .0036, .0026))); if (go > .5) d = min(d, min(taper(v, vec2(0., .012), vec2(-.012, .001), .0028, .002), taper(v, vec2(0., .012), vec2(.012, .001), .0028, .002))); return d; }
      vec3 pic(vec2 p) {
        float day = S.x, n = tall(); p = view(p); p.x += .12 * n; vec3 c = back(L0, Q0, p + vec2(T * .004, 0.) + M * .003); if (day < .5) c += stars(p, 15., .16) * .6 * step(.12, p.y);
        c = over(c, wide(L1, Q1, p));
        vec2 a = p - vec2(.3805, .3705), b = p - vec2(.3803, .2868); float go = step(.5, day) * step(.9, T);
        float dot_ = .82 + .18 * step(.3, abs(fract(p.x * 260.) - .5) + abs(fract(p.y * 260.) - .5));
        c = mix(c, go < .5 ? mix(H(0x5c1018), H(0x8c1c24), .5) : H(0x2c1218), cE(box(a, vec2(.033)) - .003)); c = mix(c, go < .5 ? H(0xff4a50) * dot_ : H(0x4a2026), cE(walker(a, 0.)));
        c = mix(c, go > .5 ? H(0x0c5c46) : H(0x10241f), cE(box(b, vec2(.033)) - .003)); c = mix(c, go > .5 ? H(0x6bffc8) * dot_ : H(0x1c3a34), cE(walker(b, 1.)));
        if (go < .5) c += H(0xff3540) * (day < .5 ? .30 : .12) * exp(-length(a) * 10.); else c += H(0x4affb8) * .22 * exp(-length(b) * 10.) * smoothstep(.9, 1.1, T);
        if (day < .5) {
          vec2 g = floorAt(p, .02, .24); c += H(0xff2a38) * .13 * exp(-abs(p.x - .38) * 6.) * step(p.y, .0) * (.6 + .4 * ns(vec2(g.x * 9., g.y * 14.)));
          /* it has no name and no shape, only an edge that keeps coming */
          float t = tw() / 12., e = mix(-.62, .02, K) + .10 * ns(vec2(p.x * 3., t * .7)) + .07 * ns(vec2(p.x * 11., t * 1.6)) + .26 * pow(ns(vec2(p.x * 6. + 4., t * .4)), 3.) + .03 * ns(vec2(p.x * 40., t * 3.));
          c = mix(c, c * .45, smoothstep(e + .22, e, p.y)); c = mix(c, H(0x8d86b8), .5 * cE(p.y - e - .006) * step(.42, ns(vec2(p.x * 30., t * 2.)))); c = mix(c, vec3(.010, .006, .018), cE(p.y - e)); c += H(0x2a2050) * cE(p.y - e) * .5 * smoothstep(.62, .8, fb3(vec2(p.x * 4., p.y * 7. - T * .3)));
          for (float i = 0.; i < 14.; i++) { float h = h11(i * 3.), u = fract(h + T * (.13 + .1 * h)); vec2 at = vec2((h11(i + 8.) - .5) * 2. * edge(), e + u * .26 - .01); float d = length((p - at) * vec2(1., .55)) - .016 * (1. - u) * (.5 + h); c = mix(c, vec3(.010, .006, .018), cE(d)); }
        } else {
          c += H(0xffe2a0) * .20 * beams(p, vec2(-.5, .8), 6., 4.) * smoothstep(.6, -.2, p.y); vec2 f = petals(p, 5., vec2(.16, -.05), .20, 3.); c = mix(c, mix(H(0xffffff), H(0xdfe4f4), f.y), f.x); f = petals(p, 9., vec2(.12, -.04), .16, 9.); c = mix(c, mix(H(0xffffff), H(0xdfe4f4), f.y), f.x * .8);
          c = mix(c, H(0xfffdf4), smoothstep(.5, .0, T) * .9);
        }
        return c;
      }` },
    ],

    /* ---------- Umineko: when they cry ---------- */
    gulls: [
      { art: ["gulls0_sky", "gulls0_isle", "gulls0_sea0", "gulls0_sea1", "gulls0_sea2", "gulls0_sea3", "gulls0_gull"], pic: `
      vec3 sea(vec3 c, sampler2D t, vec4 q, vec2 p, float k, float bolt) { vec2 o = p; o.y += .03 + .034 * k; o.x += (.05 + .035 * k) * T * (mod(k, 2.) * 2. - 1.) + .03 * sin(T * .7 + k * 2.); o.y += (.007 + .006 * k) * sin(T * (1.1 - .12 * k) + k * 1.9 + o.x * 1.6); o += M * (.004 + .006 * k); vec4 s = wide(t, q, o); s.rgb += s.a * H(0xb8c8f0) * .22 * bolt; return over(c, s); }
      vec3 pic(vec2 p) {
        p = view(p); p.y += .012 * sin(T * .55); float n = tall(); float f1 = step(1.55, T) * smoothstep(1.95, 1.60, T), f2 = step(5.2, T) * smoothstep(5.5, 5.25, T) * .6, bolt = max(f1, f2);
        vec3 c = back(L0, Q0, p + vec2(T * .006, 0.) + M * .002); c *= .90 + .16 * fb3(p * vec2(1.7, 4.4) + vec2(T * .10, 0.)); c = mix(c, H(0xd8e2f8), bolt * .40);
        if (T > 1.55 && T < 1.78) { vec2 a = vec2(-.22, .95); float d = 1e3; for (float j = 0.; j < 9.; j++) { vec2 b = vec2(a.x + (mod(j, 2.) * 2. - 1.) * (.05 + .05 * h11(j)), a.y - .095); d = min(d, taper(p, a, b, .008 * (1. - j * .09), .006 * (1. - j * .09))); if (mod(j, 3.) < 1.) d = min(d, taper(p, b, b + vec2(.12 * (h11(j + 2.) - .3), -.12), .004, .0004)); a = b; } c += H(0x9cb4ff) * .5 * exp(-max(d, 0.) * 22.); c = mix(c, vec3(1.), cE(d)); }
        vec2 q = p + vec2(mix(0., .10, n), 0.) + M * .004; vec4 isle = lay(L1, Q1, q, 1.); isle.rgb *= 1. - .35 * bolt; c = over(c, isle); c += isle.a * H(0xffc860) * .5 * smoothstep(.45, .7, isle.r - isle.b) * (.6 + .4 * sin(T * 1.7));
        c = sea(c, L2, Q2, p, 0., bolt);
        for (float i = 0.; i < 9.; i++) {
          float h = h11(i + 2.), u = fract(h + T * (.045 + .03 * h11(i))), z = h11(i * 7.); vec2 a = vec2(mix(-1.15, 1.15, u) * mix(1., .6, n), .10 + .34 * h11(i * 3.) + .03 * sin(T + i)); float r = .075 + .12 * z * z; vec2 v = tu(p - a, .16 * sin(T * .7 + i)); if (max(abs(v.x), abs(v.y)) > r * .6) continue;
          float fr = mod(floor(T * 7. + i * 1.7), 9.); fr = fr < 1. ? 0. : fr < 2. ? 1. : fr < 3. ? 2. : fr < 4. ? 1. : 0.; vec4 g = part(L6, Q6, vec2(fr + .5, .5), vec2(.48), v, r); g.rgb *= 1. - .25 * bolt; c = over(c, g);
        }
        c = sea(c, L3, Q3, p, 1., bolt); c = sea(c, L4, Q4, p, 2., bolt);
        float spray = smoothstep(.62, .9, ns(vec2(p.x * 7. - T * 2., T * .9)) * .6 + ns(vec2(p.x * 40. - T * 5., p.y * 40. + T * 3.)) * .5) * smoothstep(.10, .0, abs(p.y + .27)); c = mix(c, H(0xdce8f8), spray * .5);
        c = sea(c, L5, Q5, p, 3., bolt);
        c = mix(c, H(0xc4cfe6), rain(p, 42., .22, 5.2, 1.) * .34); c = mix(c, H(0xdfe8f8), rain(p, 20., .24, 6.4, 7.) * .42);
        return c;
      }` },
      { art: ["gulls1_table", "gulls1_letter", "moth"], still: ["gulls1_table", "gulls1_letter"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float n = tall(), wav = .95 + .05 * ns(vec2(tw() * .7, 1.)); p /= 1. + .04 * K; vec3 c = back(L0, Q0, p);
        float r = length((p - vec2(.68, .72)) * vec2(.8, 1.)); c *= mix(vec3(.72, .66, .80), vec3(1.16, 1.06, .92), smoothstep(1.5, .25, r / wav));
        float in_ = rise(0., .7); vec2 q = tu(p - vec2(mix(-.0, .0, n), (1. - in_) * -.75), (1. - in_) * .5) + M * .010; vec4 s = lay(L1, Q1, q + vec2(.014, .022) * (1. + (1. - in_) * 3.), 1.); c = shade(c, s.a, vec3(.26, .16, .22), .75);
        vec4 l = lay(L1, Q1, q, 1.); l.rgb *= mix(vec3(.80, .74, .84), vec3(1.05, 1.0, .94), smoothstep(1.3, .3, r / wav)); c = over(c, l);
        float gl = abs(q.x + q.y * .6 - mix(-.9, .9, sat((T - 1.4) * .5))); c += l.a * H(0xffe8b0) * .20 * smoothstep(.10, .0, gl);
        vec2 to = vec2(-.19, .13), b = p - mix(vec2(-.75, .62), to, rise(.6, 2.7)) - .010 * vec2(sin(T * 2.), cos(T * 3.)) * smoothstep(3.2, 2.4, T); float f = T < 2.7 ? abs(sin(tw() * 1.25)) : .55 + .42 * sin(T * 1.5); b = tu(b, -.45);
        c = shade(c, fly(L2, Q2, b + vec2(-.012, .022) * (1. + smoothstep(3., .8, T) * 2.), .12, f).a, vec3(.35, .2, .22), .6); c += H(0xffc850) * .22 * exp(-length(b) * 8.); c = over(c, fly(L2, Q2, b, .12, f));
        c = blaze(c, p - vec2(.681, .717), .20, 3., H(0xe0601e), H(0xffbe3c), H(0xfffbe0)); c += H(0xffb050) * .30 * exp(-length(p - vec2(.68, .80)) * 4.) * wav;
        c += H(0xffdf80) * .7 * motes(p, 6., vec2(.05, .06), .16, 31.);
        return c;
      }` },
    ],

    /* the tenth twilight */
    twilight: [
      { art: ["twilight0_dark", "twilight0_lit", "moth"], still: ["twilight0_lit"], pic: `
      vec3 pic(vec2 p) {
        float n = K * 1.25 * 10., nr = tall(); p = view(p); p.x += (sat(n / 10.) * 2. - 1.) * .30 * nr; p /= 1. + .04 * K; float all_ = 1.;
        for (float i = 0.; i < 10.; i++) { float on = sat(n - i); if (on <= 0.) break; vec2 a = vec2((i - 4.5) * .145, .05 + .17 * pow(1. - abs(i - 4.5) / 4.5, .8)); vec2 d = p - a; d.x *= 1.9; float w = on * exp(-dot(d, d) * 5.5) * .75; all_ *= 1. - w; }
        float lit = sat((1. - all_) * 1.12 + sat(n / 10.) * .25), wav = .96 + .04 * ns(vec2(tw() * .6, 3.)); vec3 c = mix(back(L0, Q0, p), back(L1, Q1, p) * wav, lit);
        for (float i = 0.; i < 10.; i++) { float on = sat((n - i) * 1.6); if (on <= 0.) break; vec2 q = p - vec2((i - 4.5) * .145, -.022 + .17 * pow(1. - abs(i - 4.5) / 4.5, .8)); c += H(0xffa63c) * .16 * on * exp(-length(q - vec2(0., .05)) * 11.); c = blaze(c, q, .125 * on * (1. + .5 * smoothstep(1., .3, n - i)), i * 3., H(0xe0581e), H(0xffb830), H(0xfffbdc)); }
        float ten = sat(n - 9.6) * smoothstep(12.6, 10., n); c += H(0xffd469) * .5 * ten * exp(-abs(p.y - .12) * 6.); c = mix(c, H(0xfff2c0), .6 * haste(p, vec2(0., .12), floor(T * 10.), .5) * ten);
        for (float i = 0.; i < 9.; i++) { float h = h11(i * 2.7), u = T * (.13 + .05 * h) + h * 9., here = sat((n - i - .5) * 1.5); if (here <= 0.) break; vec2 a = vec2(sin(u * 1.7 + i) * .72, .31 + .11 * sin(u * 2.3 + i * 2.)); vec2 b = tu(p - a, sin(u * 3.) * .8); c += H(0xffc850) * .10 * here * exp(-length(b) * 14.); c = over(c, fly(L2, Q2, b, .045 + .035 * h, abs(sin(tw() * .9 + i))), here); }
        c += H(0xffd070) * .6 * motes(p, 6., vec2(.02, .07), .02 + .16 * sat(n / 10.), 13.);
        return c;
      }` },
      { art: ["twilight1_sky", "twilight1_garden", "twilight1_front", "moth", "petals"], still: ["twilight1_sky", "twilight1_garden", "twilight1_front"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); p /= 1.06 - .05 * K; float n = tall(); vec3 c = back(L0, Q0, p + vec2(T * .003, 0.) + M * .003); c += H(0xfff0b0) * .20 * beams(p, vec2(.0, 1.1), 7., 3.);
        c = over(c, wide(L1, Q1, p + M * .008)); c += H(0xffe08a) * .14 * exp(-length((p - vec2(0., .12)) * vec2(1., .8)) * 3.) * (.8 + .2 * sin(T * 1.3));
        for (float i = 0.; i < 16.; i++) {
          float h1 = h11(i * 2.7), u = T * (.10 + .05 * h1) + h1 * 9.; if (abs(i - 9.) < .5) c = over(c, wide(L2, Q2, p + vec2(.003 * sin(T * .9 + p.x * 4.), 0.) + M * .022)); vec2 a = vec2(sin(u * 1.3 + i) * mix(.85, .4, n), .16 + .24 * sin(u * 1.9 + i * 2.)); float rr = i < 9.5 ? .035 + .03 * h1 : .07 + .05 * h1; vec2 b = tu(p - a, sin(u * 3.) * .9); if (dot(b, b) > rr * rr * 2.) continue; c = over(c, fly(L3, Q3, b, rr, abs(sin(tw() * .8 + i))));
        }
        c = over(c, blossom(L4, Q4, p, 4.6, vec2(.05, -.09), .20, 5.)); c += H(0xfff4c0) * .8 * motes(p, 5., vec2(.03, .06), .22, 17.);
        c = mix(c, H(0xfffbe8), smoothstep(.7, 0., T));
        return c;
      }` },
    ],

    /* red against blue. S.x: 0 red comes down, 1 blue goes through it */
    witch: [
      { art: ["witch0_hall", "witch0_ring", "witch0_stakes"], still: ["witch0_hall", "witch0_ring"], pic: `
      vec3 pic(vec2 p) {
        float sx = S.x, nr = tall(), at = sx < .5 ? .05 : .12; p = view(p) + kick(at, .04) + kick(sx < .5 ? .7 : 9., .03); float s = mix(1., .60, nr), blue = sx * smoothstep(.1, .5, T);
        vec3 c = back(L0, Q0, p + M * .004); c *= mix(vec3(1.10, .74, .80), vec3(.70, .86, 1.30), blue); c = mix(c, c * .7, smoothstep(.4, .75, fb3(p * 3. + vec2(0., -T * .10))));
        vec2 mc = p - vec2(0., .06) + M * .008; float r = length(mc), z = 1.02 * s * (1. + .10 * nr) * pop(-.1, .35 + sx * -.4); float g = lay(L1, Q1, tu(mc, T * .16), z).a, slow = lay(L1, Q1, tu(mc, T * .16 + .02), z * 1.012).a;
        vec3 k = mix(H(0xff2a48), H(0x4ab8ff), blue); c += k * .34 * exp(-r * 3.2); c += k * slow * .35; c = mix(c, mix(H(0xffb0a8), H(0xdff4ff), blue), g * (.80 + .2 * sin(T * 3.)));
        for (float i = 0.; i < 7.; i++) {
          float t = T - i * .1 + sx * 9.; if (t < 0.) break; float f = i - 3., h = h11(i * 3.1 + 2.); vec2 a = vec2(f * .215 + (h - .5) * .03, .46 - abs(f) * .015) * vec2(mix(1., .52, nr), 1.), b = vec2(f * .125 + (h - .5) * .03, -.235 + .05 * h + .035 * abs(f)) * vec2(mix(1., .62, nr), 1.);
          float k1 = 1. - pow(1. - sat(t / .13), 3.), sh = sat(1. - (t - .13) * 2.5) * step(.13, t) * .012 * sin(t * 60.); vec2 d = normalize(b - a), tip = mix(a - d * .9, b, k1); float cut = sx > .5 ? sat((T - .16 - i * .02) * 1.6) : 0.;
          vec2 q = p - tip; float u = dot(q, d), v = dot(q, vec2(-d.y, d.x)) + sh; vec2 l = vec2(v, -u) / (.52 * mix(1., .98, nr));
          /* blue truth goes through them: the halves drift apart */
          float side = step(0., (p.y - b.y - .30) - (p.x) * .40); l += cut * vec2(.10 * (h - .5), side > .5 ? -.10 : .10) * (1. + h); float fade = 1. - sat((cut - .45) * 2.2);
          c += H(0xe8142e) * .30 * exp(-abs(v) * 26.) * step(-1.2, u) * step(u, 0.) * smoothstep(.45, .1, t) * (1. - sx);
          vec4 st = part(L2, Q2, vec2(i * .3 + .15, .6), vec2(.148, .60), l - vec2(0., .58), 1.); c = shade(c, part(L2, Q2, vec2(i * .3 + .15, .6), vec2(.148, .60), l - vec2(-.03, .55), 1.).a * fade, vec3(.25, .1, .16), .55); c = over(c, st, fade); c = mix(c, H(0xffe4e0), st.a * smoothstep(.30, .12, t) * .8 * (1. - sx));
          for (float j = 0.; j < 4.; j++) { float r1 = h11(i * 5. + j), zz = sat(t * 2.); if (zz > .98) break; vec2 o = b + vec2(cos(r1 * 3.1), sin(r1 * 3.1)) * zz * (.1 + .14 * h11(j + i)); c = mix(c, H(0xffb090), cE(star4(p - o, .034 * (1. - zz)))); }
        }
        if (sx > .5) {
          float k2 = rise(.02, .14), old = smoothstep(2.6, .9, T); vec2 a = vec2(-1.3, -.40), b = vec2(1.35, .62), e = mix(a, b, k2); vec2 br = brush(p, a, e, .10, 4., .1 + .5 * (1. - old));
          c = mix(c, H(0x031a4a), brush(p + vec2(-.012, .022), a, e, .12, 4., .05).x * .8 * old); c = mix(c, br.y > .6 ? H(0xeafaff) : br.y > .28 ? H(0x58c4ff) : H(0x1677f0), br.x * max(old, .0)); c += H(0x2a8cff) * .35 * exp(-abs(dot(p - a, normalize(vec2(-(b - a).y, (b - a).x)))) * 9.) * old;
          for (float j = 0.; j < 16.; j++) { float r1 = h11(j * 3.7), zz = sat((T - .1) * .9); if (zz > .98) break; vec2 o = mix(a, b, .3 + .4 * h11(j + 2.)) + vec2(cos(r1 * TAU), sin(r1 * TAU)) * (1. - pow(1. - zz, 3.)) * .46 * (.4 + r1); c = mix(c, mod(j, 3.) < 1. ? H(0xff8a90) : H(0xdff4ff), cE(star4(tu(p - o, T * (r1 - .5) * 3.), .058 * (1. - zz)))); }
          if (T > .1 && T < .18) c = vec3(1.) - c; c = mix(c, H(0x9cdcff), .9 * haste(p, vec2(0., .06), floor(T * 9.), .42) * smoothstep(1.1, .2, T));
        }
        c += k * .5 * motes(p, 6., vec2(.02, sx > .5 ? .06 : .16), .2, 21.);
        return c;
      }` },
      { art: ["witch1_room", "witch1_cup", "moth"], still: ["witch1_room", "witch1_cup"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); p /= 1. + .05 * K; vec3 c = back(L0, Q0, p + M * .003);
        /* the rain is outside: only on the panes */
        float pane = step(abs(p.x - .06), .37) * step(.06, p.y) * smoothstep(-.02, .03, c.g - c.r); c = mix(c, H(0xdcf0ec), pane * (rain(p, 44., .14, 4.2, 3.) * .5 + rain(p * 1.6, 60., .10, 5., 9.) * .28));
        vec2 g = p * vec2(26., 9.); g.y += T * .35 * (.5 + h11(floor(g.x))) + h11(floor(g.x) + 3.) * 9.; vec2 f = fract(g) - .5; float dr = length((f - vec2((h21(floor(g)) - .5) * .5, 0.)) * vec2(1., .55 * 26. / 9. * .5)) - .10 * step(.55, h21(floor(g) + 4.)); c = mix(c, H(0xf4fffb), pane * .6 * smoothstep(.04, -.02, dr) * step(.55, h21(floor(g) + 4.)));
        vec2 q = p + M * .008; c = over(c, lay(L1, Q1, q, 1.));
        vec2 t = q - vec2(-.033, -.116); float tea = length(t * vec2(1., 3.6)); c += H(0xffe0a0) * .30 * smoothstep(.10, .0, abs(tea - .055 - .012 * sin(T * 1.4 + t.x * 30.))) * smoothstep(.135, .10, tea) * smoothstep(-.1, .1, t.x + t.y * 3.);
        for (float i = 0.; i < 3.; i++) { float u = t.y - .015; float x = (i - 1.) * .045 + .035 * sin(u * 13. - T * 1.5 + i * 2.) * sat(u * 5.) + .03 * (ns(vec2(u * 5. - T * .8, i * 7.)) - .5) * sat(u * 4.); float wd = (.008 + .040 * u) * smoothstep(0., .06, u) * smoothstep(.40 + .05 * i, .06, u); c = mix(c, H(0xfffaf4), .42 * smoothstep(wd, wd * .3, abs(t.x - x)) * step(.001, wd)); }
        vec2 to = vec2(-.205, -.012), b = q - mix(vec2(.55, .62), to, rise(1.2, 3.8)) - .010 * vec2(sin(T * 2.), cos(T * 2.7)) * smoothstep(4.4, 3.4, T); float fl = T < 3.8 ? abs(sin(tw() * 1.15)) : .42 + .5 * abs(sin(T * 1.1)); b = tu(b, .35); c += H(0xffd060) * .16 * exp(-length(b) * 12.); c = over(c, fly(L2, Q2, b, .075, fl));
        c *= .97 + .05 * ns(vec2(T * .5, 2.)); return c;
      }` },
    ],

    /* ---------- Amphoreus: the Flame-Chase ---------- */
    chase: [
      { art: ["chase0_sky", "chase0_dark", "chase0_lit"], still: ["chase0_sky", "chase0_lit"], pic: `
      const float FX[6] = float[6](.6052, .4111, .3043, .2312, .1801, .1421), FY[6] = float[6](.6992, .5135, .4112, .3412, .2924, .2560), FT[6] = float[6](.8721, .6310, .4982, .4073, .3439, .2966);
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p /= 1. + .07 * K; p.y += .05 * (1. - nr); float y0 = .1194, n = min(K * 1.25, 1.) * 12. + nr * 2. * sat(T), full = smoothstep(9., 12., n); vec3 c = back(L0, Q0, p + M * .002); c += stars(p + 2., 18., .22) * step(.1, p.y) * .7;
        float all_ = 1.; for (int i = 0; i < 6; i++) for (float s = -1.; s < 2.; s += 2.) { float id = float(i) * 2. + (s > 0. ? 1. : 0.), on = sat(n - id); if (on <= 0.) continue; float z = FX[i] / .6052; vec2 d = (p - vec2(s * FX[i], y0 + .06 * z)) / z; all_ *= 1. - .92 * on * exp(-d.x * d.x * 9. - d.y * d.y * .9); }
        float lit = sat(1. - all_ + full * .25), wav = .97 + .03 * ns(vec2(tw() * .5, 1.)); c = over(c, mix(wide(L1, Q1, p), wide(L2, Q2, p) * wav, lit)); c += H(0xffb458) * .12 * lit * smoothstep(.5, -.3, p.y);
        /* the last door: it brightens with every flame */
        vec2 e = p - vec2(0., .20); float er = length(e); c += H(0xffe6a8) * (.10 + .75 * full) * exp(-er * (13. - 5.5 * full)); c += H(0xffedc0) * .30 * full * beams(vec2(e.x, abs(e.y)), vec2(0.), 6., 2.) * exp(-er * 4.); c = mix(c, H(0xfffbe8), cE(star4(e, .17 * full)) * step(.01, full));
        if (p.y < y0) { vec2 g = floorAt(p, y0, .456); float head = 1.1 + n * .55, on = smoothstep(head + .2, head - .5, g.y); float a = abs(g.x); float run = smoothstep(.034, .022, a) * on; c += H(0xffa030) * .28 * on * exp(-a * 9.); c = mix(c, H(0xffc64a), run * (.65 + .35 * step(.35, ns(vec2(g.x * 30., g.y * 2.4 - T * 7.))))); c = mix(c, H(0xfffbe0), smoothstep(.012, .007, a) * on); }
        for (int i = 5; i > -1; i--) for (float s = -1.; s < 2.; s += 2.) { float id = float(i) * 2. + (s > 0. ? 1. : 0.), on = sat((n - id) * 1.5); if (on <= 0.) continue; float h = (FT[i] - FY[i]) * 1.75; vec2 q = p - vec2(s * FX[i], FY[i] - h * .02); c += H(0xffa940) * .20 * on * exp(-length(q - vec2(0., h * .4)) / h * 1.5); c = blaze(c, q, h * on * (1. + .4 * smoothstep(1., .4, n - id)), id * 4., H(0xe8602a), H(0xffbe38), H(0xfffbe0)); }
        c += H(0xffc060) * .7 * motes(p, 5., vec2(.02, .14), .05 + .02 * n, 3.);
        return c;
      }` },
      { art: ["chase1_page", "chase1_sky", "khas0_land_dawn", "khas0_mid_dawn", "khas0_front_dawn", "khas0_sails"], still: ["chase1_page"], pic: `
      vec4 wheat(sampler2D t, vec4 q, vec2 p, float amp, float s) { float wind = sin(p.x * 3.4 - T * 1.5 + s + 2.2 * ns(vec2(p.x * 2., T * .3 + s))); p.x += amp * (wind + .35 * sin(T * 3.1 + p.x * 21. + s)) * sat((p.y + .62) * 1.6); vec4 c = wide(t, q, p); c.rgb *= 1. + .13 * smoothstep(.2, 1., wind); return c; }
      vec3 pic(vec2 p) {
        p = view(p); float nr = tall(), kz = mix(1.02, .60, nr); vec2 pg = (p - vec2(0., mix(-.10, .10, nr))) / (kz * (1. + .06 * K)); float t = tw() / 12.;
        float fr = dot(p, normalize(vec2(1., .55))) + .16 * ns(p * 3. + 4.) + .07 * ns(p * 11.) + .022 * ns(vec2(p.x * 40. + t * 2., p.y * 40. - t * 5.)), k = mix(-1.35, 1.75, pow(sat(T / 4.6), 1.25)), d = fr - k; vec3 c;
        if (d > .0) {
          c = H(0x241a34) * (.8 + .4 * ns(vec2(p.x * 3. + ns(p * 3.) * .7, p.y * 26.))); vec4 s = lay(L0, Q0, pg + vec2(-.02, .028), 1.); c = mix(c, c * .35, s.a); c = over(c, lay(L0, Q0, pg, 1.));
          c *= mix(1., .60 + .4 * smoothstep(.0, .5, d), .8); c = mix(c, c * H(0xc87c3c), smoothstep(.20, .05, d) * .85); c = mix(c, H(0x2c140c), smoothstep(.075, .040, d + .02 * ns(p * 30.))); c = mix(c, H(0xe84a14), smoothstep(.034, .026, d)); c = mix(c, H(0xffa830), smoothstep(.022, .016, d)); c = mix(c, H(0xfff4c0), smoothstep(.009, .004, d)); c += H(0xff8428) * .55 * exp(-d * 9.);
        } else {
          c = back(L1, Q1, p + M * .003); c += H(0xffe8b0) * .30 * exp(-length(p - vec2(-.3, .08)) * 3.); c = over(c, wide(L2, Q2, p)); c = over(c, lay(L5, Q5, tu(p - vec2(-.1599, .2180), T * .5), .1623)); c = over(c, wheat(L3, Q3, p, .006, 0.)); c = over(c, wheat(L4, Q4, p + M * .014, .014, 2.));
          c += H(0xffe2a0) * .14 * beams(p, vec2(-.4, .8), 6., 3.); c = mix(c, H(0xfff6d8), smoothstep(-.10, .0, d) * .85);
        }
        for (float i = 0.; i < 22.; i++) { float h = h11(i * 3.1), u = fract(h + T * (.35 + .3 * h)); vec2 n = normalize(vec2(1., .55)); vec2 a = n * (k - .08) + vec2(-n.y, n.x) * (h11(i + 5.) - .5) * 2.2 + vec2(-.12 + .1 * sin(T * 3. + i), .55) * u; float r = length(p - a); c = mix(c, h > .5 ? H(0xffc84a) : H(0xf0672a), cE(r - (.004 + .005 * h11(i + 2.)) * (1. - u))); if (mod(i, 3.) < 1.) c = mix(c, H(0x2c1a18), cE(box(tu(p - a - vec2(.03, .02), T * 2. + i), vec2(.012, .006) * (1. - u)) )); }
        vec2 f = petals(p, 7., vec2(.1, .16), .18, 5.); c = mix(c, mix(H(0xffb3cf), H(0xffd469), f.y), f.x * sat(-d * 6.));
        return c;
      }` },
    ],

    /* the Law, and the piece that jumps */
    cerydra: [
      { art: ["cery0_hall", "cery0_knight"], still: ["cery0_hall", "cery0_knight"], pic: `
      const mat3 BP = mat3(.23867, .06778, .06430, -.13039, .12405, .11775, -.10830, -.23205, 1.), PB = mat3(3.22680, -1.76292, .00012, 2.50781, 5.23623, -.77783, .93138, 1.02413, .81952);
      vec3 on_(vec2 b) { vec3 h = BP * vec3(b, 1.); return vec3(h.xy / h.z, 1.182 / h.z); }
      vec2 cell_(float n) { return n < .5 ? vec2(0, 2) : n < 1.5 ? vec2(2, 1) : n < 2.5 ? vec2(0, 0) : n < 3.5 ? vec2(1, 2) : n < 4.5 ? vec2(2, 0) : n < 5.5 ? vec2(0, 1) : n < 6.5 ? vec2(2, 2) : n < 7.5 ? vec2(1, 0) : vec2(0, 2); }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p -= vec2(0., mix(.035, .14, nr)); p /= mix(1.03, .92, nr) + .05 * K; vec3 c = back(L0, Q0, p); float st = T * 1.9, n = min(floor(st), 8.), u = n > 7.5 ? 0. : fract(st);
        vec3 h = PB * vec3(p, 1.); vec2 g = h.xy / h.z; float in_ = max(abs(g.x - 1.), abs(g.y - 1.)) - 1.5; vec2 A_ = cell_(n), B_ = cell_(min(n + 1., 8.)); float s = u * u * (3. - 2. * u); vec2 now = mix(A_, B_, s);
        if (in_ < 0.) {
          vec2 f = floor(g + .5), q = g - f; float seen = 0., last = 9.; for (float i = 0.; i < 8.; i++) if (i <= n && all(lessThan(abs(cell_(i) - f), vec2(.5)))) { seen = 1.; last = st - i; } float ed = max(abs(q.x), abs(q.y));
          if (seen > .5) { float fl = ns(vec2((q.x + q.y) * 9. + (q.x - q.y) * 5., tw() * .5)); c = mix(c, H(0x3aa0ff), .30 + .4 * smoothstep(1., 0., last)); c = mix(c, H(0x49b6ff), smoothstep(.30, .42, ed + .07 * fl)); c = mix(c, H(0xe4f8ff), smoothstep(.41, .46, ed + .05 * fl)); }
          if (max(abs(f.x - 1.), abs(f.y - 1.)) < .5) { vec2 r = tu(q, T * .4); float law = min(abs(abs(r.x) + abs(r.y) - .34) - .016, abs(max(abs(r.x), abs(r.y)) - .24) - .016); law = min(law, star4(r, .17)); c = mix(c, H(0xffdc7c), smoothstep(.014, -.004, law) * (.75 + .25 * sin(T * 3.))); c += H(0xffc860) * .18 * exp(-length(q) * 5.); }
          c = mix(c, c * .45, .8 * smoothstep(.30, .16, length((g - now) * vec2(1., 1.2)) * (1. + .6 * sin(s * PI))));
        }
        for (float i = 0.; i < 8.; i++) { if (i > n) break; vec3 a = on_(cell_(i)), b = on_(cell_(i + 1.)); vec2 e = i + 1. > n ? mix(a.xy, b.xy, s) : b.xy; float d = seg(p, a.xy, e); c += H(0x2f8dff) * .16 * exp(-d * 60.); c = mix(c, H(0xbfeaff), cE(d - .0024)); if (n > 7.5) c = mix(c, H(0xffe9a8), cE(d - .0014)); }
        for (float m = -1.; m < 2.; m += 2.) { vec2 q = p - vec2(m * .4975, .252); c += H(0x3a94ff) * .22 * exp(-length(q - vec2(0., .06)) * 9.); c = blaze(c, q, .17, 4. + m, H(0x1f6cf0), H(0x6cc8ff), H(0xf4fdff)); }
        vec3 at = on_(now); vec2 q = p - at.xy - vec2(0., .15 * sin(s * PI)); q = tu(q, -.20 * sin(s * TAU) * sign(B_.x - A_.x + .01)) / at.z; float lift = sin(s * PI);
        for (float i = 0.; i < 4.; i++) { vec2 o = i < 1. ? vec2(-.010, .212) : i < 2. ? vec2(-.036, .186) : i < 3. ? vec2(-.050, .148) : vec2(-.052, .108); c = blaze(c, tu(q - o, .75 + .28 * i), .095 - .010 * i, i * 3. + 1., H(0x1c64e8), H(0x5cc0ff), H(0xf0fcff)); }
        c = over(c, lay(L1, Q1, q + vec2(0., -.034), 1.)); float hit = T * 1.9 - floor(T * 1.9); if (n > .5 && u < .22 && n < 8.5) for (float i = 0.; i < 6.; i++) { float a = i * 1.05 + n, z = u / .22; vec2 o = on_(A_).xy + vec2(cos(a), sin(a) * .5) * (.03 + .10 * z); c = mix(c, H(0xd8f2ff), cE(star4(p - o, .030 * (1. - z)))); }
        c += H(0x7cc8ff) * .7 * motes(p, 5., vec2(.02, .10), .16, 9.);
        return c;
      }` },
      { art: ["cery1_hall", "cery1_piece", "cery1_beam", "cery1_pan", "cery1_coin"], still: ["cery1_hall", "cery1_piece"], pic: `
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p.y += .115 * (1. - nr) - .06 * nr; p /= .98 + .04 * K; vec3 c = back(L0, Q0, p + M * .003); c += H(0xbfe4ff) * .26 * beams(p, vec2(.0, .9), 7., 4.) * smoothstep(-.5, .5, p.y);
        float s = mix(1., .80, nr), w = .075 * sin(T * 1.1); vec2 o = vec2(0., .235); 
        /* the flame of the Law stands behind the crown */
        c += H(0x2b86ff) * .30 * exp(-length((p - vec2(0., .42)) * vec2(1., .8)) * 4.); for (float i = 0.; i < 5.; i++) { float f = abs(i - 2.); c = blaze(c, tu(p - vec2((i - 2.) * .062, .30), (i - 2.) * .16), (.40 - .07 * f) * rise(.25 + f * .12, .9 + f * .12), i * 5., H(0x1c64ea), H(0x54bcff), H(0xeefcff)); }
        c = over(c, lay(L2, Q2, tu(p - o + M * .004, w), s));
        for (float m = -1.; m < 2.; m += 2.) {
          vec2 e = o + tu(vec2(m * .46 * s, 0.), -w), q = tu(p - e + M * .004, .10 * sin(T * 1.1 + .8) * m * .5); vec2 b = q - vec2(0., -.245 * s); c += H(0x3a94ff) * .24 * exp(-length(b - vec2(0., .06)) * 9.);
          c = blaze(c, b, .27 * s, m * 3. + 9., H(0x1f6cf0), H(0x6cc8ff), H(0xf4fdff)); c = over(c, lay(L3, Q3, q, s));
        }
        c = shade(c, lay(L1, Q1, p + vec2(-.03, .012), 1.).a, vec3(.35, .40, .62), .5); vec4 k = lay(L1, Q1, p + M * .010, 1.); k.rgb += k.a * H(0x5cb4ff) * .16 * smoothstep(.10, .55, p.y); c = over(c, k); float gl = abs(p.x + p.y * .5 - mix(-.5, .9, fract(T * .16))); c += k.a * .22 * smoothstep(.05, 0., gl);
        float t = T * 1.1, y = .50 - pow(fract(t * .33) * 2. - 1., 2.) * .62, sp = cos(tw() * .8), face = step(0., sp), fl = max(abs(sp), .10), kz = .50; vec2 v = p - vec2(mix(-.265, -.25, nr), y); v.y /= fl; c = shade(c, part(L4, Q4, vec2(face > .5 ? .12 : .36, .12), vec2(.118), v + vec2(-.012, .02), kz).a, vec3(.3, .3, .5), .4); c = over(c, part(L4, Q4, vec2(face > .5 ? .12 : .36, .12), vec2(.118), v, kz)); c = mix(c, H(0xffffff), cE(star4(p - vec2(mix(-.265, -.25, nr) + .03, y + .03), .055)) * step(.93, abs(sp)));
        c += H(0x7cd8ff) * .7 * motes(p, 5., vec2(0., .10), .18, 41.);
        return c;
      }` },
    ],

    /* wheat, fire, dawn */
    khaslana: [
      { art: ["khas0_sky", "khas0_land", "khas0_mid", "khas0_front", "khas0_sails"], pic: `
      vec4 wheat(sampler2D t, vec4 q, vec2 p, float amp, float s) { float wind = sin(p.x * 3.4 - T * 1.5 + s + 2.2 * ns(vec2(p.x * 2., T * .3 + s))); p.x += amp * (wind + .35 * sin(T * 3.1 + p.x * 21. + s)) * sat((p.y + .62) * 1.6); vec4 c = wide(t, q, p); c.rgb *= 1. + .13 * smoothstep(.2, 1., wind); return c; }
      vec3 pic(vec2 p) {
        p = view(p); p.x -= .10 * tall(); p /= 1. + .05 * K; vec3 c = back(L0, Q0, p + vec2(T * .004, 0.) + M * .003); c += H(0xfff0c0) * .14 * beams(p, vec2(-.8, .9), 6., 5.);
        for (float i = 0.; i < 4.; i++) { vec2 a = vec2(-.9 + T * .05 + i * .06, .34 + .02 * i + .012 * sin(T * 1.2 + i * 2.)), q = (p - a) / .020; float b = sin(floor(T * 9.) * .9 + i * 2.), x = abs(q.x); c = mix(c, H(0xffffff), cE(max(abs(q.y - b * .55 * x * (1.5 - x)) - .16 * (1.05 - x), x - 1.) * .020)); }
        c = over(c, wide(L1, Q1, p + M * .006)); vec2 hub = p - vec2(-.1599, .2180) + M * .006; c = shade(c, lay(L4, Q4, tu(hub + vec2(-.014, .018), T * .5), .1623).a * wide(L1, Q1, p).a, vec3(.62, .62, .80), .6); c = over(c, lay(L4, Q4, tu(hub, T * .5), .1623));
        c = over(c, wheat(L2, Q2, p + M * .010, .006, 0.)); c = over(c, wheat(L3, Q3, p + M * .022, .015, 2.));
        c += H(0xfff2b8) * .7 * motes(p, 5., vec2(.12, .03), .24, 15.); vec2 f = petals(p, 8., vec2(.16, .02), .07, 5.); c = mix(c, mix(H(0xffe9a0), H(0xe8b04c), f.y), f.x);
        return c;
      }` },
      { art: ["khas1_sky", "khas1_far", "khas1_near", "khas_sword"], pic: `
      /* a wall of fire: tongues side by side, y0 where they stand, a how high they go, wd how wide */
      vec3 wall(vec3 c, vec2 p, float y0, float a, float wd, float seed, vec3 d, vec3 m, vec3 h) { if (p.y > y0 + a * 1.5 || p.y < y0 - a * .5) return c; c += d * .30 * exp(-abs(p.y - y0 - a * .15) / a * 3.2); for (float row = 0.; row < 2.; row++) { float w2 = wd * (row < 1. ? 1. : 1.7), at = floor(p.x / w2 + row * .5); for (float j = -1.; j < 2.; j++) { float i = at + j, s = i + seed + row * 40., r = h11(s * 1.7), k = h11(s * 3.1 + 2.); vec2 q = p - vec2((i + .5 - row * .5 + (k - .5) * .7) * w2, y0 + (r - .5) * a * .7 - row * a * .12); float hi = a * (row < 1. ? .35 + .45 * k : .60 + .65 * k * k) * (.86 + .14 * sin(T * (3. + 2. * r) + i * 2.)); c += m * .34 * exp(-length(q * vec2(1., 2.6)) / hi * 4.2); c = blaze(c, q, hi, s * 3., d, m, h); c = blaze(c, q - vec2(hi * .24 * (r - .5) + .20 * hi, -.02 * hi), hi * .55, s * 5. + 1., d, m, h); } } return c; }
      float rune(vec2 q, float i) { float h = h11(i * 3.3 + 1.), k = h11(i * 7.1), d = abs(q.x) + step(.62, abs(q.y)) * .3; d = min(d, seg(q, vec2(0., .55), vec2(h > .5 ? .5 : -.5, .1))); d = min(d, seg(q, vec2(0., k > .5 ? .0 : -.5), vec2(h > .3 ? -.5 : .5, k > .5 ? -.45 : -.1))); return d; }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p.x -= .16 * nr; p.y += .05 * (1. - nr); p /= 1. + .05 * K; vec3 c = back(L0, Q0, p + vec2(0., .15 * (1. - nr)) + M * .002); float wav = .9 + .1 * ns(vec2(tw() * .4, 2.)); c *= .92 + .22 * fb3(p * vec2(2., 4.) - vec2(T * .10, T * .06)); c += H(0xff7a20) * .20 * wav * exp(-abs(p.y - .10) * 5.);
        c = over(c, wide(L1, Q1, p + M * .005)); c = wall(c, p, -.055, .17, .10, 3., H(0x9c2a1c), H(0xe05a1c), H(0xffa83c));
        c += H(0xff6a1c) * .16 * wav; c = over(c, wide(L2, Q2, p + M * .012), step(Q2.z, p.y + M.y * .012)); c = wall(c, p, -.33, .33, .21, 9., H(0xb83418), H(0xf4801c), H(0xffd860));
        vec2 at = vec2(mix(.15, -.05, nr), .0), d = tu(p - at + M * .024, .14 + .006 * sin(T * .8)); d.y -= .03; float s = 1.02; vec2 l = d / s; c = shade(c, lay(L3, Q3, l + vec2(-.03, .02), 1.).a, vec3(.25, .10, .16), .6); c += H(0xffb040) * .26 * wav * exp(-length(l - vec2(0., .13)) * 5.); vec4 w = lay(L3, Q3, l, 1.);
        if (w.a > .01 && l.y < .06) { float in_ = .026 * sat((l.y + .66) / .2), y = (l.y + .52) / .062, i = floor(y); if (l.y < .0 && l.y > -.52 && abs(l.x) < .024) { vec2 q = vec2(l.x / .024, (fract(y) - .5) * 2.4); float r = rune(q, i), g = .55 + .45 * sin(T * 2.4 - i * .8); w.rgb = mix(w.rgb, H(0xffd87c), smoothstep(.20, .10, r) * g * w.a); w.rgb += H(0xffa030) * .30 * g * exp(-r * 3.) * w.a; } float sh = abs(l.y + l.x * 1.6 + .62 - 1.1 * fract(T * .20)); w.rgb += w.a * H(0xfff4e0) * .55 * smoothstep(.05, .0, sh); }
        w.rgb += w.a * H(0xff7a24) * .18 * wav * smoothstep(-.1, -.7, l.y); c = over(c, w); c = mix(c, H(0xfff6d8), cE(star4(l - vec2(0., .135), .062 + .012 * sin(T * 2.))) * .92);
        c = wall(c, p + vec2(T * .01, 0.), mix(-.60, -.66, nr), .58, .33, 21., H(0xc83c14), H(0xff9428), H(0xffe880));
        for (float i = 0.; i < 26.; i++) { float h = h11(i * 3.1), u = fract(h + T * (.12 + .18 * h)); vec2 a = vec2((h11(i + 5.) - .5) * 2. * edge() + .10 * sin(T * 1.6 + i), -.45 + u * 1.15); vec2 q = p - a; c += H(0xff7a20) * .20 * exp(-length(q) * 90.) * (1. - u); c = mix(c, h > .5 ? H(0xffe890) : H(0xff9440), cE(length(q * vec2(1., .6)) - (.003 + .005 * h11(i + 9.)) * (1. - u * .6))); }
        return c;
      }` },
      { art: ["khas2_night", "khas2_dawn", "khas_sword"], still: ["khas2_dawn"], pic: `
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p) + kick(1.5, .05); float up = rise(1.46, 2.5), hit = 1.45; vec3 n = back(L0, Q0, p + M * .003); n += stars(p, 18., .25) * .8 * step(-.1, p.y);
        /* the sky is cut open from the blade outward */
        float rag = .05 * ns(vec2(p.y * 9., 2.)) + .03 * ns(vec2(p.y * 31., 5.)), op = max(0., T - hit) * 1.5, ed = op * op * 1.6 + op * .5 - abs(p.x) - rag; vec3 c = n;
        if (T > hit) { vec3 d = back(L1, Q1, vec2(p.x - sign(p.x) * .10 * (1. - up), p.y) + M * .003); d += H(0xfff0b8) * .34 * beams(p, vec2(0., 1.), 8., 5.) * up; c = mix(n, d, ov(ed, 0., .004)); c = mix(c, H(0xfffbe6), smoothstep(.05, .0, abs(ed)) * step(op, 1.6)); }
        for (float i = 0.; i < 12.; i++) { float h = h11(i * 1.9), s = mod(i, 2.) * 2. - 1., k = sat(T / 1.5 - h * .25); if (k <= 0. || k >= 1.) continue; vec2 fr = vec2(s * (.55 + .5 * h) * mix(1., .55, nr), -.42 + .8 * h11(i + 3.)), to = vec2(0., .02), a = mix(fr, to, k * k) + vec2(0., .1 * sin(k * PI)), d = normalize(to - fr + vec2(0., .2 * cos(k * PI))); vec2 q = p - a; c += H(0xff9030) * .22 * exp(-length(q) * 14.); q = vec2(-dot(q, vec2(-d.y, d.x)), -dot(q, d)); c = blaze(c, q + vec2(0., .03), .20 * (1. - .4 * k), i * 3., H(0xe8501e), H(0xffb52e), H(0xfff6cf)); }
        float grow = rise(1.42, 1.75), after = smoothstep(4.2, 2.2, T); vec2 g = p - vec2(0., mix(-.02, .04, nr)) + M * .012;
        if (T > 1.4) { c += H(0xffd464) * (.30 + .35 * after) * exp(-abs(p.x) * 9.) * grow; float r = length(p - vec2(0., -.1)); c = mix(c, H(0xfff4c4), cE(abs(r - (T - 1.44) * 1.4) - .010 * after) * step(.02, after) * smoothstep(2.3, 1.5, T)); for (float m = -1.; m < 2.; m += 2.) { c = blaze(c, tu(g - vec2(m * .055, -.20), -m * .06), (.56 + .06 * m) * grow, 4. + m * 3., H(0xf06818), H(0xffc638), H(0xfffbe4)); } c = blaze(c, g - vec2(0., -.15), .72 * grow, 14., H(0xff9a24), H(0xffde6c), H(0xfffdf0)); }
        vec2 l = vec2(g.x, -g.y) / .69; vec4 w = lay(L2, Q2, l, 1.); w.rgb = mix(w.rgb, mix(w.rgb, H(0xfff2c0) * w.a, .30), grow); if (l.y < .04 && w.a > .01) { float mid = abs(l.x); w.rgb = mix(w.rgb, H(0xffe08a) * w.a, smoothstep(.030, .016, mid) * grow); w.rgb = mix(w.rgb, H(0xfffef4) * w.a, smoothstep(.013, .006, mid) * grow); float sh = abs(l.y + .74 - .9 * fract(T * .3)); w.rgb += w.a * .5 * smoothstep(.05, 0., sh); } c = over(c, w);
        c = mix(c, H(0xfffef2), cE(star4(g - vec2(0., -.093), .055 + .10 * grow * (.3 + .7 * after)))); c += H(0xffcc52) * (.10 + .14 * grow) * exp(-length(g - vec2(0., -.093)) * 5.);
        if (T > hit && T < 1.54) c = mix(H(0xfffdf0), H(0x1c0f36), w.a); c = mix(c, H(0xfffdf0), .85 * haste(p, vec2(0., .02), floor(T * 9.), .40) * step(1.5, T) * smoothstep(2.6, 1.6, T));
        c += H(0xffe694) * .9 * motes(p, 5., vec2(.05, .16), .24, 61.) * max(up, .3); vec2 f = petals(p, 7., vec2(.1, .16), .20, 9.); c = mix(c, mix(H(0xfff0b8), H(0xf8c860), f.y), f.x * up);
        return c;
      }` },
    ],

    /* ripples of things past */
    cyrene: [
      { art: ["cyr0_sky", "cyr0_l", "cyr0_r", "petals"], pic: `
      vec4 group(sampler2D t, vec4 q, vec2 p, vec2 at, float s, float y0, vec3 tint) { vec4 g = lay(t, q, p - at, s); float foot = at.y - .20 * s; if (p.y < foot + .012) { vec2 m = vec2(p.x + .010 * sin(p.y * 90. + T * 2.4) * sat((foot - p.y) * 14.), 2. * foot - p.y); vec4 r = lay(t, q, m - at, s); r.rgb = mix(r.rgb, tint * r.a, .30); r *= .62 * smoothstep(foot - .34 * s, foot, p.y); g = r * (1. - g.a) + g; } return g; }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); float y0 = -.045; vec3 c;
        float up_ = .065 * (1. - nr); if (p.y > y0) { c = back(L0, Q0, p + vec2(0., up_) + M * .002); c += stars(p, 19., .18) * .8 * smoothstep(.0, .4, p.y); vec2 m = p - vec2(-.08, .42 - up_); c += H(0xffe8b0) * .20 * exp(-length(m) * 4.5) * (.9 + .1 * sin(T * 1.1)); c = mix(c, H(0xffffff), cE(star4(tu(p - vec2(.20, .40), .2), .035 * (.6 + .4 * sin(T * 2.)))) + cE(star4(p - vec2(-.42, .36), .026 * (.6 + .4 * sin(T * 1.6 + 2.))))); }
        else {
          vec2 g = floorAt(p, y0 + .003, .16); float w = ns(vec2(g.x * 2.4 + T * .18, g.y * 5. - T * .3)) - .5, w2 = ns(vec2(g.x * 9. - T * .3, g.y * 16. - T * .8)) - .5; float dy = (y0 - p.y); vec2 m = vec2(p.x + (w * .05 + w2 * .018) * sat(dy * 9.), 2. * y0 - p.y + w * .05 * sat(dy * 6.)); c = back(L0, Q0, m * vec2(1., 1.02) + vec2(0., up_)); c = mix(c * vec3(.93, .90, .99), H(0xf4d0e0), .16);
          c = mix(c, H(0xffffff), .42 * smoothstep(.20, .30, w + w2 * .3) * sat(dy * 10.)); c = mix(c, c * vec3(.80, .74, .92), .5 * smoothstep(-.18, -.30, w + w2 * .3) * sat(dy * 10.));
          c += H(0xfff0c0) * .55 * exp(-abs(p.x + .08 + w * .10) * 15.) * smoothstep(.40, .66, ns(vec2(p.x * 20., g.y * 11. - T * 2.))) * smoothstep(-.6, y0, p.y);
          for (float i = 0.; i < 4.; i++) { float s = T * .30 + i * .25, u = fract(s), h1 = h11(i * 3. + floor(s) * 7.); vec2 o = vec2((h1 - .5) * mix(1.5, .7, nr), .55 + .6 * h11(h1 * 9.)); vec2 v = g - o; float r = length(v), arc = step(.40, ns(vec2(atan(v.y, v.x) * 2.2 + i * 5., 2.))); c = mix(c, H(0xffffff), .85 * arc * smoothstep(.022, .008, abs(r - u * .45)) * (1. - u)); }
        }
        c = mix(c, H(0xffeef0), .55 * exp(-abs(p.y - y0) * 26.));
        c = over(c, group(L1, Q1, p + M * .006, vec2(mix(-.46, -.27, nr), .02), mix(1.0, .74, nr), y0, H(0xf4c4e0))); c = over(c, group(L2, Q2, p + M * .012, vec2(mix(.40, .23, nr), .02), mix(1.22, .92, nr), y0, H(0xf4c4e0)));
        for (float i = 0.; i < 5.; i++) { float h = h11(i * 4.1), t = fract(T * .35 + h); vec2 a = i < 2. ? vec2(mix(-.46, -.27, nr) + (h - .5) * .2, .02 + .1 * h) : vec2(mix(.40, .23, nr) + (h - .5) * .3, .05 + .2 * h11(i)); c = mix(c, H(0xffffff), cE(star4(p - a, .055 * sin(t * PI)))); }
        c = over(c, blossom(L3, Q3, p, 5.2, vec2(.07, -.05), .26, 7.)); c = over(c, blossom(L3, Q3, p + M * .02, 2.6, vec2(.10, -.08), .24, 2.)); c += H(0xffeef8) * .6 * motes(p, 5., vec2(.05, .02), .18, 71.);
        return c;
      }` },
      { art: ["cyr1_sky", "cyr1_field", "cyr1_front", "cyr1_pages", "petals"], still: ["cyr1_sky", "cyr1_field", "cyr1_front"], pic: `
      vec4 sway(sampler2D t, vec4 q, vec2 p, float amp, float s) { float w = sin(p.x * 3.2 - T * 1.3 + s + 2.4 * ns(vec2(p.x * 2., T * .3 + s))); p.x += amp * (w + .3 * sin(T * 2.7 + p.x * 17.)) * sat((p.y + .7) * 1.5); return wide(t, q, p); }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p /= 1. + .05 * K; vec3 c = back(L0, Q0, p + vec2(T * .004, 0.) + M * .003); c += H(0xfff4e0) * .16 * beams(p, vec2(-.6, .95), 6., 4.); c = over(c, sway(L1, Q1, p + M * .008, .004, 0.));
        for (int pass = 0; pass < 2; pass++) {
          for (float i = 0.; i < 14.; i++) {
            if ((mod(i, 2.) > .5) != (pass > 0)) continue; float h1 = h11(i * 2.3), u = fract(h1 + T * (.085 + .04 * h11(i))), z = h11(i * 9.); vec2 a = vec2(mix(-1.25, 1.25, u) * mix(1., .55, nr), -.12 + .50 * h11(i * 5.) + .12 * sin(u * 7. + i) + .10 * u); float s = (pass > 0 ? .26 : .17) * (.7 + .6 * z); vec2 q = p - a; if (dot(q, q) > s * s) continue;
            q = tu(q, sin(T * .9 + i * 2.) * .8 + i); q.x /= .28 + .72 * abs(sin(T * 1.05 + i)); float k = smoothstep(.45, .60, u), burn = ns(q / s * 9. + i) ;
            vec4 pg = part(L3, Q3, vec2(mod(i, 3.) * .42 + .21, .28), vec2(.205, .275), q, s * 1.45); c = over(c, pg, step(k * 1.05, burn + .02)); if (k > 0. && k < 1.) c = mix(c, H(0xffb8d4), pg.a * smoothstep(.10, .0, abs(burn - k * 1.05)));
            for (float j = 0.; j < 3.; j++) { vec2 r = q - (vec2(h11(i + j * 3.), h11(i * 3. + j)) - .5) * s * (.4 + k * .8); c = over(c, part(L4, Q4, vec2(mod(i + j, 4.) + .5, .5), vec2(.48), tu(r, j * 2. + T), s * .52), k); }
          }
          if (pass < 1) c = over(c, sway(L2, Q2, p + M * .022, .010, 2.));
        }
        c = over(c, blossom(L4, Q4, p, 5.5, vec2(.14, -.03), .20, 4.)); c += H(0xfff4e8) * .6 * motes(p, 5., vec2(.08, .04), .2, 5.);
        return c;
      }` },
    ],

    /* ---------- Akogarete: three of them ---------- */
    tres: [
      { art: ["tres_b0", "tres_b1", "tres_b2", "tres_spear", "tres_sword", "tres_fist", "petals"], still: ["tres_b0", "tres_spear"], pic: `
      vec3 pic(vec2 p) {
        float w = W(), n = step(w, .6), hw = n > .5 ? .5 : w; Z = 1.; float x = (n > .5 ? -p.y + p.x * .30 : p.x + p.y * .22) / (hw * 2.) + .5, id = clamp(floor(x * 3.), 0., 2.), at = id * .42 + .05; p += kick(at, .035); vec3 c = H(0x0d0912); if (T < at) return c;
        float in_ = rise(at, at + .30), slide = (1. - in_) * .5; vec2 o = n > .5 ? vec2(0., (1. - id) * .335) : vec2((id - 1.) * hw * .667, .03); float s = n > .5 ? .56 : min(1., w / .85); vec2 v = (p - o) / s; Z = 1. / s; float t = tw() / 12.; v += (n > .5 ? vec2(1., 0.) : vec2(.22, -1.)) * slide * (id == 1. ? -1. : 1.) * .4; vec2 bv = v / (1.16 - .06 * sin(T * .3 + id)) + vec2(T * .004, 0.) + M * .006, sv = v + M * .02;
        float big = (n > .5 ? .62 : .86) * (1. + .35 * (1. - in_));
        if (id < .5) {
          c = back(L0, Q0, bv); c = c * mix(H(0xffe4f0), H(0xffc6de), smoothstep(.10, .70, length(v))); c += H(0xffffff) * .16 * beams(v, vec2(-.2, .8), 7., 2.);
          c = over(c, blossom(L6, Q6, v, 5.5, vec2(-.12, -.10), .22, 3.)); vec2 q = tu(sv - vec2(0., n > .5 ? .0 : .02), n > .5 ? 1.02 : .46 + .03 * sin(T * 1.1)); c += H(0xffffff) * .10 * exp(-length(v) * 4.); c = shade(c, lay(L3, Q3, q + vec2(-.025, .02), big).a, vec3(.70, .30, .52), .5); vec4 e = lay(L3, Q3, q, big); float gl = abs(q.y - mix(-.6, .7, fract(T * .28))); c = over(c, e); c += e.a * .45 * smoothstep(.05, .0, gl);
          vec2 g = q / big - vec2(0., .235); c += H(0xff70b0) * .34 * exp(-length(g) * 11.) * (.7 + .3 * sin(T * 3.)); c = mix(c, H(0xffffff), cE(star4(g - vec2(-.03, .035), .085 * (.6 + .4 * sin(T * 3.)))));
          c = over(c, blossom(L6, Q6, v + M * .03, 3.1, vec2(-.16, -.16), .22, 9.));
        } else if (id < 1.5) {
          c = back(L1, Q1, bv); c += H(0xc8f0ff) * .20 * beams(v, vec2(.1, .8), 7., 6.);
          float a0 = -1.25 + 2.5 * rise(at + .15, at + .55); vec2 sv0 = tu(v - vec2(-.12, .02), .35); float sa = atan(sv0.y, sv0.x), sk = sat((sa + 1.25) / 2.5), sw = .062 * sin(sk * PI) * step(abs(sa), 1.25), sr = length(sv0) - .33 - .02 * (1. - abs(sk * 2. - 1.)), sl = abs(sr) - sw * step(sa, a0); float dry = smoothstep(.25, .75, ns(vec2(sa * 3., sr * 90. + 7.)) + .4 * sk); c += H(0x88dcff) * .30 * exp(-max(sl, 0.) * 22.) * step(sa, a0) * step(-1.25, sa); c = mix(c, H(0x8fdcff), cE(sl) * step(.001, sw) * .8); c = mix(c, H(0xffffff), cE(sl + .012) * step(.012, sw) * dry);
          vec2 q = tu(sv - vec2(0., n > .5 ? .0 : -.02), n > .5 ? -1.02 : -.46 + .03 * sin(T * 1.0 + 1.)); q.y += .04 * big; float bg = big * 1.12; c = shade(c, lay(L4, Q4, q + vec2(-.025, .02), bg).a, vec3(.24, .36, .66), .55); vec4 e = lay(L4, Q4, q, bg); float gl = abs(q.y - mix(-.4, .8, fract(T * .28 + .3))); c = over(c, e); c += e.a * .5 * smoothstep(.05, 0., gl); c = mix(c, H(0xffffff), cE(star4(q / bg - vec2(0., .40), .12 * (.5 + .5 * sin(T * 2.6)))));
          for (float k = 0.; k < 2.; k++) { vec2 g = v * (7. + 5. * k) + vec2(.4 * sin(T * .7 + k), T * (.9 - .3 * k)); vec2 f = floor(g), h = h22(f + k * 7.); if (h21(f + 3.) > .4) continue; vec2 r = tu(fract(g) - .25 - .5 * h, T * (h.x - .5) * 2.); float d = 1e3; for (float j = 0.; j < 3.; j++) { vec2 b = tu(r, j * 1.0472); d = min(d, max(abs(b.y) - .012, abs(b.x) - .10 - .05 * h.x)); } c = mix(c, H(0xffffff), cE(d / (7. + 5. * k)) * .9); }
          c += H(0xd8f6ff) * .6 * motes(v, 7., vec2(0., .08), .2, 81.);
        } else {
          c = back(L2, Q2, bv); c += H(0xfff2b0) * .5 * haste(v, vec2(0., .02), floor(T * 8.), .30);
          float seen = step(.35, fract(T * 1.7)); for (float i = 0.; i < 3.; i++) {
            float sd = floor(T * 5.) + i * 7.; vec2 a = vec2((h11(sd) - .5) * .9, .66); float d = 1e3; for (float j = 0.; j < 6.; j++) { float z = mod(j + i, 2.) * 2. - 1.; vec2 b = vec2(a.x + z * (.05 + .13 * h11(sd + j * 3. + 1.)), a.y - (z > 0. ? .11 : .25)); float w0 = .017 * (1. - j / 7.), w1 = .017 * (1. - (j + 1.) / 7.); d = min(d, taper(v, a, b, w0, w1)); if (mod(j + i, 2.) < 1.) d = min(d, taper(v, b, b + vec2((h11(sd + j) - .5) * .32, -.15), w1 * .85, .0012)); a = b; }
            float on = step(.30 * i, fract(T * .9)); c += H(0xffb020) * .40 * exp(-max(d, 0.) * 22.) * on; c = mix(c, H(0xffd83c), cE(d - .006) * on); c = mix(c, H(0xfffef4), cE(d) * on);
          }
          vec2 q = tu(sv - vec2(0., n > .5 ? .06 : .07 - .010 * sin(T * 1.3)), n > .5 ? -.34 : -.10 + .02 * sin(T * 1.3)); float bg = big * 1.18; c += H(0xfff4c0) * .35 * exp(-length(v) * 4.); c = shade(c, lay(L5, Q5, q + vec2(-.03, .025), bg).a, vec3(.42, .20, .10), .6); vec4 e = lay(L5, Q5, q, bg); c = over(c, e); float gl = abs(q.y + q.x * .5 - mix(-.6, .5, fract(T * .28 + .6))); c += e.a * .45 * smoothstep(.05, 0., gl);
          for (float i = 0.; i < 5.; i++) { float h = h11(i + floor(T * 7.)), a = h * TAU; vec2 b = vec2(cos(a), sin(a)) * bg * .26, m = b * 1.35 + vec2(h - .5, h11(h * 9.) - .5) * .10, f = b * 1.7; float d = min(taper(q, b, m, .006, .004), taper(q, m, f, .004, .0004)); c = mix(c, H(0x9c4808), cE(d - .004) * .8); c = mix(c, H(0xffffe8), cE(d)); }
        }
        float e = abs(fract(x * 3. + .5) - .5) * hw * 2. / 3.; Z = 1.; if (x > .2 && x < .8) c = mix(H(0xffffff), c, smoothstep(.007, .009, e)); if (T < at + .07) c = H(0xffffff); return c;
      }` },
      { art: ["tres1_sky", "tres1_heart"], pic: `
      vec3 key_(float i) { return i < .5 ? H(0xff4f93) : i < 1.5 ? H(0x3aa8ff) : H(0xffd42e); }
      vec3 pic(vec2 p) {
        float hit = .62, nr = tall(); p = view(p) + kick(hit, .05); p.y -= mix(.10, .16, nr); float s = rise(hit, hit + .2), t = tw() / 12.; vec3 c = back(L0, Q0, (p + vec2(0., .1)) / (1. + .10 * s) + M * .003); c += stars(p, 14., .25) * .7 * step(-.1, p.y);
        float r = length(p), a = atan(p.y, p.x); vec2 dir = p / max(r, .001); float ray = smoothstep(.32, .70, ns(dir * 3.4 + vec2(T * .10, 2.)) * .6 + ns(dir * 8. + vec2(5., -T * .14)) * .4); vec3 rk = mix(mix(H(0xff6aa4), H(0x5cbcff), smoothstep(-.3, .3, p.x)), H(0xffdc50), smoothstep(-.05, -.4, p.y)); c += rk * .55 * ray * s * exp(-r * 1.5); c += rk * .5 * s * exp(-r * 4.);
        for (float i = 0.; i < 3.; i++) { float an = i < .5 ? 2.62 : i < 1.5 ? 1.5708 : .52; vec3 k = key_(i); float g = rise(.05 + i * .13, .3 + i * .13), out_ = smoothstep(1.9, 1.0, T) * step(T, 1.88); vec2 q = tu(p, an); float w = (.045 + .018 * ns(vec2(q.x * 9. + t * 22., i * 5.))) * step(1.5 - 1.5 * g, q.x) * out_, y = abs(q.y); c += k * .35 * exp(-y * 16.) * step(1.5 - 1.5 * g, q.x) * out_; c = mix(c, k * .62, cE(y - w * 1.5) * step(.001, w)); c = mix(c, k, cE(y - w) * step(.001, w)); c = mix(c, H(0xffffff), cE(y - w * .36) * step(.001, w)); float hd = length(q - vec2(1.5 - 1.5 * g, 0.)); if (T < hit) c = mix(c, H(0xffffff), cE(star4(q - vec2(1.5 - 1.5 * g, 0.), .16)) * step(.01, g)); }
        if (T > hit) {
          float z = (1.05 + .025 * sin(T * 2.4)) * pop(hit, hit + .35) * mix(1., .92, nr); vec2 v = tu(p, .07 * sin(T * .9)); c = shade(c, lay(L1, Q1, v + vec2(-.02, .025), z).a, vec3(.35, .2, .5), .6); vec4 g = lay(L1, Q1, v + M * .01, z); c = over(c, g); float gl = abs(v.x + v.y * .6 - mix(-.7, .9, fract(T * .24))); c += g.a * (.45 * smoothstep(.05, 0., gl) + .25 * smoothstep(.018, 0., abs(gl - .08)));
          for (float i = 0.; i < 5.; i++) { float h = h11(i * 3. + floor(T * .8 + h11(i))), f = fract(T * .8 + h11(i)); vec2 o = vec2((h - .5) * .5, (h11(h * 7.) - .35) * .4); c = mix(c, H(0xffffff), cE(star4(p - o, .085 * sin(f * PI)))); }
          for (float i = 0.; i < 20.; i++) { float h = h11(i * 2.2), an = h * TAU, u = sat((T - hit) * (.34 + .4 * h11(i + 4.))); if (u > .99) continue; vec2 o = vec2(cos(an), sin(an)) * (.12 + .95 * (1. - pow(1. - u, 3.))) - vec2(0., .12 * u * u); vec2 q = tu(p - o, T * 1.4 * (h - .5) + (h11(i + 9.) - .5)); q.x /= .35 + .65 * abs(cos(T * 2. + i)); float rr = (.030 + .035 * h11(i + 2.)) * (1. - u * u); vec3 k = key_(mod(i, 3.)); float d = heart(q, rr); c = mix(c, k * .5, cE(d - .005)); c = mix(c, mix(k, H(0xffffff), .25), cE(d)); c = mix(c, H(0xffffff), .8 * cE(length((q - vec2(-.32, .30) * rr) * vec2(1., 1.5)) - rr * .13)); }
          c = mix(c, H(0xffffff), .85 * haste(p, vec2(0.), floor(T * 9.), .46) * smoothstep(1.8, .7, T)); if (T < hit + .08) c = vec3(1.) - c;
        }
        c += H(0xffe0f4) * .7 * motes(p, 5., vec2(.0, .07), .2, 33.);
        return c;
      }` },
    ],

    /* and the one who counts backwards */
    verita: [
      { art: ["ver0_stage", "ver0_silk0", "ver0_silk1", "ver_star"], still: ["ver0_stage", "ver0_silk0"], pic: `
      /* threads in a corner, a quarter of a web and no more */
      float threads(vec2 q, float g) { if (q.x < 0. || q.y < 0. || length(q) > .57) return 0.; float r = length(q), a = atan(q.y, q.x) / 1.5708 * 4., f = fract(a) - .5, l = 1e3; l = min(l, (.5 - abs(f)) * r * .39); float sag = .10 * (1. - 4. * f * f), n = (r * (1. + sag * 1.5)) * 8.2; l = min(l, abs(fract(n) - .5) / 8.2 + step(.56, r) * .1); return cE(l - .0014) * step(r, .62 * g); }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); p /= 1. + .06 * K; vec3 c = back(L0, Q0, p + M * .003); c *= .92 + .10 * ns(vec2(tw() * .3, 2.)); c = mix(c, c * 1.5 + H(0x2e1262) * .22, smoothstep(.52, .30, abs(p.x - .05 * sin(T * .5)) + (p.y - .5) * -.22) * .5);
        vec2 e = vec2(edge(), .5 * Z); c = mix(c, H(0xf4cc7c), .75 * (threads(vec2(p.x + e.x, e.y - p.y) * (1. + .7 * nr), rise(.1, 1.4)) + threads(vec2(e.x - p.x, e.y - p.y) * (1. + .7 * nr), rise(.4, 1.8))));
        vec4 b = lay(L1, Q1, vec2(p.x, p.y - .20 - .012 * sin(T * .9 + p.x * 3.)), 1.); float k0 = -1.35 + 2.8 * rise(.10, 1.1); c = shade(c, lay(L1, Q1, vec2(p.x, p.y - .17), 1.).a * step(p.x, k0), vec3(.3, .2, .3), .5); c = over(c, b, step(p.x, k0)); float gl = abs(p.x + p.y * .4 - mix(-1.4, 1.4, fract(T * .22))); c += b.a * step(p.x, k0) * .30 * smoothstep(.07, 0., gl);
        for (float i = 0.; i < 15.; i++) {
          float h = h11(i * 2.9), z = h11(i * 4.), u = fract(h + T * (.10 + .10 * z)); vec2 a = vec2((h11(i + 7.) - .5) * 2.1 * mix(1., .46, nr), .80 - 1.35 * u) * vec2(1., mix(1., 1.5, nr)); float r = .035 + .065 * z * z; vec2 q = p - a; if (i > 8.5 && i < 9.5) { float k1 = 1.35 - 2.8 * rise(.55, 1.6); vec4 s = lay(L2, Q2, vec2(p.x, p.y + .10 - .014 * sin(T * .8 + p.x * 2.6 + 2.)), 1.); c = shade(c, lay(L2, Q2, vec2(p.x, p.y + .13), 1.).a * step(k1, p.x), vec3(.3, .2, .3), .5); c = over(c, s, step(k1, p.x)); c += s.a * step(k1, p.x) * .30 * smoothstep(.07, 0., abs(p.x - p.y * .4 - mix(1.4, -1.4, fract(T * .2 + .4)))); }
          for (float j = 1.; j < 4.; j++) c = mix(c, H(0xa45cff), cE(star4(q - vec2(0., r * 1.1 * j), r * .22 * (1. - j * .22))) * .7); if (dot(q, q) > r * r) continue; c = over(c, lay(L3, Q3, tu(q, T * (h - .5) * 2.4), r));
        }
        c += H(0xc79aff) * .6 * motes(p, 5., vec2(.02, .06), .2, 91.);
        return c;
      }` },
      { art: ["ver1_stage", "ver1_crest", "ver1_crop", "ver_star"], still: ["ver1_stage", "ver1_crest"], pic: `
      vec3 pic(vec2 p) {
        float nr = tall(), g = pop(.04, .45), wav = .95 + .05 * ns(vec2(tw() * .5, 2.)); p = view(p) + kick(.1, .05); vec3 c = back(L0, Q0, p / (1. + .05 * K) + M * .003); vec2 o = vec2(0., mix(.09, .16, nr)), v = p - o; float r = length(v);
        for (float m = -1.; m < 2.; m += 2.) for (float i = 0.; i < 2.; i++) { vec2 a = i < 1. ? vec2(.432, -.126) : vec2(.354, -.079); vec2 q = p / (1. + .05 * K) + M * .003 - vec2(a.x * m, a.y); c += H(0xffa050) * .16 * wav * exp(-length(q - vec2(0., .02)) * 11.); c = blaze(c, q, .070, i * 3. + m, H(0xe0581e), H(0xffb840), H(0xfffbe0)); }
        /* light falls on it from above, and pours out from behind it */
        c += H(0xc4a0ff) * .16 * smoothstep(.34, .0, abs(p.x) - (.62 - p.y) * .34) * smoothstep(-.35, .5, p.y); vec2 dir = v / max(r, .001); c += H(0x7426e0) * .60 * smoothstep(.40, .72, ns(dir * 3.6 + vec2(T * .08, 3.)) * .6 + ns(dir * 8. + vec2(8., -T * .10)) * .4) * exp(-r * 2.2) * g; c += H(0x8436ff) * .30 * exp(-r * 4.5) * g;
        for (float i = 0.; i < 4.; i++) { float an = i * 1.5708 + .55 + T * .32; vec2 q = v - vec2(cos(an) * mix(.56, .36, nr), sin(an) * .24) * g; if (sin(an) > 0. && dot(q, q) < .01) c = over(c, lay(L3, Q3, tu(q, T * .8 + i), .062)); }
        float z = mix(.90, .80, nr) * g; { vec2 q = tu(v - vec2(.0, .02) + M * .01, -.98 + (1. - rise(.25, .8)) * 1.6); vec4 w = lay(L2, Q2, q, 1.02 * rise(.25, .6) + .001); c = shade(c, lay(L2, Q2, q + vec2(.02, .02), 1.02).a * rise(.3, .7), vec3(.25, .15, .25), .55); c = over(c, w, step(.25, T)); }
        vec2 q = tu(v, .035 * sin(T * 1.2)); c = shade(c, lay(L1, Q1, q + vec2(-.025, .03), z).a, vec3(.25, .15, .25), .7); vec4 w = lay(L1, Q1, q + M * .012, z); c = over(c, w); float gl = abs(q.x * .72 - q.y + .06 - 1.1 * (fract(T * .22) - .5)); c += w.a * H(0xf0e6ff) * (.55 * smoothstep(.035, 0., gl) + .25 * smoothstep(.012, 0., abs(gl - .055)));
        for (float i = 0.; i < 4.; i++) { float an = i * 1.5708 + .55 + T * .32; vec2 q2 = v - vec2(cos(an) * mix(.56, .36, nr), sin(an) * .24) * g; if (sin(an) <= 0. && dot(q2, q2) < .02) c = over(c, lay(L3, Q3, tu(q2, T * .8 + i), .085)); }
        for (float i = 0.; i < 9.; i++) { float h = h11(i * 2.7), an = i * 2.4 + .5, rr = (.34 + .30 * h + .012 * T); vec2 q2 = tu(v - vec2(cos(an), sin(an) * .7) * rr * g, .26 + T * (h - .5)); c = mix(c, mod(i, 3.) < 1. ? H(0xc49cff) : H(0xffdf90), cE(star4(q2, (.030 + .045 * h11(i + 5.)) * (.65 + .35 * sin(T * 2.4 + i * 2.))))); }
        if (T > .04 && T < .12) c = mix(H(0xf6f0ff), H(0x16082c), smoothstep(.12, .42, dot(c, vec3(.33)))); c = mix(c, H(0x06030f), .9 * haste(v, vec2(0.), floor(T * 9.), .55) * smoothstep(1.4, .4, T)); c += H(0xffc880) * .7 * motes(p, 5., vec2(.02, .07), .22, 91.);
        return c;
      }` },
    ],

    /* ---------- the five keys ---------- */
    keys: [
      { art: ["keys0_room", "keys0_marks"], still: ["keys0_room"], pic: `
      vec3 key_(float i) { return i < .5 ? H(0xff4d52) : i < 1.5 ? H(0x9fd4ff) : i < 2.5 ? H(0xffc94a) : i < 3.5 ? H(0xffa9c4) : H(0x9d55ff); }
      vec3 pic(vec2 p) {
        float nr = tall(); p = view(p); vec3 c = back(L0, Q0, (p + vec2(.02 * sin(T * .2), 0.)) / (1. + .06 * K) + M * .003); c *= .97 + .03 * ns(vec2(T * .7, 1.)); float all_ = rise(2.7, 4.); c *= mix(1., .62, rise(.1, 1.5) * .75 + .25 * all_);
        float gap = mix(.27, .158, nr), s = mix(1.12, .86, nr); vec2 knot = vec2(0., mix(-.185, -.12, nr)); 
        for (float i = 0.; i < 5.; i++) {
          float at = .2 + i * .42, k = rise(at, at + .5); if (T < at) break; vec2 pin = vec2((i - 2.) * gap, mix(.455, .62, nr) + (1. - k) * .9 + .008 * sin(T * 1.3 + i) - .035 * abs(i - 2.)); float sw = .07 * sin(T * 1.1 + i * 1.3) + .22 * (1. - k) * sin(T * 9.) ; vec2 q = tu(p - pin + M * .012, sw); vec2 m = q + vec2(0., .191 * s + .045);
          vec4 sh = part(L1, Q1, vec2(i * .17 + .085, .25), vec2(.08, .235), m + vec2(-.018, .022), s); c = mix(c, c * .30, sh.a * .8);
          float cord = abs(q.x - .010 * sin(q.y * 26. + T * 2. + i) * sat(q.y * 6. + .5)) - .0036; vec3 kc = key_(i); float on = step(-.050, q.y); c = mix(c, kc * .4, cE(cord - .0025) * on); c = mix(c, mix(kc, H(0xffffff), .25 * step(.5, fract(q.y * 60. + q.x * 40.))), cE(cord) * on);
          vec4 e = part(L1, Q1, vec2(i * .17 + .085, .25), vec2(.08, .235), m, s); c = over(c, e); float gl = abs(m.x + m.y * .5 - mix(-.4, .4, fract(T * .24 - i * .11))); c += e.a * .30 * smoothstep(.022, 0., gl); c += kc * .5 * exp(-length(q + vec2(0., .045)) * 26.) * smoothstep(at + .9, at + .1, T);
        }
        /* five threads run together */
        if (T > 2.7) for (float i = 0.; i < 5.; i++) { vec2 a = vec2((i - 2.) * gap, mix(.455, .62, nr) - .035 * abs(i - 2.) - .42 * s - .045), b = mix(a, knot, all_), m = mix(a, knot, .5) + vec2(0., -.05); float d = 1e3; vec2 last = a; for (float j = 1.; j < 9.; j++) { float u = j / 8. * all_; vec2 e = mix(mix(a, m, u), mix(m, knot, u), u); d = min(d, seg(p, last, e)); last = e; } vec3 kc = key_(i); c += kc * .30 * exp(-d * 42.); c = mix(c, mix(kc, H(0xffffff), .35), cE(d - .0034)); }
        float bu = rise(3.7, 4.2), pul = .85 + .15 * sin(T * 3.); vec2 v = p - knot; c += H(0xffd469) * .75 * bu * exp(-length(v) * 7.) * pul; c = mix(c, H(0xffd469), cE(star4(tu(v, .7854), .13 * bu * pul))); c = mix(c, H(0xffffff), cE(star4(v, .24 * bu * pul)));
        for (float i = 0.; i < 15.; i++) { float h = h11(i * 2.9), u = sat((T - 3.7) * (.4 + .4 * h)); if (u <= 0. || u > .99) continue; float an = i / 15. * TAU + h; vec2 a = knot + vec2(cos(an), sin(an)) * .75 * (1. - pow(1. - u, 3.)) * (.5 + .6 * h11(i)) + vec2(0., .06 * u); c = mix(c, mix(key_(mod(i, 5.)), H(0xffffff), .3), cE(star4(tu(p - a, T + i), .055 * (1. - u)))); }
        c += H(0xffd9a0) * .6 * motes(p, 5., vec2(.02, .04), .2, 3.);
        return c;
      }` },
      { art: ["keys1_sky", "keys1_town"], pic: `
      vec3 key_(float i) { return i < .5 ? H(0xff4d52) : i < 1.5 ? H(0x8fccff) : i < 2.5 ? H(0xffd469) : i < 3.5 ? H(0xffa9c4) : H(0x9d55ff); }
      vec3 pic(vec2 p) {
        p = view(p); p /= 1. + .04 * K; vec3 c = back(L0, Q0, p + M * .002); c += stars(p, 22., .35) * .8 + stars(p + 3., 10., .25) * 1.1;
        /* five colours of northern light, hanging in folds */
        for (float k = 0.; k < 2.; k++) { float x = p.x * (1.7 + k * .6) + T * .05 * (1. - 2. * k) + k * 3., fold = ns(vec2(x * 1.3, T * .10 + k * 5.)) * .16 + ns(vec2(x * 3.7, T * .16)) * .05, base = .12 + .13 * k + fold - .06; float ai = mod(floor(x * 1.2 + 10.), 5.), aj = mod(ai + 1., 5.); vec3 ac = mix(key_(ai), key_(aj), smoothstep(.1, .9, fract(x * 1.2 + 10.))); float h = (p.y - base) / (.34 - .06 * k), cur = smoothstep(-.03, .05, h) * exp(-max(h, 0.) * 3.0), ray = .45 + .55 * ns(vec2(x * 26. + fold * 40., T * .5 + k)) * (.6 + .8 * ns(vec2(x * 7., T * .3))); c += ac * cur * ray * (.75 - .2 * k) * smoothstep(0., 1.5, T); }
        for (float i = 0.; i < 20.; i++) { float h = h11(i * 3.7), sp = .28 + .26 * h11(i + 2.), s = h + T * sp, u = fract(s); if (s < 1. && T < .3) continue; vec2 d = normalize(vec2(-.42, -1.)); vec2 a = vec2((h11(i * 5. + floor(s)) - .30) * 2.6, 1.05) + d * u * 1.7; vec2 q = tu(p - a, atan(d.y, d.x)); float r = .014 + .022 * h11(i * 9.); vec3 k = key_(mod(i, 5.)); float ln_ = sat(1. + q.x / (r * 15.)), tail = cE(abs(q.y) - r * .30 * ln_) * step(q.x, 0.) * step(-r * 15., q.x); c += k * .22 * exp(-length(q) / r * .6); c = mix(c, mix(k, H(0xffffff), ln_ * .5), tail * ln_); c = mix(c, k, cE(star4(p - a, r * 1.9))); c = mix(c, H(0xffffff), cE(star4(p - a, r * 1.15))); }
        vec2 tp = p + vec2(0., .26); vec4 t = wide(L1, Q1, tp + M * .008); float warm = t.a * smoothstep(.10, .35, t.r - t.b); t.rgb += t.a * H(0x6070ff) * .05 * (.5 + .5 * sin(T * .7)); c = over(c, t); c += H(0xffb050) * warm * .12 * (.5 + .5 * sin(T * 1.7 + floor(p.x * 14.) * 2. + floor(p.y * 16.) * 3.));
        for (float k = 0.; k < 4.; k++) { float sc = 15. - 3.6 * k; vec2 g = (p + M * .008 * k) * sc + vec2(.5 * sin(T * .5 + k) + T * .12 * k, T * (1.3 - .1 * k)); vec2 f = floor(g), h = h22(f + k * 7.); float r = .055 + .06 * h.x + .02 * k; vec2 v = fract(g) - .2 - .6 * h; c = mix(c, H(0xf6f9ff), step(h21(f + 3.), .42) * smoothstep(r, r * mix(.75, .2, k / 3.), length(v)) * mix(.95, .6, k / 3.)); }
        c = mix(c, H(0xffffff), smoothstep(.6, 0., T));
        return c;
      }` },
    ],
  };

  /* The names stage.js knows them by: "order.0", "order.1", … */
  const names = {};
  const art = (window.WORLD_ART = window.WORLD_ART || {});
  const stills = (window.WORLD_STILL = window.WORLD_STILL || {});
  Object.entries(cuts).forEach(([id, list]) => {
    names[id] = list.map((cut, i) => {
      const name = `${id}.${i}`;
      window.WORLDS[name] = INK + cut.pic + FOOT;
      art[name] = cut.art;
      if (cut.still) stills[name] = typeof cut.still === "function" ? cut.still : () => cut.still;
      return name;
    });
  });
  window.SecretScenes = names;
})();
