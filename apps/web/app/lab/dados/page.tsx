import type { Metadata } from "next";
import { LabDados } from "@/components/lab/dados/LabDados";

export const metadata: Metadata = { title: "Laboratório de dados", robots: { index: false, follow: false } };

// Comparar as tecnologias de dados 3D lado a lado (só para decidir; nada aqui vai ao banco).
export default function LabDadosPage() {
  return <LabDados />;
}
