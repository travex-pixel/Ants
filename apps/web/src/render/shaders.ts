// All visuals are procedural: no bitmap art. GLSL ES 3.0, WebGL 2.
export const groundVertex = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

export const groundFragment = /* glsl */ `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uData;
uniform float uLens;
uniform vec2 uEntrance;
uniform vec2 uSize;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 cell = vUV * uSize;
  vec4 d = texture(uData, vUV);

  // Sunlit loam: three octaves of grain, with darker litter specks.
  float n = noise(cell * 0.07) * 0.5 + noise(cell * 0.31) * 0.3 + noise(cell * 1.9) * 0.2;
  vec3 col = mix(vec3(0.40, 0.315, 0.225), vec3(0.545, 0.44, 0.325), n);
  col = mix(col, vec3(0.33, 0.27, 0.18), step(0.80, noise(cell * 0.9 + 31.0)) * 0.35);
  col = mix(col, vec3(0.37, 0.43, 0.24), smoothstep(0.74, 0.86, noise(cell * 0.045 + 90.0)) * 0.30);

  // Stones, with a soft contact shadow on the ground around them.
  vec3 stone = mix(vec3(0.34, 0.33, 0.31), vec3(0.52, 0.50, 0.47), noise(cell * 0.45 + 7.0));
  col *= 1.0 - 0.32 * smoothstep(0.0, 0.4, d.r) * (1.0 - smoothstep(0.4, 0.6, d.r));
  col = mix(col, stone, smoothstep(0.4, 0.6, d.r));

  // Food: glossy sugar, dark insect.
  float sugar = smoothstep(0.25, 0.6, d.b);
  col = mix(col, mix(vec3(0.80, 0.58, 0.20), vec3(0.97, 0.80, 0.38), noise(cell * 1.3)), sugar * 0.92);
  col = mix(col, vec3(0.20, 0.155, 0.12), smoothstep(0.25, 0.6, d.a) * 0.92);

  // The nest entrance: a crater of excavated pellets around a dark hole.
  float de = distance(cell, uEntrance + 0.5);
  col = mix(col, vec3(0.62, 0.52, 0.39) * (0.8 + 0.4 * noise(cell * 2.6)), smoothstep(7.5, 3.0, de) * 0.75);
  col = mix(col, vec3(0.06, 0.047, 0.035), smoothstep(2.6, 1.5, de));

  // Trails lens: the world steps back and scent glows warm gold.
  if (uLens > 0.5) {
    float g = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(g), 0.5) * 0.62;
    col += vec3(1.0, 0.76, 0.28) * pow(d.g, 0.75) * 1.25;
  }
  finalColor = vec4(col, 1.0);
}`;

export const antVertex = /* glsl */ `
in vec2 aPosition;
in vec4 aMove;   // previous xy, current xy, in cells
in vec4 aLook;   // heading (radians), size, load, selected
out vec2 vLocal;
out float vLoad;
out float vDetail;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uAlpha;
uniform float uZoom;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec2 p = mix(aMove.xy, aMove.zw, uAlpha);
  float body = 0.74 * aLook.y;            // half-length in cells
  float least = 1.5 / uZoom;              // never smaller than a 3 px dot
  float h = max(body, least);
  float c = cos(aLook.x), s = sin(aLook.x);
  vec2 q = aPosition * h;
  gl_Position = vec4((mvp * vec3(p + vec2(q.x * c - q.y * s, q.x * s + q.y * c), 1.0)).xy, 0.0, 1.0);
  vLocal = aPosition;
  vLoad = aLook.z;
  vDetail = clamp((body * uZoom - 2.5) / 5.0, 0.0, 1.0);
}`;

export const antFragment = /* glsl */ `
in vec2 vLocal;
in float vLoad;
in float vDetail;
out vec4 finalColor;
uniform float uLens;

float ell(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return dot(d, d); }
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main() {
  vec2 p = vLocal;
  vec3 chitin = vec3(0.078, 0.063, 0.05);
  if (vDetail <= 0.0) {
    // Territory zoom: a dot. Dense traffic reads as a line.
    float a = smoothstep(1.0, 0.55, dot(p, p));
    vec3 c = uLens > 0.5 ? vec3(0.95, 0.90, 0.78) : chitin;
    finalColor = vec4(c * a, a) * (uLens > 0.5 ? 0.85 : 0.92);
    return;
  }
  // Head, thorax, gaster.
  float gaster = ell(p, vec2(-0.52, 0.0), vec2(0.40, 0.25));
  float thorax = ell(p, vec2(0.04, 0.0), vec2(0.25, 0.14));
  float head = ell(p, vec2(0.50, 0.0), vec2(0.19, 0.18));
  float m = min(gaster, min(thorax, head));
  float a = smoothstep(1.2, 0.8, m);
  // Legs and antennae appear with zoom.
  float y = abs(p.y);
  vec2 q = vec2(p.x, y);
  float l = min(seg(q, vec2(0.16, 0.08), vec2(0.42, 0.62)), min(seg(q, vec2(0.04, 0.08), vec2(0.02, 0.70)), seg(q, vec2(-0.08, 0.08), vec2(-0.44, 0.66))));
  l = min(l, seg(q, vec2(0.62, 0.08), vec2(0.92, 0.34)));
  a = max(a, smoothstep(0.055, 0.02, l) * vDetail);
  vec3 col = chitin + vec3(0.30, 0.24, 0.19) * smoothstep(0.55, 0.0, ell(p, vec2(-0.58, -0.07), vec2(0.20, 0.10))) * vDetail;
  // What she carries: sugar swells the gaster gold, protein sits in the mandibles.
  if (vLoad > 1.5) {
    float f = smoothstep(1.2, 0.7, ell(p, vec2(0.80, 0.0), vec2(0.16, 0.16)));
    col = mix(col, vec3(0.42, 0.33, 0.25), f); a = max(a, f);
  } else if (vLoad > 0.5) {
    col = mix(col, vec3(0.78, 0.56, 0.20), smoothstep(1.0, 0.2, gaster) * 0.75);
  }
  if (uLens > 0.5) col = mix(col, vec3(0.95, 0.90, 0.78), 0.55);
  finalColor = vec4(col * a, a);
}`;
