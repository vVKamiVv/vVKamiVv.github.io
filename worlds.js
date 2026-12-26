/* ==========================================================================
   worlds.js: the scenes stage.js can put behind the text, one small shader each.

   Each is a function `vec4 world(vec2 p)`: colour, and how much of what lies behind it covers.
     p        centred, y up, one unit is the height of the screen
     T, K     seconds since it began; how far its main movement has gone, 0 to 1
     A, B, C  three colours, P the point it happens around, S four settings of its own
   Compiled the first time they are asked for.
   ========================================================================== */
window.WORLDS = {
  /* The sky until the painted one is here (page-worlds.js): three depths of stars, dust, and trails when the page is moving. S: scroll, speed, falling */
  night: `
  float layer(vec2 p, float sc, float few, float stretch) {
    p.y += S.x * (.02 + .5 / sc); vec2 g = floor(p * sc), f = fract(p * sc) - .5; vec2 r = h22(g + sc);
    if (r.x > few) return 0.;
    vec2 off = (h22(g + 9.7) - .5) * .7; vec2 d = f - off; d.y /= 1. + stretch * 9.;
    float tw = .5 + .5 * sin(T * (.6 + 2.4 * r.y) + r.y * 50.); float l = length(d);
    float s = smoothstep(.075, 0., l) * (.4 + r.y);
    if (r.y > .82) s += (ln(d.x, .012) * smoothstep(.4, 0., abs(d.y)) + ln(d.y, .012) * smoothstep(.4, 0., abs(d.x))) * .75;
    return s * (.45 + .55 * tw);
  }
  vec4 world(vec2 p) {
    vec2 m = M * .02; float a = .06 * sin(T * .02) - .35; vec2 q = ro(a) * p;
    float band = exp(-pow((q.y + .08 + .1 * sin(q.x * 1.3)) * 2.3, 2.));
    vec2 w = vec2(q.x * 1.6 + S.x * .05, q.y * 2.6) + m; float n = fb(w + fb3(w * 1.7 + T * .006) * 1.3 + 4.);
    float dust = smoothstep(.38, .95, n) * band, dark = smoothstep(.42, .8, fb(w * 1.9 + 11.)) * band;
    vec3 c = mix(B, A, smoothstep(-.7, .7, q.x + n - .5)) * dust * .34 + mix(vec3(.5, .6, .9), C, .4) * band * .035;
    c *= 1. - dark * .75;
    float st = S.y;
    float s1 = layer(p + m * .6, 26., .32, st * .4), s2 = layer(p + m * 1.6 + 3., 13., .22, st * .8), s3 = layer(p + m * 3.2 + 7., 6., .13, st);
    vec3 tint = mix(vec3(.87, .91, 1.), A, step(.72, h21(floor((p + 3.) * 13.))));
    c += vec3(.85, .9, 1.) * s1 * .5 + tint * s2 * .75 + mix(vec3(1.), A, .45) * s3 * .95;
    c += vec3(.42, .16, 1.) * S.z * (.16 * smoothstep(.7, -.6, p.y) + .1 * n);
    return vec4(c, 0.);
  }`,
};
