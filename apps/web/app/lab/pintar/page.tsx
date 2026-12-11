import type { Metadata } from "next";
import { LabPintar } from "@/components/lab/pintar/LabPintar";

export const metadata: Metadata = { title: "Laboratório de pintura de mapas", robots: { index: false, follow: false } };

// Editor de mapas de batalha: pincéis de terreno com mistura por altura, costa automática e objetos vistos de cima
// (protótipo; o mapa fica no navegador).
export default function LabPintarPage() {
  return <LabPintar />;
}
