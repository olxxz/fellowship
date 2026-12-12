// O shader das construções: desenha um polígono de qualquer formato com uma textura repetida. Serve para três coisas
// (uMode):
//   0. piso: a textura chapada, sem luz;
//   1. telhado de águas: a mesma conta de roofDepth() em lib/map/paint/outline.ts, por pixel. Para cada ponto, acha o
//      lado "dono" (o mais perto, entre os que têm o ponto dentro da cunha); a textura é girada para as fileiras de
//      telha ficarem paralelas ao beiral daquele lado, e a água fica mais clara ou mais escura conforme está virada
//      para o sol. Onde dois lados quase empatam é uma quina (espigão, cumeeira, rincão): uma linha escura;
//   2. telhado plano (laje, alto das ameias): a textura chapada, com a luz de cima e a linha do beiral.
// A borda do polígono é suavizada (sem serrilhado), pela distância até o lado mais perto.
//
// Os lados vêm em listas de tamanho fixo (MAX_EDGES): uE = (a.x, a.y, para dentro.x, para dentro.y), uW = as linhas
// das cunhas nas quinas a e b, uG = quais lados são empena (quatro por vec4). Tudo em pixels da arte.

import { MAX_EDGES } from "@/lib/map/paint/outline";

export const ROOF_VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition;
}
`;

export const ROOF_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
#define MAX_EDGES ${MAX_EDGES}
in vec2 vPos;
out vec4 finalColor;

uniform sampler2D uTex;
uniform vec4 uE[MAX_EDGES];
uniform vec4 uW[MAX_EDGES];
uniform vec4 uG[MAX_EDGES / 4];
uniform float uCount;
uniform float uMode;
uniform float uTile;   // pixels por repetição da textura
uniform vec3 uTint;    // cor do material vezes a luz que chega no alto
uniform vec3 uSun;     // a direção do sol (unitária; z para cima)
uniform float uPitch;  // inclinação das águas, em radianos
uniform float uShade;  // força da luz do sol (0 de noite)
uniform vec4 uColor;   // a cor/transparência do próprio objeto (do Pixi)

float cross2(vec2 u, vec2 v) { return u.x * v.y - u.y * v.x; }
float gableAt(int i) { vec4 g = uG[i / 4]; int k = i - (i / 4) * 4; return k == 0 ? g.x : k == 1 ? g.y : k == 2 ? g.z : g.w; }

void main() {
  int count = int(uCount + 0.5);
  vec2 p = vPos;
  // Dentro ou fora (par-ímpar) e a distância até o lado mais perto (para a borda suave e a linha do beiral).
  bool inside = false;
  float edgeDist = 1e9;
  for (int i = 0; i < MAX_EDGES; i++) {
    if (i >= count) break;
    vec2 a = uE[i].xy;
    vec2 b = uE[(i + 1) % count].xy;
    if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    edgeDist = min(edgeDist, length(p - (a + ab * t)));
  }
  float px = max(fwidth(p.x), 1e-4);
  float sd = inside ? edgeDist : -edgeDist;
  float cover = clamp(sd / px + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;

  vec2 dir = vec2(1.0, 0.0);
  vec2 nIn = vec2(0.0, -1.0);
  float best = 1e9;
  float second = 1e9;
  if (uMode > 0.5 && uMode < 1.5) {
    for (int i = 0; i < MAX_EDGES; i++) {
      if (i >= count) break;
      if (gableAt(i) > 0.5) continue;
      vec2 a = uE[i].xy;
      vec2 n = uE[i].zw;
      vec2 b = uE[(i + 1) % count].xy;
      vec2 d = vec2(n.y, -n.x);
      float h = dot(p - a, n);
      if (h < -1.0) continue;
      // Dentro da cunha: do lado certo da linha da quina a e da linha da quina b.
      if (cross2(uW[i].xy, p - a) * cross2(uW[i].xy, d) < -1e-3) continue;
      if (cross2(uW[i].zw, p - b) * cross2(uW[i].zw, -d) < -1e-3) continue;
      if (h < best) { second = best; best = h; dir = d; nIn = n; }
      else if (h < second) second = h;
    }
  }

  // A textura: no telhado de águas, girada com o lado dono (a borda de baixo da telha virada para o beiral).
  vec2 uv, gx, gy;
  vec2 dx = dFdx(p);
  vec2 dy = dFdy(p);
  if (uMode > 0.5 && uMode < 1.5) {
    vec2 right = -dir;
    vec2 down = -nIn;
    uv = vec2(dot(p, right), dot(p, down)) / uTile;
    gx = vec2(dot(dx, right), dot(dx, down)) / uTile;
    gy = vec2(dot(dy, right), dot(dy, down)) / uTile;
  } else {
    uv = p / uTile;
    gx = dx / uTile;
    gy = dy / uTile;
  }
  vec4 tex = textureGrad(uTex, uv, gx, gy);
  vec3 c = tex.rgb * uTint;

  if (uMode > 0.5) {
    // A luz da água: virada para o sol, cheia; de costas, uns 60%. Plano: virado para cima.
    vec3 normal = uMode < 1.5 ? normalize(vec3(-nIn * sin(uPitch), cos(uPitch))) : vec3(0.0, 0.0, 1.0);
    float direct = clamp(0.62 + 0.45 * dot(normal, uSun), 0.55, 1.0);
    c *= 0.9 + (direct - 0.9) * uShade;
    // As quinas e o contorno do beiral: linhas escuras finas, no estilo dos assets.
    float crease = uMode < 1.5 ? 1.0 - smoothstep(2.0, 4.0, second - best) : 0.0;
    float eaveLine = 1.0 - smoothstep(2.0, 3.5, sd);
    c = mix(c, vec3(0.227, 0.165, 0.102), 0.55 * max(crease, eaveLine));
  }
  float alpha = tex.a * cover;
  finalColor = vec4(c * alpha, alpha) * uColor;
}
`;
