import type { Metadata } from "next";
import { DiceGallery } from "@/components/dice/DiceGallery";
import styles from "../design-system/page.module.sass";

export const metadata: Metadata = { title: "Estilos de dados" };

/** Todos os estilos de dados 3D: os que já dá para escolher, protótipos para testar e ideias. */
export default function DadosPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Estilos de dados</h1>
        <p className={styles.lead}>Os dados 3D da Mesa. Escolha o seu, teste os protótipos e veja as ideias para os próximos.</p>
      </header>
      <DiceGallery />
    </main>
  );
}
