import type { Adventure } from "@fellowship/core";
import { Icon } from "@fellowship/ui";
import Link from "next/link";
import { asset } from "@/lib/adventures/asset";
import styles from "./Adventure.module.sass";

/** Vitrine de aventuras: por enquanto só as de teste, para jogar sozinho, só com texto. */
export function AdventureShowcase({
  adventures,
  backHref,
  hrefBase = "/aventuras",
  embedded,
  bare,
}: {
  adventures: Adventure[];
  backHref?: string;
  hrefBase?: string;
  embedded?: boolean;
  bare?: boolean;
}) {
  // Sagas juntas e em ordem; as aventuras soltas ficam num grupo sem nome no fim.
  const sagas = new Map<string, { id: string; nome: string; items: Adventure[] }>();
  const soltas: Adventure[] = [];
  for (const a of adventures) {
    if (!a.saga) soltas.push(a);
    else {
      const g = sagas.get(a.saga.id) ?? { id: a.saga.id, nome: a.saga.nome, items: [] };
      g.items.push(a);
      sagas.set(a.saga.id, g);
    }
  }
  for (const g of sagas.values()) g.items.sort((x, y) => (x.saga?.ordem ?? 0) - (y.saga?.ordem ?? 0));
  const groups = [...sagas.values(), ...(soltas.length ? [{ id: "soltas", nome: "", items: soltas }] : [])];

  const list = <>{groupsView()}</>;
  function groupsView() {
    return (
      <>
        {groups.map((g) => (
          <section key={g.id} className={styles.sagaGroup}>
            {g.nome && (
              <div>
                <h2 className={styles.sagaName}>Saga: {g.nome}</h2>
                <p className={styles.lead}>Histórias ligadas. Dá para jogar em qualquer ordem, mas elas se respondem.</p>
              </div>
            )}
            <ul className={styles.grid}>
              {g.items.map((a) => (
                <li key={a.id}>
                  <Link href={`${hrefBase}/${a.id}`} className={styles.card} style={{ ["--card-color" as string]: a.cor }}>
                    {a.banner && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className={styles.cardBanner} src={asset(a.banner)} alt="" />
                    )}
                    <span className={styles.cardTitle}>{a.titulo}</span>
                    <span className={styles.cardText}>{a.resumo}</span>
                    <span className={styles.tags}>
                      {a.saga?.rotulo && <span className={styles.tag}>{a.saga.rotulo}</span>}
                      <span className={styles.tag}>Solo ou em grupo</span>
                      <span className={styles.tag}>{a.genero}</span>
                      <span className={styles.tag}>~{a.duracao} min</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  }
  // Sem moldura: só os grupos e cartões (para pôr dentro de outra página, como o Explorar).
  if (bare) return <div className={styles.bare}>{list}</div>;

  return (
    <div className={embedded ? styles.embedded : styles.page}>
      {backHref && (
        <div className={styles.top}>
          <Link href={backHref} className={styles.back}>
            <Icon name="back" size={16} /> Voltar
          </Link>
        </div>
      )}
      <main className={styles.wrap}>
        <div>
          <h1 className={styles.heading}>Aventuras</h1>
          <p className={styles.lead}>Histórias curtas: jogue sozinho, escolhendo o caminho, ou leve para a sua mesa e mestre para os amigos.</p>
        </div>
        {list}
        <p className={styles.soon}>Em breve: aventuras da comunidade, para jogar com o grupo ou sozinho, e um editor para escrever as suas.</p>
      </main>
    </div>
  );
}
