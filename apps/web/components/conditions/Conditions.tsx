"use client";

import { Icon, Popover, cx } from "@fellowship/ui";
import { CONDITIONS, MAX_CONDITIONS, conditionInfo, toggleCondition } from "@/lib/map/conditions";
import styles from "./Conditions.module.sass";

/** Lista de condições para ligar e desligar (cada uma com ícone e nome). */
export function ConditionPicker({ value, onChange }: { value: readonly string[]; onChange: (next: string[]) => void }) {
  const full = value.length >= MAX_CONDITIONS;
  // As que não estão no catálogo (vindas de outra versão) aparecem também, para dar para tirar.
  const extra = value.filter((id) => !CONDITIONS.some((c) => c.id === id)).map(conditionInfo);
  return (
    <div className={styles.picker} role="group" aria-label="Condições">
      {[...CONDITIONS, ...extra].map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" className={styles.option} aria-pressed={on} disabled={!on && full} style={{ ["--cond" as string]: c.cor }} onClick={() => onChange(toggleCondition(value, c.id))}>
            <span className={styles.optionIcon}>
              <Icon name={c.icon} size={16} />
            </span>
            {c.nome}
          </button>
        );
      })}
      {full && <p className={styles.full}>No máximo {MAX_CONDITIONS} condições.</p>}
    </div>
  );
}

/** Condições no cabeçalho da ficha: chips com ícone e nome; quem edita tira com um toque e põe pelo botão. */
export function ConditionChips({ value, editable, onChange }: { value: readonly string[]; editable: boolean; onChange: (next: string[]) => void }) {
  if (!editable && value.length === 0) return null;
  return (
    <div className={styles.chips}>
      {value.map((id) => {
        const c = conditionInfo(id);
        return editable ? (
          <button key={id} type="button" className={styles.chip} style={{ ["--cond" as string]: c.cor }} title={`Tirar ${c.nome}`} aria-label={`${c.nome} (tirar)`} onClick={() => onChange(value.filter((x) => x !== id))}>
            <Icon name={c.icon} size={14} />
            {c.nome}
            <Icon name="close" size={12} className={styles.chipX} />
          </button>
        ) : (
          <span key={id} className={styles.chip} style={{ ["--cond" as string]: c.cor }}>
            <Icon name={c.icon} size={14} />
            {c.nome}
          </span>
        );
      })}
      {editable && (
        <Popover.Root>
          <Popover.Trigger
            render={
              <button type="button" className={cx(styles.chip, styles.chipAdd)}>
                <Icon name="plus" size={14} />
                {value.length ? "Condição" : "Pôr condição"}
              </button>
            }
          />
          <Popover.Popup side="bottom" align="start" title="Condições">
            <ConditionPicker value={value} onChange={onChange} />
          </Popover.Popup>
        </Popover.Root>
      )}
    </div>
  );
}

/**
 * Ícones das condições num token do mapa (dentro do tabuleiro: o tamanho acompanha o zoom). Até 4 aparecem; o resto
 * vira "+N". `px`: lado do token em pixels do mapa.
 */
export function ConditionBadges({ value, px }: { value: readonly string[]; px: number }) {
  if (!value.length) return null;
  const size = Math.max(14, Math.round(px * 0.3));
  const shown = value.length > 4 ? value.slice(0, 3) : value;
  const rest = value.length - shown.length;
  const names = value.map((id) => conditionInfo(id).nome).join(", ");
  return (
    <span className={styles.badges} style={{ ["--badge" as string]: `${size}px` }} role="img" aria-label={`Condições: ${names}`} title={names}>
      {shown.map((id) => {
        const c = conditionInfo(id);
        return (
          <span key={id} className={styles.badge} style={{ ["--cond" as string]: c.cor }}>
            <Icon name={c.icon} size={Math.round(size * 0.62)} />
          </span>
        );
      })}
      {rest > 0 && <span className={cx(styles.badge, styles.badgeMore)}>+{rest}</span>}
    </span>
  );
}
