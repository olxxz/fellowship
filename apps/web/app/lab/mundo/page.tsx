import type { Metadata } from "next";
import { LabMundo } from "@/components/lab/mundo/LabMundo";

export const metadata: Metadata = { title: "Laboratório do mapa-múndi", robots: { index: false, follow: false } };

// Mapa-múndi colorido e de pergaminho, pintado ou gerado (protótipo; nada vai ao banco).
export default function LabMundoPage() {
  return <LabMundo />;
}
