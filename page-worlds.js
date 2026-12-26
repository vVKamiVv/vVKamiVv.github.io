/* ==========================================================================
   page-worlds.js: the painted pictures of the page itself (page-stage.js plays them).

   Made like the hidden scenes (secret-scenes.js, whose helpers it uses): what stands still is painted
   (art/*.webp, listed in art-index.js), what moves is drawn here on top of it and between its layers.

     home      the sky over the page. It starts among the stars, sinks through the clouds while the page is
               read and ends over a town by the sea, with a train now and then
     home_…    the same place for each of the five colour sets (data-guise)
     four      the four stars that are counted, and their fall
     route_…   what stands behind the card of each route

   S of the skies: how far down the page, how fast it is moving, how much is falling, how far the stars have come down
   ========================================================================== */
(function () {
  "use strict";
  if (!window.WORLDS || !window.WORLD_KIT) return;
  const { INK, FOOT } = window.WORLD_KIT;

  /* what every sky needs */
  const SKY = /* glsl */ `
  /* small drawn stars that twinkle, and turn to lines when everything rushes by */
  float glints(vec2 p, float sc, float few, float rush) {
    p.y += S.w * (.05 + .6 / sc); vec2 g = floor(p * sc), f = fract(p * sc) - .5; vec2 h = h22(g + sc); if (h.x > few) return 0.;
    vec2 q = f - (h22(g + 9.7) - .5) * .55; float tk = .5 + .5 * sin(T * (.7 + 2.2 * h.y) + h.y * 50.), r = (.05 + .17 * h.y * h.y) * (.55 + .45 * tk);
    q.y -= max(q.y, 0.) * rush * .6; q.x *= 1. + rush * .9;
    return cE(star4(q, r) / sc) * (.35 + .65 * tk) * smoothstep(.5, .36, abs(f.y));
  }
  /* stars that come down: x how much is there, y how near to the head */
  vec2 falling(vec2 p, float n) {
    vec2 o = vec2(0.); for (float i = 0.; i < n; i++) {
      float sp = .9 + .8 * h11(i * 3.1), u = T * sp + h11(i) * 4., k = floor(u / 1.9), y = 1. - mod(u, 1.9), x = (h11(i * 7.3 + k) - .5) * 2.3 * min(edge(), 1.1), l = .22 + .22 * h11(i + 5.);
      vec2 a = vec2(x, y); float d = taper(p, a, a + vec2(.03, l), .0045 + .003 * h11(i + 2.), 0.); o = max(o, vec2(cE(d), smoothstep(l, 0., p.y - y)));
      o = max(o, vec2(cE(star4(tu(p - a, T * 3. + i), .030 + .016 * h11(i + 9.))), 1.));
    }
    return o;
  }
  /* what the fall does to a sky: Baiser's violet from below, violet and golden stars */
  vec3 fallen(vec3 c, vec2 p) {
    if (S.z < .01) return c;
    float l = dot(c, vec3(.3, .55, .15)); c = mix(c, mix(H(0x12052c), H(0xb07aff), smoothstep(.0, .75, l + .10 * smoothstep(.5, -.5, p.y))), S.z * .62);
    vec2 f = falling(p, 16.); return mix(c, mix(H(0x8a3cff), H(0xffe9b0), f.y), f.x * S.z);
  }
  /* what lies under the words has to stay quiet */
  vec3 calm(vec3 c, float k) { return c * k; }`;

  /* a route card has its words in the middle: darker there */
  const CARD = /* glsl */ `
  float words(vec2 p) { vec2 q = p * vec2(mix(1.25, 1.8, tall()), 3.1); return 1. - .62 * smoothstep(1., .25, length(q) * .8); }`;

  const four = /* glsl */ `
  /* S: for each star the seconds since it was lit; less than 0 not yet; from 100 on, the seconds since it was let go.
     A: its size, the lower edge of the window, how far the canvas has slid. B: what trails behind. C: painting here, ink on paper */
  vec2 place(float i) { float W2 = R.x / R.y; return vec2(((i < .5 ? .17 : i < 1.5 ? .39 : i < 2.5 ? .61 : .83) - .5) * W2, (i < .5 || i > 2.5 ? .20 : .31) + A.z); }
  float spikes(vec2 q, float r, float n, float seed, float thin) { float a = (atan(q.y, q.x) / TAU + .5) * n, i = floor(a), t = 1. - abs(fract(a) * 2. - 1.); return length(q) - r * (.30 * (1. - thin) + .70 * pow(t, 1.6 + 5. * thin) * (.45 + .55 * h11(i * 1.7 + seed))); }
  vec4 put(vec4 o, vec3 c, float a) { return o * (1. - a) + vec4(c, 1.) * a; }
  vec4 world(vec2 p) {
    vec4 o = vec4(0.); float beat = tw(); vec3 deep = B, ink = C.y > .5 ? H(0x111114) : H(0x1a0838);
    for (float i = 0.; i < 4.; i++) {
      float t = i < .5 ? S.x : i < 1.5 ? S.y : i < 2.5 ? S.z : S.w; if (t < 0.) continue;
      vec2 c = place(i); float r = A.x * .5, turn = 0., f = t - 100.;
      if (f >= 0.) {
        vec2 to = vec2(c.x + (i - 1.5) * .02 * R.x / R.y, A.y); float u = f / .46;
        if (u < 1.) {
          /* it falls, and everything behind it is torn into lines */
          vec2 at = mix(c, to, vec2(u, u * u)), up = normalize(c - to); float len = length(at - c) * .9 + r * .4;
          vec2 q = vec2(dot(p - at, vec2(up.y, -up.x)), dot(p - at, up)); float rag = (ns(vec2(q.x * 90. / (r * 9.), beat + i)) - .5);
          for (float k = 0.; k < 3.; k++) { float w = r * (.62 - .2 * k), l = len * (1. - .22 * k) * (1. + rag * .8); float d = max(abs(q.x) - w * (1. - q.y / max(l, 1e-3)), -q.y); o = put(o, k < .5 ? deep : k < 1.5 ? mix(deep, C.y > .5 ? H(0xffc4b4) : H(0xe3c2ff), .75) : H(0xfff6dc), cE(d) * (k < .5 ? .92 : 1.)); }
          c = at; turn = f * 5.; t = 9.;
        } else {
          /* and it breaks on the lower edge */
          float v = (u - 1.) * .46 / .62; if (v > 1.) continue; float out_ = 1. - pow(1. - sat(v * 2.2), 3.), R2 = r * 4.4 * (.35 + .65 * out_); vec2 q = p - to; float seed = floor(v * 7.) * 3. + i * 11.;
          float thin = smoothstep(.25, 1., v); q.y += r * 1.4 * thin; /* its spikes grow thin and sink away */
          for (float k = 0.; k < 4.; k++) { float d = spikes(q, R2 * (1. - .22 * k), 26. - 4. * k, seed + k, thin) + thin * r * .10 * k; o = put(o, k < .5 ? ink : k < 1.5 ? deep : k < 2.5 ? H(0xffd98a) : H(0xffffff), cE(d)); }
          continue;
        }
      } else {
        /* it hangs there: lines of light stand round it, longest in the moment it is lit */
        float s = pop(t * 1. < .32 ? T - t : T - 1., T - t + .32); s = t < .32 ? s : 1. + .03 * sin(T * 2.2 + i); r *= max(s, 0.); turn = (1. - rise(T - t, T - t + .5)) * 1.6 + .05 * sin(T * 1.3 + i * 2.);
        /* a cross of light behind it that shoots out and draws back in, its violet shadow a little to the side */
        vec2 q = p - c; float far = 1. + 3.2 * pow(sat(1. - t / .45), 2.), beatr = 1. + .10 * sin(T * 3. + i * 1.7);
        o = put(o, deep, cE(star4((q - vec2(.10, -.10) * r) * vec2(1.25, .62), r * 1.28 * far * beatr)) * step(.02, t));
        o = put(o, H(0xffe6b0), cE(star4(tu(q, .7854), r * .92 * far)) * step(.02, t));
        o = put(o, H(0xfff6dc), cE(star4(q * vec2(.8, 2.2), r * 1.5 * far * step(t, .45))) * step(.02, t));
      }
      vec2 q = tu(p - c, turn); if (max(abs(q.x), abs(q.y)) > r * 1.1) continue;
      o = put(o, H(0xf4bc48), cE(star4(q, r * .9)));
      if (C.x > .5) { vec4 s = lay(L0, Q0, q, r); float sheen = abs(q.x + q.y * .6 - mix(-1.6, 1.6, fract(T * .45 + i * .2)) * r); s.rgb += s.a * .45 * smoothstep(r * .16, 0., sheen); if (C.y > .5) { float l = dot(s.rgb, vec3(.3, .55, .15)) / max(s.a, .01); s.rgb = s.a * (l > .78 ? H(0xffffff) : l > .5 ? H(0xe2464c) : H(0x8c1218)); } o = o * (1. - s.a) + s; }
    }
    return o;
  }`;

  const worlds = {
    home: { art: ["home_sky", "home_cloud1", "home_cloud2", "home_town", "home_train", "home_near"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float d = S.x, k = max(1., Z / 1.15), high = min(.70, 1.24 - .5 * Z / k), look_ = mix(high, -.24 / k, d * d * (3. - 2. * d)), ty = -.24 - look_ * k, low = .5 * max(Z - 1., 0.);
        vec2 s = vec2(p.x / k, p.y / k + look_) + M * .002; vec3 c = back(L0, Q0, s);
        float up = smoothstep(.10, .42, s.y); c += H(0xdfe8ff) * up * (glints(s, 15., .30, S.y * .8) * .8 + glints(s + 3., 7., .34, S.y)); c = mix(c, H(0xfff0c8), up * glints(s + 7., 3.6, .30, S.y));
        c = fallen(c, p);
        vec2 q = p - vec2(T * .0022, mix(-.12 - low, 1.35 + low, pow(d, 1.15))); vec4 a = wide(L1, Q1, q + M * .004); if (q.y < Q1.z) a = vec4(0.);
        c = over(c, a, 1.);
        /* the town: under the clouds from the start, it comes up as the look sinks */
        vec2 t = p - vec2(0., ty) + M * .005;
        if (t.y < Q3.w) {
          vec4 b = wide(L3, Q3, t); float lum = dot(b.rgb, vec3(.33)); float warm = b.a * smoothstep(.18, .42, b.r - b.b);
          b.rgb *= 1. + .16 * warm * sin(T * 1.3 + h21(floor(t * 90.)) * 40.);
          float sea = smoothstep(.235, .22, t.y) * smoothstep(.13, .17, t.y) * step(b.b * .9, b.r); b.rgb += b.a * sea * H(0xffd8b0) * .5 * smoothstep(.72, .86, ns(vec2(t.x * 34. + T * .5, t.y * 300. - T * .9)));
          c = over(c, b);
          float n = floor(T / 24.), u = fract(T / 24.) * 24., dir = mod(n, 2.) * 2. - 1.; if (u < 15.) { vec2 r = t + vec2(dir * (u * .30 - 2.25), 0.); c = over(c, lay(L4, Q4, vec2(dir * r.x, r.y), 1.)); }
        }
        q = p - vec2(-T * .0040, mix(-.30 - low, 1.9 + low, pow(d, 1.05))); a = wide(L2, Q2, q + M * .008); if (q.y < Q2.z) a = vec4(0.); c = over(c, a, 1.);
        t = p - vec2(0., ty * 1.55) + M * .012; if (t.y < Q5.w) c = over(c, wide(L5, Q5, t));
        return calm(c, .92);
      }` },
    home_closed: { art: ["closed0_far", "closed0_near"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y = mix(-.26, .05, S.x); vec3 c = back(L0, Q0, p - vec2(0., y) + M * .003);
        float l = dot(c, vec3(.33)); c = fallen(c, p); vec4 n = wide(L1, Q1, p - vec2(0., y * 1.5 - .10) + M * .010); if (abs(p.x) > 1.02) n = vec4(0.); c = over(c, n);
        /* the only things that move are flakes of light, going up */
        c = mix(c, H(0xdff0ff), .75 * sat(motes(p, 7., vec2(.02, .10 + S.y * .5), .22, 3.) + motes(p, 4., vec2(-.01, .07 + S.y * .5), .14, 8.)));
        return calm(c, .9);
      }` },
    home_title: { art: ["snail1_sky", "snail1_road"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y = mix(-.22, .10, S.x); vec2 q = p - vec2(0., y); vec3 c = back(L0, Q0, q + M * .003); c = over(c, wide(L1, Q1, q + M * .008));
        /* printed in two colours: black and red, paper white for the lamps */
        float l = dot(c, vec3(.34, .52, .14)) * (1. + .05 * (ns(p * 240.) - .5)); vec3 r = mix(H(0x0a090b), H(0x8f101c), smoothstep(.10, .42, l)); r = mix(r, H(0xe23a34), smoothstep(.42, .66, l)); r = mix(r, H(0xfff1e2), smoothstep(.72, .92, l));
        /* now and then a frame of the reel is missing */
        float k = fract(T / 17.) * 17.; if (k < .10) r = H(0x0a090b); else if (k < .20) r = H(0xb3121f);
        return calm(fallen(r, p), .72);
      }` },
    home_gold: { art: ["twilight1_sky", "twilight1_garden", "twilight1_front", "moth"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y = mix(-.30, .06, S.x); vec3 c = back(L0, Q0, p - vec2(0., y * .6) + M * .002); c = over(c, wide(L1, Q1, p - vec2(0., y) + M * .006)); vec2 q = p - vec2(0., y * 1.5 - .06) + M * .014; c = over(c, lay(L2, Q2, q, 1.));
        float l = dot(c, vec3(.33)); c = mix(vec3(l), c, .85) * mix(H(0x9c5648), H(0xffd090), smoothstep(.15, .80, l)) * .95; c = fallen(c, p);
        for (float i = 0.; i < 5.; i++) { float u = T * (.035 + .012 * i) + i * .37, k = fract(u); vec2 at = vec2((k - .5) * 2.7 * (mod(i, 2.) * 2. - 1.), .28 * sin(u * 9. + i * 2.) + .14 * sin(T * 1.7 + i) - .02); c = over(c, fly(L3, Q3, tu(p - at, .5 * sin(T + i)), .030 + .008 * i, .5 + .5 * sin(T * 9. + i * 2.))); }
        c = mix(c, H(0xffd469), .6 * motes(p, 6., vec2(.02, .05), .16, 4.));
        return calm(c, .84);
      }` },
    home_elysiae: { art: ["khas0_sky", "khas0_land_dawn", "khas0_mid_dawn", "khas0_front_dawn"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y = mix(-.34, .10, S.x), g = sin(p.x * 5. - T * 1.1) * .5 + sin(p.x * 13. - T * 2.3) * .2; vec3 c = back(L0, Q0, p - vec2(T * .002, y * .5)); c = mix(c, H(0xffe2b4), .55 * smoothstep(.6, -.1, p.y - y));
        c = over(c, wide(L1, Q1, p - vec2(0., y) + M * .004)); vec2 q = p - vec2(0., y * 1.2); float b = sat((q.y + .5) * 1.4); c = over(c, wide(L2, Q2, q + vec2(g * .006 * b, 0.) + M * .008)); q = p - vec2(0., y * 1.5); b = sat((q.y + .8) * 1.3); c = over(c, wide(L3, Q3, q + vec2(g * .016 * b * b, 0.) + M * .014));
        c = mix(c, H(0xfff6e4), .30); vec2 f = falling(p, 16.); c = mix(c, mix(H(0xe88a2c), H(0xffffff), f.y), f.x * S.z);
        return c;
      }` },
    home_verita: { art: ["ver1_stage", "ver_star"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); float y = mix(-.10, .06, S.x), z = mix(1., 1.08, S.x); vec3 c = back(L0, Q0, (p - vec2(0., y)) / z + M * .004);
        c *= .72 + .38 * exp(-3. * dot(p - vec2(.0, -.1), p - vec2(.0, -.1))); c = fallen(c, p);
        /* black stars on golden threads */
        for (float i = 0.; i < 9.; i++) { float h = h11(i * 2.7 + 1.), x = (i / 8. - .5) * 2.3 + (h - .5) * .12, l = .10 + .42 * h11(i * 5.1), a = .05 * sin(T * (.6 + .4 * h) + i) + .05 * S.y * sin(T * 7. + i); vec2 o = vec2(x, .95 + y * .5), q = tu(p - o, a); float s = .035 + .035 * h11(i + 3.), end = -(.45 + l) - S.w * 0.; c = mix(c, H(0xc99a48), cE(max(abs(q.x) - .0011, end + s - q.y)) * .8); vec2 m = q - vec2(0., end); m.x /= .35 + .65 * abs(cos(T * (.4 + .3 * h) + i * 1.3)); c = over(c, lay(L1, Q1, m, s)); }
        c = mix(c, H(0xd9b4ff), .5 * motes(p, 6., vec2(.01, -.04), .2, 6.));
        return calm(c, .86);
      }` },

    /* ---------- the three routes ---------- */
    route_1: { art: ["route1_back", "route1_book", "route1_page"], pic: `
      vec3 pic(vec2 p) {
        p = view(p); vec2 s = p / (1.14 + .10 * K); vec3 c = back(L0, Q0, s + M * .003); float on = step(.10, T), warm = rise(.10, .5);
        /* one lamp from above, on a book */
        float cone = cE(abs(p.x) - mix(.40, .06, sat((p.y + .30) / 1.0))) * step(-.32, p.y), pool = cE(length((p - vec2(0., -.32)) * vec2(1., 3.6)) - .44);
        c *= mix(vec3(.14, .11, .16), vec3(.42, .36, .40), warm); c += on * (H(0xffdca0) * (.10 * cone + .16 * max(pool, 0.)));
        float up = .10 * (1. - pop(.12, .55)); vec2 q = p - vec2(0., -.31 - up + .006 * sin(T * 2.)); c = shade(c, cE(length((p - vec2(0., -.50)) * vec2(1., 5.)) - .36), vec3(.3, .2, .25), .8 * on); c = over(c, lay(L1, Q1, q, .72), on);
        /* its pages take off */
        for (float i = 0.; i < 22.; i++) { float h = h11(i * 3.3), st = .22 + i * .030, u = (T - st) / (1.0 + .5 * h); if (u < 0. || u > 1.) continue; float a = (h11(i * 1.9) - .5) * 2.7, r = 1.5 * (1. - pow(1. - u, 2.)); vec2 at = vec2(sin(a) * r, -.30 + cos(a) * r * .72 + .05 * sin(u * 9. + i)); float k = .5 + .75 * u; vec2 m = tu(p - at, a * .6 + T * (h - .5) * 7.); m.y /= .30 + .70 * abs(sin(T * (3. + 2. * h) + i)); c = over(c, part(L2, Q2, vec2(.21 + .42 * mod(i, 3.), .21), vec2(.205), m, k)); }
        c = mix(c, H(0xffe6b8), .5 * cone * on * motes(p, 8., vec2(.02, -.05), .3, 3.));
        return c * on * words(p);
      }` },
    route_2: { art: ["route2_back", "route2_parts"], pic: `
      vec2 at_(float i) { float n = tall(); vec2 w = vec2(mod(i, 4.) - 1.5, .5 - floor(i / 4.)); vec2 a = vec2(w.x / 1.5 * (min(edge(), 1.1) - .17) + (w.y > 0. ? .02 : -.03), w.y * .67 + .03 * sin(i * 2.)), b = vec2((mod(i, 2.) - .5) * .42, .60 - floor(i / 2.) * .15 - step(3.5, i) * .62); return mix(a, b, n); }
      vec3 pic(vec2 p) {
        p = view(p) + kick(.62, .016); vec3 c = back(L0, Q0, p / (1.16 - .08 * K) + M * .002);
        /* the current runs out from the middle, along the copper */
        float l = dot(c, vec3(.33)), r = length(p * vec2(.8, 1.)), wv = smoothstep(.16, 0., abs(r - T * 1.25 + .10)) + smoothstep(.12, 0., abs(r - (T - .62) * 1.7)) * step(.62, T); c += smoothstep(.22, .40, l) * (H(0x6fb4ff) * 1.1 * wv + H(0x2c4c90) * .35);
        for (float i = 0.; i < 8.; i++) { float h = h11(i * 4.7), st = .04 + .055 * i, u = pop(st, st + .50); vec2 go = at_(i), from = normalize(go + vec2(.001, .002)) * 1.9; float t = sat((T - st) / .5); if (T < st) continue; vec2 at = mix(from, go, u) + .008 * vec2(sin(T * 1.6 + i), cos(T * 1.9 + i * 2.)); vec2 m = tu(p - at, (1. - u) * (h - .5) * 6. + .05 * sin(T * 1.2 + i)); vec2 o = vec2((mod(i, 4.) - 1.5) * .46, (.5 - floor(i / 4.)) * .46); float k = 1.02 - .2 * tall();
          c = shade(c, part(L1, Q1, o, vec2(.228), m + vec2(-.020, .028), k).a, vec3(.20, .22, .34), .75); c = over(c, part(L1, Q1, o, vec2(.228), m, k)); }
        c = mix(c, H(0xffffff), .75 * haste(p, vec2(0.), floor(T * 14.), .55) * smoothstep(.40, .0, T));
        return c * words(p);
      }` },
    route_3: { art: ["route3_back", "route3_tools"], pic: `
      vec3 pic(vec2 p) {
        p = view(p) + kick(.02, .012); vec3 c = back(L0, Q0, p / (1.05 + .05 * K) + M * .002) * mix(.5, 1., rise(.0, .3)); float n = tall();
        for (int pass = 0; pass < 2; pass++) for (float i = 0.; i < 8.; i++) {
          float h = h11(i * 2.3 + 1.), x = (i - 3.5) / 3.5 * mix(min(edge(), 1.05) - .09, .118 * 3.5, n), far = abs(i - 3.5) / 3.5, st = .03 + .05 * mod(i * 3., 8.), y = mix(mix(.40, .06, far * far) - .05 * mod(i, 2.), mix(.62, .50, mod(i, 2.)), n), k = mix(.92, .62, n);
          y += (1. - pop(st, st + .42)) * 1.1; if (T < st) continue; float t = T - st, a = (h > .5 ? 1. : -1.) * .22 * exp(-t * 1.9) * cos(t * 7.5 + h) + .02 * sin(T * 1.5 + i);
          vec2 o = vec2(x, 1.05), q = p - o; if (pass == 0) q += vec2(-.022, .030); q = tu(q, a); vec2 m = q - vec2(0., y - 1.05); float top = (i > 4.5 && i < 6.5 ? .12 : .262) * k;
          float cord = max(abs(q.x + .0012 * sin(q.y * 90.)) - .0030, top + .004 - m.y); vec4 s = part(L1, Q1, vec2((i - 3.5) * .30, 0.), vec2(.149, .279), m, k);
          if (pass == 0) c = shade(c, max(s.a, cE(cord)), vec3(.30, .24, .26), .8);
          else { c = mix(c, H(0x24083c), cE(cord - .0022)); c = mix(c, mix(H(0x9a45ff), H(0xe0c0ff), step(.5, fract(q.y * 60. + q.x * 80.))), cE(cord)); c = over(c, s); }
        }
        c = mix(c, H(0xffe0a8), .45 * motes(p, 7., vec2(.02, -.03), .25, 2.) * smoothstep(.9, .1, length(p - vec2(.1, .3))));
        return c * words(p);
      }` },
  };

  const art = (window.WORLD_ART = window.WORLD_ART || {});
  Object.entries(worlds).forEach(([name, w]) => {
    window.WORLDS[name] = INK + (name.startsWith("home") ? SKY : CARD) + w.pic + FOOT;
    art[name] = w.art;
  });
  window.WORLDS.four = INK + four;
  art.four = ["star4"];
})();
