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
uniform float uDay;
uniform vec2 uEntrance;
uniform vec2 uSize;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Smooth bilinear read of the data texture, so cells never show as squares.
vec4 smp(vec2 cell) {
  vec2 t = cell - 0.5, f = fract(t), top = uSize - 1.0;
  vec2 p0 = clamp(floor(t), vec2(0.0), top), p1 = clamp(floor(t) + 1.0, vec2(0.0), top);
  // Texel-centre reads through texture(): works on WebGL 1 and 2, whatever the sampler's filter.
  vec4 a = texture(uData, (p0 + 0.5) / uSize), b = texture(uData, (vec2(p1.x, p0.y) + 0.5) / uSize);
  vec4 c = texture(uData, (vec2(p0.x, p1.y) + 0.5) / uSize), e = texture(uData, (p1 + 0.5) / uSize);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
}

void main() {
  vec2 cell = vUV * uSize;
  vec4 d = smp(cell);

  // The sun: its height follows the colony clock, its direction turns through the day.
  float ang = (uDay - 0.25) * 6.2832;
  float sun = sin(ang);
  float daylight = smoothstep(-0.12, 0.30, sun);
  float low = (1.0 - smoothstep(0.0, 0.55, abs(sun))) * daylight;      // dawn and dusk
  vec2 L = normalize(vec2(-cos(ang), -0.55 - 0.45 * sun));     // toward the light, in cells

  // Loam: three octaves of grain, darker litter, mossy patches, scattered pale grit.
  float n = noise(cell * 0.07) * 0.5 + noise(cell * 0.31) * 0.3 + noise(cell * 1.9) * 0.2;
  vec3 col = mix(vec3(0.385, 0.30, 0.215), vec3(0.56, 0.455, 0.335), n);
  col = mix(col, vec3(0.31, 0.25, 0.17), step(0.80, noise(cell * 0.9 + 31.0)) * 0.34);
  col = mix(col, vec3(0.36, 0.43, 0.23), smoothstep(0.72, 0.88, noise(cell * 0.045 + 90.0)) * 0.34);
  col += vec3(0.16, 0.14, 0.11) * step(0.965, hash(floor(cell * 2.0)));
  // A faint relief so the ground catches the light.
  float relief = noise((cell + L * 0.9) * 0.6) - noise((cell - L * 0.9) * 0.6);
  col *= 1.0 + relief * (0.10 + 0.22 * low);

  // Stones: lit on the sun side, casting a shadow that lengthens when the sun is low.
  float stoneMask = smoothstep(0.38, 0.62, d.r);
  float reach = 2.2 + 5.0 * low;
  float shade = max(smp(cell + L * reach).r, smp(cell + L * reach * 0.5).r);
  col *= 1.0 - 0.42 * shade * (1.0 - stoneMask) * (0.4 + 0.6 * daylight);
  vec3 stone = mix(vec3(0.33, 0.32, 0.30), vec3(0.55, 0.53, 0.49), noise(cell * 0.45 + 7.0));
  stone *= 1.0 + 0.55 * (smp(cell - L * 1.6).r - smp(cell + L * 1.6).r) + 0.10 * (noise(cell * 2.3) - 0.5);
  col = mix(col, stone, stoneMask);

  // Food: glossy sugar with a highlight, dark insect.
  float sugar = smoothstep(0.22, 0.6, d.b);
  vec3 honey = mix(vec3(0.78, 0.54, 0.16), vec3(0.98, 0.82, 0.40), noise(cell * 1.3));
  honey += vec3(0.35) * smoothstep(0.75, 1.0, noise(cell * 3.1 + L * 2.0)) * 0.6;
  col = mix(col, honey, sugar * 0.94);
  col = mix(col, vec3(0.18, 0.14, 0.11) * (0.8 + 0.5 * noise(cell * 2.9)), smoothstep(0.22, 0.6, d.a) * 0.94);

  // The nest entrance: a crater of excavated pellets around a dark hole.
  float de = distance(cell, uEntrance + 0.5);
  float pellets = 0.75 + 0.5 * noise(cell * 2.6);
  col = mix(col, vec3(0.63, 0.53, 0.40) * pellets, (1.0 - smoothstep(3.2, 8.0, de)) * 0.8);
  col *= 1.0 - 0.35 * (1.0 - smoothstep(2.2, 4.2, de));
  col = mix(col, vec3(0.05, 0.04, 0.03), (1.0 - smoothstep(1.5, 2.5, de)));

  // Time of day: warm at dawn and dusk, cool and dim at night, never too dark to read.
  vec3 grade = mix(vec3(0.44, 0.50, 0.70), vec3(1.0), daylight);
  grade += vec3(0.16, 0.05, -0.08) * low;
  col *= grade;

  // Trails lens: the world steps back and scent glows warm gold, with a soft halo.
  if (uLens > 0.5) {
    float g = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(g), 0.55) * 0.55;
    float halo = (smp(cell + vec2(1.6, 0.0)).g + smp(cell - vec2(1.6, 0.0)).g + smp(cell + vec2(0.0, 1.6)).g + smp(cell - vec2(0.0, 1.6)).g) * 0.25;
    col += vec3(1.0, 0.74, 0.26) * (pow(d.g, 0.7) * 1.05 + pow(halo, 0.9) * 0.55);
    col += vec3(1.0, 0.95, 0.80) * smoothstep(0.55, 1.0, d.g) * 0.35;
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
    float a = (1.0 - smoothstep(0.55, 1.0, dot(p, p)));
    vec3 c = uLens > 0.5 ? vec3(0.95, 0.90, 0.78) : chitin;
    finalColor = vec4(c * a, a) * (uLens > 0.5 ? 0.85 : 0.92);
    return;
  }
  // Head, thorax, gaster.
  float gaster = ell(p, vec2(-0.52, 0.0), vec2(0.40, 0.25));
  float thorax = ell(p, vec2(0.04, 0.0), vec2(0.25, 0.14));
  float head = ell(p, vec2(0.50, 0.0), vec2(0.19, 0.18));
  float m = min(gaster, min(thorax, head));
  float a = (1.0 - smoothstep(0.8, 1.2, m));
  // Legs and antennae appear with zoom.
  float y = abs(p.y);
  vec2 q = vec2(p.x, y);
  float l = min(seg(q, vec2(0.16, 0.08), vec2(0.42, 0.62)), min(seg(q, vec2(0.04, 0.08), vec2(0.02, 0.70)), seg(q, vec2(-0.08, 0.08), vec2(-0.44, 0.66))));
  l = min(l, seg(q, vec2(0.62, 0.08), vec2(0.92, 0.34)));
  a = max(a, (1.0 - smoothstep(0.02, 0.055, l)) * vDetail);
  vec3 col = chitin + vec3(0.30, 0.24, 0.19) * (1.0 - smoothstep(0.0, 0.55, ell(p, vec2(-0.58, -0.07), vec2(0.20, 0.10)))) * vDetail;
  // What she carries: sugar swells the gaster gold, protein sits in the mandibles.
  if (vLoad > 1.5) {
    float f = (1.0 - smoothstep(0.7, 1.2, ell(p, vec2(0.80, 0.0), vec2(0.16, 0.16))));
    col = mix(col, vec3(0.42, 0.33, 0.25), f); a = max(a, f);
  } else if (vLoad > 0.5) {
    col = mix(col, vec3(0.78, 0.56, 0.20), (1.0 - smoothstep(0.2, 1.0, gaster)) * 0.75);
  }
  if (uLens > 0.5) col = mix(col, vec3(0.95, 0.90, 0.78), 0.55);
  // A soft contact shadow, so she sits on the ground rather than floating over it.
  vec2 sp = p - vec2(-0.06, 0.13);
  float sh = (1.0 - smoothstep(0.5, 1.5, min(ell(sp, vec2(-0.52, 0.0), vec2(0.44, 0.30)), min(ell(sp, vec2(0.04, 0.0), vec2(0.30, 0.19)), ell(sp, vec2(0.50, 0.0), vec2(0.24, 0.23)))))) * 0.34 * vDetail * (1.0 - uLens);
  float outA = a + sh * (1.0 - a);
  finalColor = vec4(col * a, outA);
}`;
