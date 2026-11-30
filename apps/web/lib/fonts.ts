import { Bebas_Neue, Cinzel, Creepster, IM_Fell_English, Metamorphous, Orbitron, Pirata_One, Press_Start_2P, Space_Mono, Uncial_Antiqua } from "next/font/google";
import localFont from "next/font/local";

/**
 * Fonte de terminal (VT323, licença OFL) para os números dos dados. A biblioteca dos dados escolhe o tamanho da letra
 * pela face, igual para qualquer fonte; a VT323 é miúda, então vem ampliada até os números terem a altura dos da Arial (assim ficam centralizados na face).
 */
export const terminalFont = localFont({
  src: "./fonts-files/VT323-Regular.woff2",
  variable: "--font-terminal",
  display: "swap",
  declarations: [{ prop: "size-adjust", value: "128%" }],
});

// Fontes dos dados (Google Fonts, licença OFL). Só são baixadas quando algum dado usa.
export const cinzel = Cinzel({ subsets: ["latin"], display: "swap", preload: false, weight: "700", variable: "--font-dado-cinzel" });
export const uncial = Uncial_Antiqua({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-uncial" });
export const pirata = Pirata_One({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-pirata" });
export const pixel = Press_Start_2P({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-pixel" });
export const orbitron = Orbitron({ subsets: ["latin"], display: "swap", preload: false, weight: "700", variable: "--font-dado-orbitron" });
export const spaceMono = Space_Mono({ subsets: ["latin"], display: "swap", preload: false, weight: "700", variable: "--font-dado-mono" });
export const bebas = Bebas_Neue({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-bebas" });
export const creepster = Creepster({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-creepster" });
export const fell = IM_Fell_English({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-fell" });
export const metamorphous = Metamorphous({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-dado-metamorphous" });

/** Classes das variáveis das fontes dos dados (vão no <html>). */
export const diceFontVariables = [terminalFont, cinzel, uncial, pirata, pixel, orbitron, spaceMono, bebas, creepster, fell, metamorphous].map((f) => f.variable).join(" ");
