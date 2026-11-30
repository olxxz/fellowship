import type { Pack } from "@fellowship/db";
import { Icon, type IconName } from "@fellowship/ui";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/compendium/Compendium.module.sass";
import { NewPackButton } from "@/components/compendium/PackActions";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { requireAccount } from "@/lib/app/queries";
import { PACK_COLUMNS } from "@/lib/compendium";
import { packHref } from "@/lib/routes";

export const metadata: Metadata = { title: "Pacotes" };

/** Pacotes: os seus (editáveis) e os oficiais e públicos (para importar num Cenário ou duplicar e editar). */
export default async function PacksPage() {
  const { supabase, profile } = await requireAccount("/pacotes");
  const [{ data }, counts] = await Promise.all([
    supabase.from("packs").select(PACK_COLUMNS).order("name"),
    supabase.from("compendium_entries").select("pack_id").not("pack_id", "is", null),
  ]);
  const packs = (data ?? []) as Pack[];
  const count = new Map<string, number>();
  for (const r of (counts.data ?? []) as { pack_id: string }[]) count.set(r.pack_id, (count.get(r.pack_id) ?? 0) + 1);
  const mine = packs.filter((p) => p.owner_id === profile.id);
  const others = packs.filter((p) => p.owner_id !== profile.id);
  const card = (p: Pack) => (
    <li key={p.id}>
      <Link href={packHref(p.id)} className={styles.packCard} style={{ ["--pack" as string]: p.color }}>
        <span className={styles.packIcon} style={{ background: p.color }}>
          <Icon name={(p.icon as IconName) ?? "box"} size={20} />
        </span>
        <strong>{p.name}</strong>
        {p.description && <span className={styles.help}>{p.description}</span>}
        <span className={styles.help}>
          {count.get(p.id) ?? 0} entradas · {p.owner_id === null ? "Oficial" : p.owner_id === profile.id ? (p.is_public ? "Seu, público" : "Seu, privado") : "Da comunidade"}
        </span>
      </Link>
    </li>
  );
  return (
    <>
      <ContentHeader icon="box" title="Pacotes" />
      <main className={styles.page}>
        <div className={styles.inner}>
          <header className={styles.head}>
            <div>
              <h2 className={styles.title}>Pacotes</h2>
              <p className={styles.help}>Conjuntos prontos de armas, itens, criaturas, personagens… Importe para o compêndio de um Cenário, ou duplique um oficial para editar.</p>
            </div>
            <NewPackButton />
          </header>
          <h3 className={styles.help}>SEUS PACOTES</h3>
          {mine.length ? <ul className={styles.packGrid}>{mine.map(card)}</ul> : <p className={styles.help}>Nenhum ainda. Crie um ou duplique um oficial.</p>}
          <h3 className={styles.help}>OFICIAIS E DA COMUNIDADE</h3>
          <ul className={styles.packGrid}>{others.map(card)}</ul>
        </div>
      </main>
    </>
  );
}
