"use client";

import { Icon, IconButton } from "@fellowship/ui";
import type { ReactNode } from "react";
import { fillFormula, type HbAbility, type HbResource, type HomebrewSheet } from "@/lib/sheets/homebrew";
import { defaultHbConfig, type HbConfig } from "@/lib/sheets/template";
import { evalFormula, isFormula, normKey } from "@/lib/sheets/formula";
import { FormulaResource, NumberField, RollButton, Section, StringList, TextArea, TextField } from "./fields";
import { describeSources, itemBonuses } from "@/lib/sheets/inventory";
import styles from "./Sheet.module.sass";

type Roll = (formula: string, label: string) => void;

// Nomes que os efeitos usam para cada recurso (um item "+10 Vida" soma no HP).
const RESOURCE_ALIASES: Record<"hp" | "sp" | "xp", string[]> = { hp: ["HP", "Vida", "Pontos de vida"], sp: ["SP", "Mana", "Pontos de mana"], xp: ["XP", "Experiência"] };

/**
 * Ficha do homebrew do grupo. `roll` manda a rolagem para a mesa da campanha. As fórmulas do mestre (no modelo da
 * campanha) mandam nos testes e nos máximos de HP, SP e XP; sem elas, cada ficha escreve a sua (número ou fórmula).
 * `body` e `weapons`: o corpo (encaixes) e as armas do inventário, montados fora (dividem o equipar com o inventário).
 */
export function HomebrewSheetView({
  sheet,
  set,
  readOnly,
  roll,
  config = defaultHbConfig(),
  body,
  weapons,
  automation = true,
}: {
  sheet: HomebrewSheet;
  set: (s: HomebrewSheet) => void;
  readOnly: boolean;
  roll?: Roll;
  config?: HbConfig;
  body?: ReactNode;
  weapons?: ReactNode;
  /** Desligada (anotação livre): itens não somam e as fórmulas do mestre não valem; tudo é escrito à mão. */
  automation?: boolean;
}) {
  // Bônus dos itens do inventário (equipados ou "sempre"), por atributo. Sem automação, nenhum.
  const bonuses = itemBonuses(automation ? sheet.inventario : []);
  if (!automation) config = { ...config, formulas: { teste: "", hp: "", sp: "", xp: "" } };
  const on = config.sections;
  const patch = (p: Partial<HomebrewSheet>) => set({ ...sheet, ...p });
  const ro = readOnly;
  const testFormula = config.formulas.teste || sheet.formulaTeste;

  // Variáveis das fórmulas: o nível e o total de cada atributo pelo nome ({Força}, {resistencia}).
  const vars: Record<string, number> = { nivel: sheet.nivel };
  for (const g of sheet.atributos) for (const a of g.itens) vars[normKey(a.nome)] = a.valor + a.bonus + bonuses.get(a.nome).total;

  const resource = (key: "hp" | "sp" | "xp", label: string, color: string) => {
    const r: HbResource = sheet[key];
    const locked = config.formulas[key] || undefined;
    const formula = locked || !automation ? undefined : r.maxFormula;
    const computed = locked ? evalFormula(locked, vars) : formula ? evalFormula(formula, vars) : null;
    const base = computed ?? r.max;
    const extra = RESOURCE_ALIASES[key].map((n) => bonuses.get(n)).reduce((acc, b) => ({ total: acc.total + b.total, sources: [...acc.sources, ...b.sources] }), { total: 0, sources: [] as ReturnType<typeof bonuses.get>["sources"] });
    return (
      <FormulaResource
        label={label}
        atual={r.atual}
        base={base}
        formula={formula}
        locked={locked}
        bonus={extra.total}
        bonusInfo={extra.sources.map((x) => x.nome).join(", ")}
        color={color}
        readOnly={ro}
        onChange={(atual, maxText) => {
          if (!isFormula(maxText)) return patch({ [key]: { atual, max: Number(maxText), maxFormula: undefined } });
          const v = evalFormula(maxText, vars);
          patch({ [key]: { atual, max: v ?? r.max, maxFormula: maxText } });
        }}
      />
    );
  };

  return (
    <div className={styles.sheet}>
      <Section title="Personagem">
        <div className={styles.row}>
          <TextField label="Classe" value={sheet.classe} onChange={(classe) => patch({ classe })} readOnly={ro} />
          <TextField label="Tendência" value={sheet.tendencia} onChange={(tendencia) => patch({ tendencia })} readOnly={ro} />
          <NumberField label="Nível" value={sheet.nivel} onChange={(nivel) => patch({ nivel })} readOnly={ro} small />
        </div>
        <div className={styles.resources}>
          {resource("hp", "HP", "var(--vital-hp)")}
          {resource("sp", "SP", "var(--vital-mp, #5b8def)")}
          {resource("xp", "XP", "var(--mesa-gold)")}
        </div>
      </Section>

      <Section title="Atributos">
        {config.formulas.teste ? (
          <p className={styles.lockedFormula} title="Definida pelo mestre no modelo de ficha da campanha">
            <Icon name="lock" size={14} /> Testes: <code>{config.formulas.teste}</code>
          </p>
        ) : (
          <>
            <TextField label="Fórmula dos testes" value={sheet.formulaTeste} onChange={(formulaTeste) => patch({ formulaTeste })} readOnly={ro} placeholder="1d20 + {total}" />
            <p className={styles.hint}>{"{total}"} = atual + bônus + itens · {"{nivel}"} = inicial. Toque no dado para rolar na mesa.</p>
          </>
        )}
        <div className={styles.attrGroups}>
          {sheet.atributos.map((g, gi) => (
            <div key={gi} className={styles.attrGroup}>
              <h4 className={styles.groupTitle}>{g.titulo}</h4>
              <div className={styles.attrHead} aria-hidden="true">
                <span>Atributo</span>
                <span title="Valor da distribuição no nível 1">Inicial</span>
                <span title="Valor de agora (com os pontos ganhos ao subir de nível)">Atual</span>
                <span title="Bônus escrito à mão; os dos itens equipados somam sozinhos">Bônus</span>
                <span>Total</span>
                <span />
              </div>
              {g.itens.map((a, ai) => {
                const fromItems = bonuses.get(a.nome);
                const total = a.valor + a.bonus + fromItems.total;
                const upd = (p: Partial<typeof a>) =>
                  patch({ atributos: sheet.atributos.map((gg, x) => (x === gi ? { ...gg, itens: gg.itens.map((aa, y) => (y === ai ? { ...aa, ...p } : aa)) } : gg)) });
                return (
                  <div key={ai} className={styles.attrRow}>
                    <input className={styles.input} value={a.nome} readOnly={ro} aria-label="Atributo" onChange={(e) => upd({ nome: e.target.value })} />
                    <input className={`${styles.input} ${styles.number}`} type="number" value={a.nivel} readOnly={ro} aria-label={`Nível de ${a.nome}`} onChange={(e) => upd({ nivel: Number(e.target.value) })} />
                    <input className={`${styles.input} ${styles.number}`} type="number" value={a.valor} readOnly={ro} aria-label={`Valor de ${a.nome}`} onChange={(e) => upd({ valor: Number(e.target.value) })} />
                    <input className={`${styles.input} ${styles.number}`} type="number" value={a.bonus} readOnly={ro} aria-label={`Bônus de ${a.nome}`} onChange={(e) => upd({ bonus: Number(e.target.value) })} />
                    <strong className={styles.total} title={fromItems.sources.length ? `Inclui ${describeSources(fromItems.sources)}` : undefined}>
                      {total}
                      {fromItems.total !== 0 && <span className={styles.itemBonus}> ({fromItems.total > 0 ? "+" : ""}{fromItems.total})</span>}
                    </strong>
                    <RollButton label={a.nome} onRoll={roll && (() => roll(fillFormula(testFormula, { total, nivel: a.nivel }), a.nome))} />
                  </div>
                );
              })}
              {!ro && (
                <button type="button" className={styles.addLink} onClick={() => patch({ atributos: sheet.atributos.map((gg, x) => (x === gi ? { ...gg, itens: [...gg.itens, { nome: "Novo", nivel: 0, valor: 0, bonus: 0 }] } : gg)) })}>
                  + atributo
                </button>
              )}
            </div>
          ))}
        </div>
      </Section>

      {on.habilidades && (
      <Section
        title="Habilidades"
        actions={!ro && <IconButton icon="plus" label="Nova habilidade" variant="ghost" onClick={() => patch({ habilidades: [...sheet.habilidades, { nome: "Nova habilidade", nivel: 0, max: 5, descricao: "", custo: "", formula: "" }] })} />}
      >
        {sheet.habilidades.length === 0 && <p className={styles.empty}>Nenhuma habilidade.</p>}
        {sheet.habilidades.map((h, i) => {
          const upd = (p: Partial<HbAbility>) => patch({ habilidades: sheet.habilidades.map((x, j) => (j === i ? { ...x, ...p } : x)) });
          return (
            <div key={i} className={styles.card}>
              <div className={styles.cardHead}>
                <input className={`${styles.input} ${styles.cardTitle}`} value={h.nome} readOnly={ro} aria-label="Nome da habilidade" onChange={(e) => upd({ nome: e.target.value })} />
                <span className={styles.levelPips} aria-label={`Nível ${h.nivel} de ${h.max}`}>
                  {Array.from({ length: Math.min(h.max, 20) }, (_, k) => (
                    <button key={k} type="button" disabled={ro} className={k < h.nivel ? styles.pipOn : styles.pip} onClick={() => upd({ nivel: k + 1 === h.nivel ? k : k + 1 })} aria-label={`Nível ${k + 1}`} />
                  ))}
                </span>
                {!ro && <IconButton icon="close" label="Tirar habilidade" variant="ghost" onClick={() => patch({ habilidades: sheet.habilidades.filter((_, j) => j !== i) })} />}
              </div>
              <div className={styles.row}>
                <NumberField label="Nível" value={h.nivel} onChange={(nivel) => upd({ nivel })} readOnly={ro} small />
                <NumberField label="Máx." value={h.max} onChange={(max) => upd({ max })} readOnly={ro} small />
                <TextField label="Custo" value={h.custo} onChange={(custo) => upd({ custo })} readOnly={ro} placeholder="Mana 10 x nível" />
                <div className={styles.formulaField}>
                  <TextField label="Fórmula" value={h.formula} onChange={(formula) => upd({ formula })} readOnly={ro} placeholder="1d6 x {hab}" />
                  {h.formula && <RollButton label={h.nome} onRoll={roll && (() => roll(fillFormula(h.formula, { nivel: sheet.nivel, hab: h.nivel }), h.nome))} />}
                </div>
              </div>
              <TextArea value={h.descricao} onChange={(descricao) => upd({ descricao })} readOnly={ro} rows={2} />
            </div>
          );
        })}
      </Section>
      )}

      <div className={styles.columns}>
        {on.pericias && (
        <Section title="Perícias">
          <StringList items={sheet.pericias} onChange={(pericias) => patch({ pericias })} readOnly={ro} placeholder="Perícia" />
        </Section>
        )}
        {on.vantagens && (
        <Section title="Vantagens">
          <StringList items={sheet.vantagens} onChange={(vantagens) => patch({ vantagens })} readOnly={ro} placeholder="Vantagem" />
        </Section>
        )}
        {on.vantagens && (
        <Section title="Desvantagens">
          <StringList items={sheet.desvantagens} onChange={(desvantagens) => patch({ desvantagens })} readOnly={ro} placeholder="Desvantagem" />
        </Section>
        )}
      </div>

      {on.corpo && body}

      {on.kd && (
        <div className={styles.columns}>
          <Section title="Kills">
            <StringList items={sheet.kills} onChange={(kills) => patch({ kills })} readOnly={ro} placeholder="Quem caiu" />
          </Section>
          <Section title="Deaths">
            <StringList items={sheet.deaths} onChange={(deaths) => patch({ deaths })} readOnly={ro} placeholder="Quem derrubou" />
          </Section>
        </div>
      )}

      {on.artefatos && (
      <Section
        title="Armas e artefatos"
        actions={!ro && <IconButton icon="plus" label="Novo artefato" variant="ghost" onClick={() => patch({ artefatos: [...sheet.artefatos, { nome: "Novo artefato", descricao: "" }] })} />}
      >
        {weapons}
        {sheet.artefatos.length === 0 && !weapons && <p className={styles.empty}>Nenhuma arma nem artefato. Armas do inventário aparecem aqui sozinhas.</p>}
        {sheet.artefatos.map((a, i) => (
          <div key={i} className={styles.card}>
            <div className={styles.cardHead}>
              <input className={`${styles.input} ${styles.cardTitle}`} value={a.nome} readOnly={ro} aria-label="Nome do artefato" onChange={(e) => patch({ artefatos: sheet.artefatos.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} />
              {!ro && <IconButton icon="close" label="Tirar artefato" variant="ghost" onClick={() => patch({ artefatos: sheet.artefatos.filter((_, j) => j !== i) })} />}
            </div>
            <TextArea value={a.descricao} onChange={(descricao) => patch({ artefatos: sheet.artefatos.map((x, j) => (j === i ? { ...x, descricao } : x)) })} readOnly={ro} rows={3} />
          </div>
        ))}
      </Section>
      )}

    </div>
  );
}
