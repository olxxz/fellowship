import { Icon, playerColorStyle, type IconName } from "@fellowship/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { getMySpaces, requireAccount } from "@/lib/app/queries";
import { compendiumHref, packsHref, templatesHref } from "@/lib/routes";
import styles from "./page.module.sass";

export const metadata: Metadata = { title: "Forja" };

interface SavedMap {
  id: string;
  name: string;
  image_url: string | null;
  space_id: string;
  updated_at: string;
  data: { cols?: number; rows?: number };
}

/** O que se cria na Forja: o caminho, o ícone e para que serve. */
const MAKERS: Array<{ href: string; icon: IconName; title: string; text: string }> = [
  { href: "/forja/mapa", icon: "map", title: "Mapa novo", text: "Pinte o terreno, levante casas, trace caminhos, ponha peças e luzes. Vira cena na Mesa." },
  { href: "/forja/pecas", icon: "box", title: "Peças", text: "O catálogo do editor: estados (a fogueira acesa e apagada) e volumes (o que bloqueia a luz)." },
  { href: templatesHref, icon: "sheet", title: "Modelos de ficha", text: "Fichas sob medida para o seu sistema: campos, fórmulas, blocos." },
  { href: packsHref, icon: "layers", title: "Pacotes", text: "Coleções de criaturas, itens e magias para levar de um Cenário para outro." },
];

/** No compêndio de cada Cenário: personagens, criaturas, itens e os mapas salvos. */
const COMPENDIUM: Array<{ icon: IconName; label: string }> = [
  { icon: "person", label: "Personagens e NPCs" },
  { icon: "claw", label: "Criaturas" },
  { icon: "box", label: "Itens" },
  { icon: "map", label: "Mapas" },
];

/**
 * Forja: onde se cria. Os mapas (os salvos nos compêndios, os mais recentes primeiro), o catálogo de peças, os
 * modelos de ficha, os pacotes e, por Cenário, o compêndio (personagens, criaturas, itens).
 */
export default async function ForjaPage() {
  const { supabase } = await requireAccount("/forja");
  const spaces = await getMySpaces(supabase);
  const { data } = spaces.length
    ? await supabase
        .from("compendium_entries")
        .select("id, name, image_url, space_id, updated_at, data")
        .eq("kind", "mapa")
        .in(
          "space_id",
          spaces.map((s) => s.id),
        )
        .order("updated_at", { ascending: false })
        .limit(12)
    : { data: [] };
  const maps = (data ?? []) as SavedMap[];
  const spaceBy = new Map(spaces.map((s) => [s.id, s]));

  return (
    <>
      <ContentHeader icon="anvil" title="Forja" />
      <main className={styles.page}>
        <div>
          <h2 className={styles.title}>Forja</h2>
          <p className={styles.lead}>Onde se cria: mapas, peças, personagens, criaturas e fichas.</p>
        </div>

        <section className={styles.section}>
          <h3 className={styles.overline}>Criar</h3>
          <div className={styles.grid}>
            {MAKERS.map((m) => (
              <Link key={m.href} href={m.href} className={styles.card}>
                <Icon name={m.icon} size={24} className={styles.cardIcon} />
                <span className={styles.cardTitle}>{m.title}</span>
                <span className={styles.cardText}>{m.text}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h3 className={styles.overline}>Seus mapas</h3>
            <Link href="/forja/mapa" className={styles.more}>
              Novo mapa <Icon name="plus" size={16} />
            </Link>
          </div>
          {maps.length ? (
            <div className={styles.maps}>
              {maps.map((m) => (
                <Link key={m.id} href={`/forja/mapa?mapa=${m.id}`} className={styles.map}>
                  <span className={styles.mapImage} style={m.image_url ? { backgroundImage: `url("${m.image_url}")` } : undefined} aria-hidden="true" />
                  <span className={styles.cardTitle}>{m.name}</span>
                  <span className={styles.cardText}>
                    {spaceBy.get(m.space_id)?.name}
                    {m.data.cols ? ` · ${m.data.cols} × ${m.data.rows} quadrados` : ""}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className={styles.cardText}>Nenhum mapa salvo ainda. No editor, a Biblioteca de mapas guarda o mapa no compêndio de um Cenário.</p>
          )}
        </section>

        <section className={styles.section}>
          <h3 className={styles.overline}>Compêndio dos seus Cenários</h3>
          <p className={styles.cardText}>{COMPENDIUM.map((c) => c.label).join(", ")}: cada Cenário tem o seu.</p>
          <div className={styles.grid}>
            {spaces.map((s) => (
              <Link key={s.id} href={compendiumHref(s.id)} className={styles.card} style={playerColorStyle(s.color)}>
                <span className={styles.spaceIcon} style={s.icon_url ? { backgroundImage: `url("${s.icon_url}")` } : undefined} aria-hidden="true">
                  {!s.icon_url && (s.icon_symbol ? <Icon name={s.icon_symbol as IconName} size={20} /> : s.short)}
                </span>
                <span className={styles.cardTitle}>{s.name}</span>
                <span className={styles.chips}>
                  {COMPENDIUM.map((c) => (
                    <Icon key={c.label} name={c.icon} size={16} aria-label={c.label} />
                  ))}
                </span>
              </Link>
            ))}
          </div>
          {spaces.length === 0 && <p className={styles.cardText}>Entre ou crie um Cenário para ter um compêndio.</p>}
        </section>

        <section className={styles.section}>
          <h3 className={styles.overline}>Laboratório</h3>
          <p className={styles.cardText}>
            O que ainda está em teste (as aventuras, a Mesa nova, o mapa-múndi) fica no <Link href="/lab">Laboratório</Link>.
          </p>
        </section>

        <section className={styles.section}>
          <h3 className={styles.overline}>Seus arquivos</h3>
          <p className={styles.cardText}>
            Suba as suas imagens (tokens, objetos, criaturas) e transforme em peças do Cenário, com estados, volumes e luz: em{" "}
            <Link href="/forja/pecas">Peças → Nova peça</Link>. Elas aparecem no editor de mapas de todo o grupo.
          </p>
        </section>
      </main>
    </>
  );
}
