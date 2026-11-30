import type { Adventure, AdventureChoice } from "@fellowship/core";
import { Fragment, type ReactNode } from "react";
import { choiceCondition, describeCondition, describeEffect, type GotoView, gotoView, placeOf, sceneOrder, statName } from "@/lib/adventures/campaign";
import styles from "./Roteiro.module.sass";

const FIM = { vitoria: "Final: vitória", parcial: "Final: parcial", derrota: "Final: derrota" } as const;

/**
 * Roteiro do mestre: a mesma aventura do modo solo, organizada para conduzir uma mesa. A verdade e as dicas no
 * topo; depois as cenas em ordem, com o texto para ler em voz alta, notas, testes e para onde cada escolha leva.
 */
export function Roteiro({ adventure: a }: { adventure: Adventure }) {
  const order = sceneOrder(a);
  const num = new Map(order.map((id, i) => [id, i + 1]));
  const link = (id: string) => (
    <a href={`#cena-${id}`} className={styles.jump}>
      {num.get(id)}. {a.cenas[id]?.titulo ?? id}
    </a>
  );
  const goto = (g: GotoView): ReactNode =>
    "cena" in g ? (
      link(g.cena)
    ) : (
      <span className={styles.fork}>
        se {g.se}: {goto(g.entao)}; senão: {goto(g.senao)}
      </span>
    );

  function choice(c: AdventureChoice, i: number) {
    const cond = choiceCondition(c);
    const efeitos = (c.efeitos ?? []).map((e) => describeEffect(a, e)).filter(Boolean);
    return (
      <li key={i}>
        <span className={styles.choiceText}>{c.texto}</span>
        {cond && <span className={styles.cond}>Só se {describeCondition(a, cond)}</span>}
        {efeitos.length > 0 && <span className={styles.effects}>Ao escolher: {efeitos.join(", ")}</span>}
        {c.teste ? (
          <span className={styles.test}>
            Teste de {statName(a, c.teste.stat)}, CD {c.teste.cd}. Passou: {goto(gotoView(a, c.teste.sucesso))}. Falhou: {goto(gotoView(a, c.teste.falha))}
            {c.teste.efeitosFalha?.length
              ? ` (na falha: ${c.teste.efeitosFalha
                  .map((e) => describeEffect(a, e))
                  .filter(Boolean)
                  .join(", ")})`
              : ""}
            .
          </span>
        ) : (
          c.ir && <span className={styles.test}>Vai para {goto(gotoView(a, c.ir))}.</span>
        )}
      </li>
    );
  }

  return (
    <div className={styles.roteiro}>
      <header className={styles.head}>
        {a.saga && (
          <p className={styles.kicker}>
            Saga {a.saga.nome}
            {a.saga.rotulo ? ` · ${a.saga.rotulo}` : ""}
          </p>
        )}
        <h2 className={styles.title}>{a.titulo}</h2>
        <p className={styles.lead}>{a.resumo}</p>
      </header>

      {a.guia && (
        <section className={styles.secret}>
          <h3>A verdade (só para você)</h3>
          <p>{a.guia.verdade}</p>
          {a.guia.dicas && a.guia.dicas.length > 0 && (
            <>
              <h3>Como conduzir</h3>
              <ul>
                {a.guia.dicas.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className={styles.block}>
        <h3>Os jogadores</h3>
        {a.personagem && <p>{a.personagem.descricao}</p>}
        <p className={styles.help}>
          Atributos da aventura (bônus no d20): {a.stats.map((s) => `${s.nome} ${s.valor >= 0 ? "+" : ""}${s.valor}`).join(", ")}. Vida {a.vida}. Use os da ficha de cada um, se preferir.
        </p>
      </section>

      {a.locais && (
        <section className={styles.block}>
          <h3>Lugares</h3>
          <ul className={styles.places}>
            {Object.entries(a.locais).map(([k, l]) => (
              <li key={k}>
                <strong>{l.nome}</strong> <span className={styles.help}>{l.descricao}</span>
                {l.cenas && l.cenas.length > 0 && (
                  <span className={styles.placeScenes}>
                    {l.cenas.map((c, i) => (
                      <Fragment key={c}>
                        {i > 0 && " · "}
                        {link(c)}
                      </Fragment>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {order.map((id) => {
        const s = a.cenas[id]!;
        const place = placeOf(a, id);
        const entrada = (s.efeitos ?? []).map((e) => describeEffect(a, e)).filter(Boolean);
        return (
          <section key={id} id={`cena-${id}`} className={styles.scene}>
            <h3 className={styles.sceneTitle}>
              <span className={styles.sceneNum}>{num.get(id)}</span> {s.titulo}
              {place && <span className={styles.tag}>{place.nome}</span>}
              {s.fim && (
                <span className={styles.tag} data-fim={s.fim}>
                  {FIM[s.fim]}
                </span>
              )}
              {id === a.inicio && <span className={styles.tag}>Começo</span>}
            </h3>
            {s.mestre && <p className={styles.note}>{s.mestre}</p>}
            {s.arte && (
              <details className={styles.art}>
                <summary>Ilustração</summary>
                <pre>{s.arte}</pre>
              </details>
            )}
            <div className={styles.read}>
              <span className={styles.readLabel}>Leia em voz alta</span>
              {s.texto.split(/\n\n+/).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {entrada.length > 0 && <p className={styles.effects}>Ao chegar: {entrada.join(", ")}.</p>}
            {s.escolhas && s.escolhas.length > 0 && (
              <>
                <p className={styles.optionsLabel}>O que o grupo pode fazer</p>
                <ul className={styles.choices}>{s.escolhas.map(choice)}</ul>
                <p className={styles.help}>Os jogadores podem inventar outra saída: use o teste mais parecido.</p>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
