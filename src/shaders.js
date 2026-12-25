// GLSL for the body. Everything is additive light on black, except the heart and the brain,
// which are solid. Positions are in metres: the feet are at y = 0, the heart is at about 1.3.

export const PULSES = 8;                                   // presses whose light is still travelling
export const HEART = [0.022, 1.305, 0.022];
export const CHEST = [0, 1.292, 0.115];                    // where the hands go

const vec3 = (v) => `vec3(${v.map((n) => n.toFixed(3)).join(', ')})`;

// A press dents the chest; a beat squeezes the heart.
export const bodyVertex = `
  uniform float uPress, uSqueeze, uTime;
  const vec3 CHEST = ${vec3(CHEST)};
  const vec3 HEART = ${vec3(HEART)};
  vec3 deform(vec3 p) {
    vec2 d = (p.xy - CHEST.xy) * vec2(1.0, 0.85);
    float w = exp(-dot(d, d) / 0.0125);
    p.z -= uPress * 0.05 * w * smoothstep(-0.07, 0.10, p.z);
    return p;
  }
  attribute float _dist;                    // distance from the heart, measured along the vessels
  varying vec3 vN, vV, vP; varying float vD;
  void main() {
    vec3 p = position;
    #ifdef IS_HEART
      vec3 r = p - HEART;
      p = HEART + r * (1.0 - uSqueeze * (0.13 + 0.05 * sin(r.y * 60.0)));
    #endif
    p = deform(p);
    vP = position; vD = _dist * 1.8;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

const common = `
  precision highp float;
  varying vec3 vN, vV, vP; varying float vD;
  uniform float uTime, uBrain, uFlow, uLife, uFade;
  uniform vec2 uPulse[${PULSES}];           // x: age in seconds, y: strength
  // The light of every recent press, seen at a point this far along the vessels.
  float wave(float dist, float width) {
    float s = 0.0;
    for (int i = 0; i < ${PULSES}; i++) {
      float front = uPulse[i].x * 1.15;     // slowed down so the eye can follow it
      float k = (dist - front) / width;
      s += uPulse[i].y * exp(-k * k) * exp(-dist * 0.55);
    }
    return s;
  }
  // the legs dissolve into the dark, so the eye stays on the heart and the brain
  float keep() { return mix(1.0, smoothstep(0.90, 1.06, vP.y), 1.0 - smoothstep(0.17, 0.21, abs(vP.x))); }
`;

// Skin, bones, lungs and veins: glass that only shows at its edges.
export const shellFragment = common + `
    uniform vec3 uColor; uniform float uAlpha, uPow, uBase, uHead;
    void main() {
      float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPow);
      float head = mix(1.0, uHead, smoothstep(1.50, 1.58, vP.y));
      gl_FragColor = vec4(uColor * (uBase + f) * uAlpha * uFade * keep() * head, 1.0);
    }`;

export const arteryFragment = common + `
    void main() {
      vec3 n = normalize(vN), v = normalize(vV);
      float rim = pow(1.0 - abs(dot(n, v)), 1.4);
      float w = wave(vD, 0.075);
      vec3 c = vec3(0.20, 0.022, 0.028) * (0.30 + 0.9 * rim) * (0.55 + 0.9 * uFlow);
      c += vec3(1.0, 0.16, 0.08) * w * (0.55 + rim);
      c += vec3(1.0, 0.62, 0.30) * pow(w, 3.0) * 0.45;
      #ifdef IS_HEART
        gl_FragColor = vec4(c * keep(), uFade);              // solid: it fades away, not to black
      #else
        gl_FragColor = vec4(c * uFade * keep(), 1.0);        // light, added to what is behind it
      #endif
    }`;

export const heartFragment = common + `
    uniform float uSqueeze;
    void main() {
      vec3 n = normalize(vN), v = normalize(vV);
      float key = max(dot(n, normalize(vec3(-0.35, 0.8, 0.55))), 0.0);
      float fill = max(dot(n, normalize(vec3(0.8, -0.1, 0.4))), 0.0);
      float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
      float spec = pow(max(dot(reflect(-normalize(vec3(-0.35, 0.8, 0.55)), n), v), 0.0), 26.0);
      vec3 cold = vec3(0.13, 0.035, 0.055), warm = vec3(0.46, 0.016, 0.018);
      vec3 base = mix(cold, warm, uLife);
      vec3 c = base * (0.06 + 1.05 * key * key + 0.22 * fill) + vec3(1.0, 0.72, 0.62) * spec * 0.30;
      c += mix(vec3(0.20, 0.22, 0.34), vec3(0.9, 0.12, 0.07), uLife) * rim * 0.42;
      c += vec3(1.0, 0.13, 0.05) * uSqueeze * (0.12 + 0.45 * rim);
      gl_FragColor = vec4(c, uFade);
    }`;

export const brainFragment = common + `
    void main() {
      vec3 n = normalize(vN), v = normalize(vV);
      float key = max(dot(n, normalize(vec3(-0.35, 0.8, 0.55))), 0.0);
      float rim = pow(1.0 - max(dot(n, v), 0.0), 2.0);
      // light spreads outward from where the arteries feed the brain
      float reach = smoothstep(0.0, 0.30, uBrain * 1.32 - (vD - 0.38) * 1.35);
      float lit = pow(reach * uBrain, 1.7);
      vec3 dead = vec3(0.030, 0.043, 0.078), alive = vec3(0.62, 0.235, 0.045);
      float fold = pow(max(dot(n, v), 0.0), 1.6);            // keeps the folds readable when it glows
      vec3 c = mix(dead * (0.25 + 1.1 * key), alive * (0.10 + 0.95 * fold + 0.35 * key), lit);
      c += mix(vec3(0.08, 0.11, 0.20), vec3(0.85, 0.36, 0.10), lit) * rim * (0.30 + 0.25 * lit);
      c += vec3(1.0, 0.46, 0.13) * wave(vD, 0.09) * (0.18 + 0.50 * lit) * (0.35 + 0.65 * fold);
      gl_FragColor = vec4(c, uFade);
    }`;

// Small points of light that twinkle on the parts of the brain that have blood.
export const sparkVertex = `attribute float seed, _dist; uniform float uTime, uBrain, uScale; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float reach = smoothstep(0.0, 0.3, uBrain * 1.32 - (_dist * 1.8 - 0.38) * 1.35);
          vA = pow(max(0.0, sin(uTime * (0.7 + seed * 1.7) + seed * 80.0)), 9.0) * reach * uBrain;
          gl_PointSize = uScale * (1.2 + 2.6 * seed) * vA / -mv.z; gl_Position = projectionMatrix * mv; }`;
export const sparkFragment = `varying float vA; uniform float uFade;
        void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * smoothstep(0.5, 0.0, r) * vA * 1.5 * uFade, 1.0); }`;

// The guide on the chest: press when the outer ring meets the inner one.
export const ringVertex = 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
export const ringFragment = `varying vec2 vUv; uniform float uBeat, uShow, uGood;
      float ring(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
      void main() { float r = length(vUv); vec3 c = mix(vec3(0.92, 0.88, 0.80), vec3(1.0, 0.72, 0.34), uGood);
        float a = ring(r, 0.34, 0.022) * 0.85 + ring(r, mix(0.95, 0.34, uBeat), 0.018) * smoothstep(0.0, 0.5, uBeat) * 0.8;
        gl_FragColor = vec4(c * a * uShow, 1.0); }`;

// The floor picks up the glow of the brain and the heart, with a soft shadow under the body.
export const floorVertex = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
export const floorFragment = `varying vec3 vW; uniform float uShow, uBrain, uSqueeze, uLife;
      float g(vec2 p, vec2 c, float s) { vec2 d = p - c; return exp(-dot(d, d) / s); }
      void main() { vec2 p = vW.xz;
        vec3 c = vec3(0.0085, 0.0115, 0.0180) * g(p * vec2(0.55, 1.0), vec2(0.1, 0.0), 0.75);
        c += vec3(0.115, 0.045, 0.010) * uBrain * g(p, vec2(-0.36, 0.0), 0.060);
        c += vec3(0.080, 0.007, 0.004) * (0.25 * uLife + uSqueeze) * g(p, vec2(0.0, 0.0), 0.08);
        float shadow = g(p * vec2(0.8, 1.5), vec2(0.0, 0.0), 0.09) * 0.35;
        gl_FragColor = vec4(c * (1.0 - shadow) * uShow, 1.0); }`;
