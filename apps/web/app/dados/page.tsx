import type { Metadata } from "next";
import { DiceStudio } from "@/components/dice/DiceStudio";
import styles from "../design-system/page.module.sass";

export const metadata: Metadata = { title: "Dados" };

/** Área de dados: escolher fonte, cor, material, textura, símbolo, críticos e som dos dados 3D. */
export default async function DadosPage({ searchParams }: { searchParams: Promise<{ campanha?: string; nome?: string }> }) {
  const q = await searchParams;
  const campaign = q.campanha && /^[0-9a-f-]{36}$/i.test(q.campanha) ? { id: q.campanha, name: (q.nome ?? "").slice(0, 60) || "desta mesa" } : undefined;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Dados</h1>
        <p className={styles.lead}>Monte os seus dados: cada parte se escolhe separada, e a prévia rola de novo a cada mudança.</p>
      </header>
      <DiceStudio campaign={campaign} />
    </main>
  );
}
