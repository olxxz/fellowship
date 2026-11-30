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
