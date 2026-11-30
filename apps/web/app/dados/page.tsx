import type { Metadata } from "next";
import { Suspense } from "react";
import { DiceStudioRoute } from "@/components/dice/DiceStudioRoute";
import styles from "../design-system/page.module.sass";

export const metadata: Metadata = { title: "Dados" };

/** Área de dados: escolher fonte, cor, material, textura, símbolo, críticos e som dos dados 3D. */
export default function DadosPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Dados</h1>
        <p className={styles.lead}>Monte os seus dados: cada parte se escolhe separada, e a prévia rola de novo a cada mudança.</p>
      </header>
      <Suspense>
        <DiceStudioRoute />
      </Suspense>
    </main>
  );
}
