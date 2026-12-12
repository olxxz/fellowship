// O shader do chão: roda na placa de vídeo, uma vez por pixel da tela, e decide a cor de cada ponto do mapa.
//
// Entradas (texturas):
// - uSplat: quanto de cada terreno há em cada ponto (R grama, G pedra, B terra, A areia; 0 a 1).
//   Onde a soma é pequena, é mar.
// - uCoast: a terra "borrada" (R pouco, G muito): diz o quão perto da água cada ponto está. Dela saem a praia
//   automática, a água rasa e a espuma. B: onde a costa é penhasco (sem praia, borda de pedra, sombra na água).
// - uT0..uT3: as texturas dos terrenos, com o mapa de altura no canal alfa.
//
// A mistura por altura: na borda entre dois terrenos, vence o que estiver mais "alto" naquele ponto (altura da
// textura + quanto daquele terreno foi pintado ali). Assim a areia entra entre os tufos de grama, em vez de um
// borrão. A conta é a de jogos de terreno (height blending), em poucas linhas no fim de main().

export const TERRAIN_VERTEX = /* glsl */ `#version 300 es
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
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uSplat;
uniform sampler2D uCoast;
uniform sampler2D uT0;
uniform sampler2D uT1;
uniform sampler2D uT2;
uniform sampler2D uT3;
uniform sampler2D uRock;    // a rocha da borda do penhasco
uniform sampler2D uWet;     // a areia molhada, rente à água
uniform sampler2D uShallow; // a água rasa (perto da terra)
uniform sampler2D uDeep;    // a água funda (longe)

uniform vec2 uWorld;   // tamanho do mapa em pixels da arte
uniform float uTile;   // quantos pixels da arte cada repetição da textura ocupa
uniform float uTime;   // segundos (água e espuma se mexem)
uniform float uBeach;  // 1: praia automática na beira da água; 0: sem

// Ruído suave (valor interpolado): manchas grandes de variação, ondas da água, espuma.
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// Ruído em camadas, cada uma girada: sem o "quadriculado" do ruído simples (água, espuma, manchas).
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = m * p * 2.03 + 3.1; a *= 0.5; }
  return s;
}

// Lê uma textura de terreno duas vezes (normal e girada) e mistura em manchas grandes: esconde a repetição.
vec4 terrain(sampler2D t, vec2 uv, float m) {
  vec4 a = texture(t, uv);
  vec2 r = mat2(0.6, -0.8, 0.8, 0.6) * uv * 0.83 + vec2(0.31, 0.57);
  return mix(a, texture(t, r), m);
}

// As alturas dos quatro terrenos num ponto (para o relevo: compara com os vizinhos).
vec4 heights(vec2 uv, float m) {
  return vec4(terrain(uT0, uv, m).a, terrain(uT1, uv, m).a, terrain(uT2, uv, m).a, terrain(uT3, uv, m).a);
}

void main() {
  vec2 world = vUV * uWorld;
  vec2 uv = world / uTile;
  vec4 w = texture(uSplat, vUV);
  vec4 coast = texture(uCoast, vUV);
  float cliff = coast.b;
  float land = clamp(w.r + w.g + w.b + w.a, 0.0, 1.0);
  // Bordas irregulares: onde dois terrenos se encontram (peso no meio do caminho), um ruído diferente para cada
  // terreno empurra a fronteira para um lado ou para o outro. Longe da borda (peso 0 ou 1) não muda nada.
  vec4 jitter = vec4(fbm(world / 150.0), fbm(world / 150.0 + 17.3), fbm(world / 150.0 + 41.7), fbm(world / 150.0 + 73.1)) - 0.5;
  w = clamp(w + jitter * 0.9 * w * (1.0 - w) * 4.0, 0.0, 1.0);

  // ---- Terra: os quatro terrenos misturados pela altura ----
  float m = smoothstep(0.35, 0.65, noise(world / 1400.0));
  vec4 c0 = terrain(uT0, uv, m);
  vec4 c1 = terrain(uT1, uv, m);
  vec4 c2 = terrain(uT2, uv, m);
  vec4 c3 = terrain(uT3, uv, m);
  // Praia automática: perto da água, a areia toma conta (a largura vem do borrado de uCoast.r).
  float beach = uBeach * (1.0 - cliff) * (1.0 - smoothstep(0.62, 0.93, coast.r));
  w.a = max(w.a, beach * land);
  // A altura da textura pesa quase tanto quanto o pincel: é ela que faz a grama "entrar" na areia pelos tufos.
  vec4 h = vec4(c0.a, c1.a, c2.a, c3.a) + w * 0.85;
  float top = max(max(h.x, h.y), max(h.z, h.w)) - 0.16;
  vec4 b = max(h - top, 0.0) * step(0.004, w);
  float bs = max(b.x + b.y + b.z + b.w, 1e-4);
  vec3 ground = (c0.rgb * b.x + c1.rgb * b.y + c2.rgb * b.z + c3.rgb * b.w) / bs;
  float groundHeight = dot(vec4(c0.a, c1.a, c2.a, c3.a), b) / bs;
  // Relevo: a inclinação vem da diferença de altura para os vizinhos; o lado virado para a luz clareia, o outro
  // escurece. A luz do relevo é FIXA (de cima, à esquerda), como numa textura pintada: se seguisse o sol, as pedras
  // e os tufos pareciam mudar de lugar ao longo do dia. A hora muda só a cor do ambiente.
  float e = 3.0 / uTile;
  float hx = dot(heights(uv + vec2(e, 0.0), m), b) / bs - groundHeight;
  float hy = dot(heights(uv + vec2(0.0, e), m), b) / bs - groundHeight;
  vec3 n = normalize(vec3(-hx * 7.0, -hy * 7.0, 1.0));
  vec3 L = normalize(vec3(-0.5, -0.6, 1.2));
  float lit = dot(n, L) / L.z;
  ground *= mix(1.0, clamp(lit, 0.8, 1.2), 0.4);
  // Manchas grandes de luz e sombra, para o campo não ficar chapado.
  ground *= mix(0.93, 1.06, noise(world / 2600.0 + 7.0));
  // Areia molhada: a textura própria, numa faixa rente à água (só na praia).
  float wet = (1.0 - smoothstep(0.5, 0.64, coast.r)) * uBeach * (1.0 - cliff);
  ground = mix(ground, terrain(uWet, uv, m).rgb, wet * 0.85);
  // Penhasco: uma borda de pedra (a textura de pedra, mais escura) na beira da terra, mais larga que a praia.
  float rim = cliff * (1.0 - smoothstep(0.51, 0.57, coast.r));
  vec3 rock = terrain(uRock, uv * 1.2, m).rgb * 0.85;
  ground = mix(ground, rock, rim);

  // ---- Água: funda longe da terra, rasa e clara perto ----
  // As texturas da água andam devagar (cada uma para um lado), maiores que as do chão; a rasa fica perto da terra.
  vec2 wuv = uv * 0.5;
  vec3 deep = terrain(uDeep, wuv + vec2(uTime * 0.004, uTime * 0.002), m).rgb;
  vec3 shallow = terrain(uShallow, wuv * 1.3 - vec2(uTime * 0.003, -uTime * 0.002), m).rgb;
  vec3 water = mix(deep * 0.85, deep, smoothstep(0.0, 0.18, coast.g));
  water = mix(water, shallow, smoothstep(0.2, 0.5, coast.g));
  // Ondulações: duas camadas de ruído andando devagar em direções diferentes, só um brilho leve nas cristas.
  float r1 = fbm(world / 320.0 + vec2(uTime * 0.03, uTime * 0.018));
  float r2 = fbm(world / 120.0 - vec2(uTime * 0.04, -uTime * 0.02));
  water += (smoothstep(0.55, 0.75, r1) * 0.05 + smoothstep(0.6, 0.8, r2) * 0.04) * vec3(0.8, 0.95, 1.0);
  water *= mix(0.95, 1.04, fbm(world / 1100.0));
  // Espuma em linhas que acompanham a margem (as curvas de "mesma distância da terra"): uma linha clara colada na
  // terra e duas ondas finas que nascem perto da praia, se afastam e somem. O ruído quebra as linhas em trechos.
  float pattern = fbm(world / 60.0 + uTime * 0.05);
  float shoreLine = smoothstep(0.38, 0.46, coast.r) * (1.0 - smoothstep(0.47, 0.5, coast.r));
  float waves = 0.0;
  for (int k = 0; k < 2; k++) {
    float phase = fract(uTime * 0.12 + float(k) * 0.5);
    float at = 0.44 - phase * 0.2;
    float lineW = 0.012;
    waves += (1.0 - smoothstep(lineW * 0.3, lineW, abs(coast.r - at))) * (1.0 - phase) * smoothstep(0.4, 0.62, pattern + 0.1 * float(k));
  }
  float foam = shoreLine * mix(0.55, 1.0, pattern) + waves * 0.75;
  // No penhasco quase não há espuma, e a água rente à pedra fica na sombra.
  foam *= 1.0 - cliff * 0.75;
  water *= 1.0 - cliff * 0.35 * smoothstep(0.25, 0.47, coast.r);
  water = mix(water, vec3(0.9, 0.96, 0.95), clamp(foam, 0.0, 1.0) * 0.8);

  // ---- A borda da terra: irregular, segue o relevo das texturas e um ruído miúdo ----
  float edge = land + (groundHeight - 0.5) * 0.14 + (noise(world / 24.0) - 0.5) * 0.06;
  float isLand = smoothstep(0.47, 0.53, edge);
  // Contorno: uma linha escura fina onde a terra acaba (forte no penhasco, leve na praia), como nos mapas desenhados.
  float outline = smoothstep(0.43, 0.49, edge) * (1.0 - smoothstep(0.5, 0.56, edge));
  vec3 color = mix(water, ground, isLand);
  color *= 1.0 - outline * mix(0.25, 0.65, cliff);
  finalColor = vec4(color, 1.0);
}
`;
