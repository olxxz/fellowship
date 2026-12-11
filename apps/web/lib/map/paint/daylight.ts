// A luz do dia no mapa: a partir da hora (0 a 24), a cor do ambiente, de onde vem o sol e como ficam as sombras.
//
// O mapa é visto de cima com o norte para o alto. O sol nasce à direita (leste) às 6h, passa pelo alto ao meio-dia
// e se põe à esquerda (oeste) às 18h. De noite não há sol: só o ambiente azulado e as luzes que o mestre puser.

export interface DayLight {
  /** Cor que multiplica o mapa inteiro (1, 1, 1 = luz branca do meio-dia). */
  ambient: [number, number, number];
  /** Para onde fica o sol, no plano do mapa (vetor de tamanho 1; y para baixo, como na tela). */
  sun: [number, number];
  /** Altura do sol: 0 no horizonte (ou de noite), 1 a pino. */
  elevation: number;
  /** Quanto a sombra se afasta do objeto (1 = o tamanho normal; maior com o sol baixo). */
  shadowLength: number;
  /** Força da sombra (0 de noite, 1 de dia). */
  shadowStrength: number;
  /** O nome da hora, para a tela. */
  label: string;
}

/** Cores do ambiente ao longo do dia (hora, r, g, b), interpoladas entre si. */
const AMBIENT: Array<[number, number, number, number]> = [
  [0, 0.17, 0.21, 0.37],
  [4.5, 0.19, 0.22, 0.39],
  [6, 0.72, 0.56, 0.55],
  [7.5, 0.95, 0.89, 0.82],
  [10, 1, 0.99, 0.97],
  [12, 1, 1, 1],
  [15.5, 1, 0.97, 0.9],
  [17.3, 1, 0.8, 0.58],
  [18.4, 0.6, 0.45, 0.55],
  [19.6, 0.22, 0.24, 0.41],
  [24, 0.17, 0.21, 0.37],
];

const LABELS: Array<[number, string]> = [
  [5, "Madrugada"],
  [7, "Amanhecer"],
  [11, "Manhã"],
  [13.5, "Meio-dia"],
  [16.5, "Tarde"],
  [19, "Entardecer"],
  [24, "Noite"],
];

export function dayLight(hour: number): DayLight {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < AMBIENT.length - 2 && AMBIENT[i + 1]![0] <= h) i++;
  const [h0, r0, g0, b0] = AMBIENT[i]!;
  const [h1, r1, g1, b1] = AMBIENT[i + 1]!;
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  const ambient: [number, number, number] = [r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t];

  // O sol faz meia volta das 6h às 18h: direita → alto → esquerda.
  const angle = (Math.PI * (h - 6)) / 12;
  const isDay = h > 6 && h < 18;
  const elevation = isDay ? Math.sin(angle) : 0;
  const sun: [number, number] = isDay ? [Math.cos(angle), -Math.sin(angle)] : [0, -1];
  // Ao meio-dia a sombra fica quase embaixo do objeto; com o sol baixo, comprida.
  const shadowLength = 0.6 + (1 - elevation) * 2.2;
  const shadowStrength = isDay ? Math.min(1, elevation * 3) : 0;
  const label = LABELS.find(([limit]) => h < limit)?.[1] ?? "Noite";
  return { ambient, sun, elevation, shadowLength, shadowStrength, label };
}

/** "14:30". */
export function formatHour(hour: number) {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, "0")}:${String(m === 60 ? 0 : m).padStart(2, "0")}`;
}
