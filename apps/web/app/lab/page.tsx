import { Icon, type IconName } from "@fellowship/ui";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "./page.module.sass";

export const metadata: Metadata = { title: "Laboratório", robots: { index: false, follow: false } };

/** O que está em teste: funciona, mas ainda pode mudar bastante (ou sair). */
const LABS: Array<{ href: string; icon: IconName; title: string; text: string }> = [
  { href: "/a", icon: "book", title: "Aventuras", text: "Histórias prontas: jogue sozinho ou leve para a sua mesa e mestre para os amigos." },
  { href: "/lab/mesa", icon: "dice", title: "Mesa 1.0", text: "Os protótipos da Mesa nova: palco, retratos, iniciativa." },
  { href: "/lab/mundo", icon: "compass", title: "Mapa-múndi", text: "O mapa do mundo do Cenário, com regiões e caminhos." },
  { href: "/lab/dados", icon: "dice", title: "Dados 3D", text: "As tecnologias de dados lado a lado." },
];

// Laboratório: o que ainda está em teste. As aventuras moram aqui até virarem parte do app de vez.
export default function LabPage() {
  return (
    <main className={styles.page}>
      <Link href="/inicio" className={styles.back}>
        <Icon name="back" size={16} /> Início
      </Link>
      <h1 className={styles.title}>Laboratório</h1>
      <p className={styles.lead}>O que está em teste: funciona, mas ainda pode mudar bastante. A Forja (mapas e peças) já saiu daqui.</p>
      <div className={styles.grid}>
        {LABS.map((l) => (
          <Link key={l.href} href={l.href} className={styles.card}>
            <Icon name={l.icon} size={24} className={styles.icon} />
            <span className={styles.cardTitle}>{l.title}</span>
            <span className={styles.cardText}>{l.text}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
