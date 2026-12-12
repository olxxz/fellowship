import type { Metadata } from "next";
import { PieceCatalog } from "@/components/forja/PieceCatalog";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { requireAccount } from "@/lib/app/queries";
import styles from "../page.module.sass";

export const metadata: Metadata = { title: "Peças · Forja" };

/** O catálogo de peças do editor de mapas: estados, volumes e luz de cada uma. */
export default async function ForjaPecasPage() {
  await requireAccount("/forja/pecas");
  return (
    <>
      <ContentHeader icon="anvil" title="Peças" />
      <main className={styles.page}>
        <div>
          <h2 className={styles.title}>Peças</h2>
          <p className={styles.lead}>Tudo o que o editor de mapas põe no mapa. Escolha uma peça para ver os estados e ajustar os volumes e a luz.</p>
        </div>
        <PieceCatalog />
      </main>
    </>
  );
}
