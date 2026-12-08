"use client";

import { Icon, IconButton, Popover } from "@fellowship/ui";
import { ActorCardOptions, useActorCard, type ActorCardProps } from "@/components/campaign/mesa/ActorCard";
import type { CardMeter } from "@/lib/mesa/actor";
import styles from "./HeroCard.module.sass";

/** A barra que vira o anel em volta do retrato: a vida (pelo nome), ou a primeira com máximo. */
const LIFE = /^(vida|pv|hp|pontos de vida)/i;
function lifeOf(meters: CardMeter[]) {
  return meters.find((m) => m.max && LIFE.test(m.label)) ?? meters.find((m) => m.max) ?? null;
}

/**
 * O cartão do personagem no Palco, embaixo à esquerda: o retrato com a vida no anel, o nome, as barras (− e + ao
 * passar o mouse; no toque, sempre) e as rolagens rápidas da ficha, um toque cada.
 *
 * Só o desenho mora aqui. O que o cartão sabe (ficha ao vivo, barras escolhidas, rolar, mudar a vida) vem de
 * useActorCard, o mesmo do cartão da Mesa beta: um cartão novo (outro estilo, um mod) usa o hook e desenha do seu jeito.
 */
export function HeroCard(props: ActorCardProps) {
  const card = useActorCard(props);
  if (card.kind === "none") return null;
  if (card.kind === "idle")
    return (
      <div className={styles.idle} role="status">
        <Icon name="quote" size={14} />
        Narrando · toque numa ficha no mapa para agir como ela
      </div>
    );

  const { row, name, color, portrait } = card;
  const life = lifeOf(card.all);
  const hp = life?.max ? Math.max(0, Math.min(1, life.valor / life.max)) : 1;
  const down = !!life?.max && life.valor <= 0;

  return (
    <section className={styles.card} aria-label={`Em cena: ${name}`} style={{ ["--who" as string]: color, ["--hp" as string]: hp }} data-down={down || undefined}>
      <button
        type="button"
        className={styles.face}
        onClick={() => row && props.onOpenSheet(row.id)}
        disabled={!row}
        title={row ? `Abrir a ficha de ${name}` : name}
        aria-label={row ? `Abrir a ficha de ${name}` : name}
      >
        {portrait ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.portrait} src={portrait} alt="" />
        ) : (
          <span className={styles.portrait} aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
      </button>

      <div className={styles.body}>
        <header className={styles.head}>
          <strong className={styles.name}>{name}</strong>
          <span className={styles.headActions}>
            <Popover.Root>
              <Popover.Trigger render={<IconButton icon="settings" variant="ghost" className={styles.icon} label="O que mostrar no cartão" />} />
              <Popover.Popup side="top" align="start" title="O que mostrar">
                <ActorCardOptions card={card} props={props} />
              </Popover.Popup>
            </Popover.Root>
            {props.isMaster && <IconButton icon="close" variant="ghost" className={styles.icon} label="Voltar a narrar (sem personagem)" onClick={() => props.onPick(null)} />}
          </span>
        </header>

        {card.meters.length > 0 && (
          <ul className={styles.bars}>
            {card.meters.map((m) => (
              <Bar key={m.key} m={m} onBump={card.canBump(m) ? (d) => card.bump(m, d) : undefined} />
            ))}
          </ul>
        )}

        {card.rolls.length > 0 && (
          <div className={styles.rolls} role="group" aria-label="Rolagens rápidas">
            {card.rolls.map((r) => (
              <button key={r.key} type="button" className={styles.roll} title={`${r.label}: ${r.formula}`} onClick={() => card.roll(r)}>
                <span className={styles.rollLabel}>{r.label}</span>
                <strong className={styles.rollBadge}>{r.badge}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** Uma barra: nome e número por dentro, − e + nas pontas. Sem máximo (nível, XP): só o número. */
function Bar({ m, onBump }: { m: CardMeter; onBump?: (delta: number) => void }) {
  const pct = m.max ? Math.max(0, Math.min(100, (100 * m.valor) / m.max)) : null;
  const text = `${m.label}: ${m.valor}${m.max !== null ? ` de ${m.max}` : ""}`;
  return (
    <li className={styles.bar} style={{ ["--meter" as string]: m.cor }}>
      {onBump && (
        <button type="button" className={styles.bump} onClick={() => onBump(-1)} aria-label={`${m.label}: −1`}>
          −
        </button>
      )}
      <span className={styles.track} role="img" aria-label={text} title={text} data-plain={pct === null || undefined}>
        {pct !== null && <span className={styles.fill} style={{ width: `${pct}%` }} />}
        <span className={styles.barLabel}>{m.label}</span>
        <span className={styles.barValue}>
          {m.valor}
          {m.max !== null && <span className={styles.barMax}>/{m.max}</span>}
        </span>
      </span>
      {onBump && (
        <button type="button" className={styles.bump} onClick={() => onBump(1)} aria-label={`${m.label}: +1`}>
          +
        </button>
      )}
    </li>
  );
}
