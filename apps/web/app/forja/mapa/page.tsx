import type { Metadata } from "next";
import { LabPintar } from "@/components/lab/pintar/LabPintar";

export const metadata: Metadata = { title: "Editor de mapas · Forja", robots: { index: false, follow: false } };

// O editor de mapas da Forja: tela inteira (fora da casca do app). Pincéis de terreno, casas, caminhos, objetos com
// estados, luz por hora do dia e andares; salva no compêndio de um Cenário e vira cena na Mesa.
export default function ForjaMapaPage() {
  return <LabPintar />;
}
