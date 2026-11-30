"use client";

import type { Adventure } from "@fellowship/core";
import { ChannelCategory, ChannelRow, Icon, playerColorStyle } from "@fellowship/ui";
import { usePathname } from "next/navigation";
import { PendingLink } from "@/components/nav/PendingLink";
import { useShell } from "@/components/shell/ShellContext";
import { asset } from "@/lib/adventures/asset";
import styles from "@/components/shell/Sidebar.module.sass";

/** Sagas juntas e em ordem; as aventuras soltas ficam em "Para jogar". */
function groups(adventures: Adventure[]) {
  const out: Array<{ id: string; nome: string; items: Adventure[] }> = [];
  for (const a of adventures) {
    const id = a.saga?.id ?? "soltas";
    let g = out.find((x) => x.id === id);
    if (!g) out.push((g = { id, nome: a.saga ? `Saga ${a.saga.nome}` : "Para jogar", items: [] }));
    g.items.push(a);
  }
  for (const g of out) g.items.sort((x, y) => (x.saga?.ordem ?? 0) - (y.saga?.ordem ?? 0));
  return out;
}

/** Barra lateral das aventuras: a lista (vitrine) ou, dentro de uma, os canais dela (história e árvore). */
export function AdventureSidebar({ adventures, current }: { adventures: Adventure[]; current?: Adventure }) {
  const path = usePathname();
  const { closeDrawer } = useShell();
  if (!current) {
    return (
      <div className={styles.sidebar}>
        <header className={styles.banner} style={playerColorStyle("#6b5bd6")}>
          <h2 className={styles.bannerName}>Aventuras</h2>
          <p className={styles.bannerSub}>Histórias prontas para jogar sozinho</p>
        </header>
        <div className={styles.scroll}>
          {groups(adventures).map((g) => (
            <ChannelCategory key={g.id} name={g.nome}>
              {g.items.map((a) => (
                <ChannelRow key={a.id} icon="book" name={a.titulo} href={`/a/${a.id}`} linkAs={PendingLink} onClick={closeDrawer} meta={a.saga?.rotulo ?? `${a.duracao} min`} />
              ))}
            </ChannelCategory>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className={styles.sidebar}>
      <header
        className={styles.banner}
        style={playerColorStyle(current.cor, current.banner ? { ["--banner-image" as string]: `url("${asset(current.banner)}")` } : undefined)}
        data-image={current.banner ? "" : undefined}
      >
        <PendingLink className={styles.back} href="/a" onClick={closeDrawer}>
          <Icon name="back" size={16} />
          Aventuras
        </PendingLink>
        <h2 className={styles.bannerName}>{current.saga ? `Saga ${current.saga.nome}` : current.titulo}</h2>
        <p className={styles.bannerSub}>{current.saga ? `${current.titulo} · ~${current.duracao} min` : `${current.genero} · solo · ~${current.duracao} min`}</p>
      </header>
      <div className={styles.scroll}>
        {(current.saga ? adventures.filter((a) => a.saga?.id === current.saga!.id).sort((x, y) => x.saga!.ordem - y.saga!.ordem) : [current]).map((a) => {
          const href = `/a/${a.id}`;
          return (
            <ChannelCategory key={a.id} name={a.saga ? `${a.saga.rotulo ?? `Capítulo ${a.saga.ordem}`}: ${a.titulo}` : "Aventura"}>
              <ChannelRow icon="book" name="História" href={href} linkAs={PendingLink} active={path === href} onClick={closeDrawer} />
              <ChannelRow icon="map" name="Árvore de escolhas" href={`${href}/arvore`} linkAs={PendingLink} active={path === `${href}/arvore`} onClick={closeDrawer} />
            </ChannelCategory>
          );
        })}
      </div>
    </div>
  );
}
