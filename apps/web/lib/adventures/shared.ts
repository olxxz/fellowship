// Assets das sagas: o que aparece em mais de uma história é uma coisa só (o badalo do Santa Ifigênia é o mesmo
// que se parte no Farol de Vel). Ao levar uma aventura para a campanha, essas entradas ganham uma chave da saga e
// não se repetem no compêndio, mesmo levando as duas histórias. Também ficam aqui os assets de mundo que as
// cenas citam sem virar item de inventário (o livro do farol, o mestre Valério, os sete navios).

export type SharedKind = "personagem" | "item" | "local" | "nota";

export interface SharedAsset {
  kind: SharedKind;
  nome: string;
  descricao: string;
  /** Aventura e chave (cena, item, personagem ou lugar) de onde vem a arte em ASCII. */
  arteDe?: { aventura: string; tipo: "cena" | "item" | "npc"; chave: string };
}

export interface SagaAssets {
  /** Por aventura: "tipo:chave" na aventura → chave do asset da saga. */
  map: Record<string, Record<string, string>>;
  assets: Record<string, SharedAsset>;
  /** Assets de mundo que entram com cada aventura (chaves de `assets`). */
  extras: Record<string, string[]>;
}

export const SAGA_ASSETS: Record<string, SagaAssets> = {
  "sino-de-vel": {
    map: {
      "santa-ifigenia": { "item:badalo": "badalo", "local:pedras": "pedras", "local:lampada": "sala-da-lampada", "local:baia": "baia" },
      "farol-de-vel": { "item:badalo": "badalo", "local:pedras": "pedras", "local:topo": "sala-da-lampada" },
    },
    assets: {
      badalo: {
        kind: "item",
        nome: "Badalo de bronze",
        descricao:
          "Fundido por mestre Valério para o sino do farol de Vel. O aprendiz Tomé o levou a bordo do Santa Ifigênia e ele chegou às mãos da faroleira Joana na noite do naufrágio. Cem anos depois, já verde de idade, se parte e cai nas pedras ao pé da torre.",
        arteDe: { aventura: "santa-ifigenia", tipo: "item", chave: "badalo" },
      },
      pedras: {
        kind: "local",
        nome: "Pedras ao pé do farol",
        descricao: "Rocha molhada, poças de maré e uma escada de ferro presa na pedra, subindo até a torre. É por aqui que se chega do mar.",
        arteDe: { aventura: "farol-de-vel", tipo: "cena", chave: "pedras" },
      },
      "sala-da-lampada": {
        kind: "local",
        nome: "Sala da lâmpada",
        descricao: "O alto do farol de Vel: a lâmpada, a lente grande e o sino do farol pendurado numa trave, irmão do sino afundado.",
        arteDe: { aventura: "farol-de-vel", tipo: "cena", chave: "topo" },
      },
      baia: {
        kind: "local",
        nome: "Baía de Vel",
        descricao: "Água mansa demais e névoa que vem e vai. No fundo, entre pedras, está o Santa Ifigênia com o sino de São Brás.",
        arteDe: { aventura: "santa-ifigenia", tipo: "cena", chave: "mar" },
      },
      vel: {
        kind: "local",
        nome: "Vel",
        descricao: "Vila de pescadores numa baía do litoral, com um cais de madeira, casas baixas e o farol no alto do penhasco. Todo mundo conhece todo mundo, e ninguém fala do sino.",
        arteDe: { aventura: "farol-de-vel", tipo: "cena", chave: "cais" },
      },
      "sino-sao-bras": {
        kind: "item",
        nome: "Sino de São Brás",
        descricao: "O sino grande, feito para a igreja nova de São Brás, no sul. Bronze de sete sinos de navios afundados. Afundou com o Santa Ifigênia e toca no fundo da baía quando o farol falha.",
        arteDe: { aventura: "santa-ifigenia", tipo: "cena", chave: "porao" },
      },
      "sino-do-farol": {
        kind: "item",
        nome: "Sino do farol",
        descricao: "Irmão do sino de São Brás, fundido no mesmo vazamento. Quando ele toca, o afundado responde e se cala. Sem badalo, fica mudo.",
        arteDe: { aventura: "farol-de-vel", tipo: "cena", chave: "resposta" },
      },
      "livro-do-farol": {
        kind: "item",
        nome: "Livro do farol",
        descricao: 'Livro de capa de couro onde cada faroleiro de Vel escreve as noites. Na primeira página, a letra de Joana: "O sino do farol tem que responder."',
      },
      valerio: {
        kind: "personagem",
        nome: "Mestre Valério",
        descricao: "Fundidor de sinos do porto do norte. Fundiu os dois sinos irmãos com bronze afogado e mandou uma carta pedindo perdão. Ninguém sabe por quê.",
      },
      "sete-navios": {
        kind: "nota",
        nome: "Os sete navios",
        descricao: "Os nomes gravados na borda do sino de São Brás: os navios cujos sinos o mar devolveu e que viraram o bronze. O último nome está riscado.",
      },
      "diario-ilda": {
        kind: "item",
        nome: "Diário de Ilda",
        descricao: "Caderno de capa de couro inchada de umidade, guardado no porão do farol. As últimas páginas ficam cada vez mais tortas, e numa margem há um sino desenhado.",
        arteDe: { aventura: "farol-de-vel", tipo: "cena", chave: "porao-diario" },
      },
    },
    extras: {
      "santa-ifigenia": ["vel", "sino-sao-bras", "sino-do-farol", "livro-do-farol", "valerio", "sete-navios"],
      "farol-de-vel": ["vel", "baia", "sino-sao-bras", "sino-do-farol", "livro-do-farol", "diario-ilda"],
    },
  },
};
