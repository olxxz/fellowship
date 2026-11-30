"use client";

import { Icon, IconButton, cx } from "@fellowship/ui";
import type { ReactNode } from "react";
import { computeSheet, fillVars, uid, type BlockConfig, type BlockSheet, type FieldDef, type SheetBlock } from "@/lib/sheets/blocks";
import { evalFormula, isFormula, normKey } from "@/lib/sheets/formula";
import { FormulaResource, RollButton, Section } from "./fields";
import sheetStyles from "./Sheet.module.sass";
import styles from "./Blocks.module.sass";

type Roll = (formula: string, label: string) => void;

/**
 * Ficha em blocos: desenha cada bloco do modelo com os valores do personagem. Com a automação ligada, fórmulas
 * calculam e os itens somam; desligada (anotação livre), tudo é escrito à mão. O mestre pode deixar blocos ou campos
 * só para leitura do jogador. `slot` monta inventário, corpo, armas e notas (que dividem o equipar).
 */
export function BlockSheetView({
  config,
  sheet,
  set,
  readOnly,
  isMaster,
  automation,
  roll,
  slot,
}: {
  config: BlockConfig;
  sheet: BlockSheet;
  set: (s: BlockSheet) => void;
  readOnly: boolean;
  isMaster: boolean;
  automation: boolean;
  roll?: Roll;
  slot: (kind: "inventario" | "corpo" | "armas" | "notas", block: SheetBlock) => ReactNode;
}) {
  const c = computeSheet(config, sheet, automation);
  const lockedFor = (b: { jogadorEdita?: boolean }, f?: { jogadorEdita?: boolean }) => readOnly || (!isMaster && (b.jogadorEdita === false || f?.jogadorEdita === false));
  const patch = (p: Partial<BlockSheet>) => set({ ...sheet, ...p });

  if (!config.blocos.length) return <p className={styles.empty}>Esta ficha ainda não tem blocos. O mestre monta em Ajustes da campanha → Ficha da campanha.</p>;

  return (
    <div className={sheetStyles.sheet}>
      {config.blocos.map((b) => {
        const ro = lockedFor(b);
        const title = b.titulo || "Sem título";
        switch (b.kind) {
          case "campos":
            return (
              <Section key={b.id} title={title}>
                <div className={styles.fields}>
                  {b.campos.map((f) => (
                    <FieldInput
                      key={f.id}
                      f={f}
                      value={sheet.campos[f.key]}
                      computed={c.field[f.key]}
                      automation={automation}
                      readOnly={lockedFor(b, f)}
                      onChange={(v) => patch({ campos: { ...sheet.campos, [f.key]: v } })}
                      onRoll={roll && ((formula) => roll(fillVars(formula, c.vars), f.label))}
                    />
                  ))}
                </div>
              </Section>
            );
          case "recursos":
            return (
              <Section key={b.id} title={title}>
                <div className={sheetStyles.resources}>
                  {b.recursos.map((r) => {
                    const v = sheet.recursos[r.key] ?? { atual: 0 };
                    const m = c.resourceMax[r.key]!;
                    return (
                      <FormulaResource
                        key={r.id}
                        label={r.label}
                        atual={v.atual}
                        base={m.max - m.bonus}
                        formula={m.travado ? undefined : m.formula}
                        locked={m.travado ? r.max : undefined}
                        bonus={m.bonus}
                        bonusInfo={m.fontes}
                        color={r.cor}
                        readOnly={ro}
                        onChange={(atual, maxText) => {
                          const formula = automation && isFormula(maxText) ? maxText : undefined;
                          const max = formula ? (evalFormula(formula, c.vars) ?? v.max ?? 0) : Number(maxText) || 0;
                          patch({ recursos: { ...sheet.recursos, [r.key]: { atual, max, maxFormula: formula } } });
                        }}
                      />
                    );
                  })}
                </div>
              </Section>
            );
          case "atributos": {
            const groups = [...new Set(b.atributos.map((a) => a.grupo ?? ""))];
            return (
              <Section key={b.id} title={title}>
                <p className={sheetStyles.hint}>
                  Teste: <code>{b.teste}</code>
                  {b.mod && (
                    <>
                      {" "}
                      · modificador: <code>{b.mod}</code>
                    </>
                  )}
                </p>
                <div className={styles.attrGroups}>
                  {groups.map((g) => (
                    <div key={g} className={styles.attrGroup}>
                      {g && <h4 className={sheetStyles.groupTitle}>{g}</h4>}
                      {b.atributos
                        .filter((a) => (a.grupo ?? "") === g)
                        .map((a) => {
                          const v = sheet.atributos[a.key] ?? { valor: b.padrao ?? 0, bonus: 0 };
                          const t = c.attr[a.key]!;
                          const upd = (p: Partial<typeof v>) => patch({ atributos: { ...sheet.atributos, [a.key]: { ...v, ...p } } });
                          return (
                            <div key={a.id} className={styles.attrRow} data-bonus={b.bonus ? "" : undefined}>
                              <span className={styles.attrName}>{a.nome}</span>
                              <input className={cx(sheetStyles.input, sheetStyles.number)} type="number" value={v.valor} readOnly={ro} aria-label={`${a.nome}: valor`} onChange={(e) => upd({ valor: Number(e.target.value) })} />
                              {b.bonus && (
                                <input className={cx(sheetStyles.input, sheetStyles.number)} type="number" value={v.bonus} readOnly={ro} aria-label={`${a.nome}: bônus`} title="Bônus à mão" onChange={(e) => upd({ bonus: Number(e.target.value) })} />
                              )}
                              <strong className={styles.attrTotal} title={t.fontes ? `Inclui ${t.fontes}` : "Total"}>
                                {t.mod !== null ? `${t.mod >= 0 ? "+" : ""}${t.mod}` : t.total}
                                {t.itens !== 0 && <span className={styles.fromItems}>{t.itens > 0 ? "+" : ""}{t.itens}</span>}
                              </strong>
                              <RollButton label={a.nome} onRoll={roll && (() => roll(fillVars(b.teste, c.vars, { total: t.total, mod: t.mod ?? t.total }), a.nome))} />
                            </div>
                          );
                        })}
                    </div>
                  ))}
                </div>
              </Section>
            );
          }
          case "lista":
            return (
              <Section key={b.id} title={title}>
                <ul className={styles.list}>
                  {b.itens.map((it) => {
                    const key = `${b.id}:${it.id}`;
                    const v = sheet.listas[key] ?? { marcado: 0, bonus: 0 };
                    const a = it.atributo ? c.attr[it.atributo] : undefined;
                    const attrName = it.atributo ? config.blocos.flatMap((x) => (x.kind === "atributos" ? x.atributos : [])).find((x) => x.key === it.atributo)?.nome : undefined;
                    const upd = (p: Partial<typeof v>) => patch({ listas: { ...sheet.listas, [key]: { ...v, ...p } } });
                    const levels = b.marcador?.niveis ?? 0;
                    const fixed = c.listItem[key] ?? 0;
                    return (
                      <li key={it.id} className={styles.listRow}>
                        {levels > 0 && (
                          <button
                            type="button"
                            className={styles.mark}
                            data-level={v.marcado}
                            disabled={ro}
                            aria-label={`${b.marcador!.rotulo}: ${it.nome} (${v.marcado})`}
                            title={b.marcador!.rotulo}
                            onClick={() => upd({ marcado: (v.marcado + 1) % (levels + 1) })}
                          />
                        )}
                        <span className={styles.listName}>
                          {it.nome}
                          {attrName && <span className={styles.listAttr}>{attrName.slice(0, 3)}</span>}
                        </span>
                        <span className={styles.listValue}>{fixed >= 0 ? `+${fixed}` : fixed}</span>
                        <RollButton label={it.nome} onRoll={roll && (() => roll(fillVars(b.formula, c.vars, { total: a?.total ?? 0, mod: a?.mod ?? a?.total ?? 0, marcado: v.marcado, bonus: v.bonus }), it.nome))} />
                      </li>
                    );
                  })}
                </ul>
              </Section>
            );
          case "colecao": {
            const entries = sheet.colecoes[b.id] ?? [];
            const setEntries = (list: typeof entries) => patch({ colecoes: { ...sheet.colecoes, [b.id]: list } });
            const [head, ...rest] = b.campos;
            return (
              <Section key={b.id} title={title} actions={!ro && <IconButton icon="plus" variant="ghost" label={`Nova ${b.item.toLowerCase() || "entrada"}`} onClick={() => setEntries([...entries, { id: uid(), valores: {} }])} />}>
                {entries.length === 0 && <p className={styles.empty}>Nada ainda{!ro ? ` (o + acrescenta ${b.item.toLowerCase() || "uma entrada"})` : ""}.</p>}
                <ul className={cx(styles.entries, b.campos.length === 1 && styles.entriesCompact)}>
                  {entries.map((e) => {
                    const upd = (k: string, v: string | number | boolean) => setEntries(entries.map((x) => (x.id === e.id ? { ...x, valores: { ...x.valores, [k]: v } } : x)));
                    const local = Object.fromEntries(Object.entries(e.valores).filter(([, v]) => typeof v === "number").map(([k, v]) => [normKey(k), v as number]));
                    return (
                      <li key={e.id} className={styles.entry}>
                        <div className={styles.entryHead}>
                          {head && (
                            <input className={styles.entryTitle} value={String(e.valores[head.key] ?? "")} readOnly={ro} placeholder={b.item || head.label} aria-label={head.label} onChange={(ev) => upd(head.key, ev.target.value)} />
                          )}
                          {!ro && <IconButton icon="close" variant="ghost" label="Tirar" onClick={() => setEntries(entries.filter((x) => x.id !== e.id))} />}
                        </div>
                        {rest.length > 0 && (
                          <div className={styles.fields}>
                            {rest.map((f) => (
                              <FieldInput
                                key={f.id}
                                f={f}
                                value={e.valores[f.key]}
                                computed={null}
                                automation={automation}
                                readOnly={ro || (!isMaster && f.jogadorEdita === false)}
                                onChange={(v) => upd(f.key, v)}
                                onRoll={roll && ((formula) => roll(fillVars(formula, c.vars, local), `${String(e.valores[head?.key ?? ""] ?? b.item)}: ${f.label}`))}
                                entry
                              />
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Section>
            );
          }
          case "texto":
            return (
              <Section key={b.id} title={title}>
                <textarea
                  className={cx(sheetStyles.textarea, styles.text)}
                  value={sheet.textos[b.id] ?? ""}
                  readOnly={ro}
                  placeholder={b.placeholder ?? "Escreva aqui…"}
                  rows={Math.max(3, (sheet.textos[b.id] ?? "").split("\n").length + 1)}
                  onChange={(e) => patch({ textos: { ...sheet.textos, [b.id]: e.target.value } })}
                />
              </Section>
            );
          default:
            return <div key={b.id}>{slot(b.kind, b)}</div>;
        }
      })}
    </div>
  );
}

/** Um campo: texto, número, fórmula (calculada ou à mão), opções, marcador ou rolagem (com o dado). */
function FieldInput({
  f,
  value,
  computed,
  automation,
  readOnly,
  onChange,
  onRoll,
  entry,
}: {
  f: FieldDef;
  value: string | number | boolean | undefined;
  computed: number | null | undefined;
  automation: boolean;
  readOnly: boolean;
  onChange: (v: string | number | boolean) => void;
  onRoll?: (formula: string) => void;
  /** Dentro de uma entrada de coleção (textos longos viram área de texto). */
  entry?: boolean;
}) {
  const label = (
    <span className={sheetStyles.label}>
      {f.label}
      {f.jogadorEdita === false && <Icon name="lock" size={12} className={styles.lock} />}
    </span>
  );
  if (f.tipo === "marcador")
    return (
      <label className={styles.check}>
        <input type="checkbox" checked={!!value} disabled={readOnly} onChange={(e) => onChange(e.target.checked)} />
        {f.label}
      </label>
    );
  if (f.tipo === "formula" && automation && f.formula)
    return (
      <label className={styles.field} title={`Fórmula: ${f.formula}`}>
        {label}
        <output className={styles.computed}>{computed ?? "–"}</output>
      </label>
    );
  if (f.tipo === "rolagem") {
    const formula = f.formula || String(value ?? "");
    return (
      <label className={cx(styles.field, styles.rollField)}>
        {label}
        <span className={styles.rollRow}>
          {f.formula ? (
            <code className={styles.formula}>{f.formula}</code>
          ) : (
            <input className={sheetStyles.input} value={String(value ?? "")} readOnly={readOnly} placeholder="1d20 + {Força}" onChange={(e) => onChange(e.target.value)} />
          )}
          {formula && onRoll && <RollButton label={f.label} onRoll={() => onRoll(formula)} />}
        </span>
      </label>
    );
  }
  if (f.tipo === "opcoes")
    return (
      <label className={styles.field}>
        {label}
        <select className={sheetStyles.input} value={String(value ?? "")} disabled={readOnly} onChange={(e) => onChange(e.target.value)}>
          <option value="">–</option>
          {(f.opcoes ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    );
  const numeric = f.tipo === "numero" || f.tipo === "formula";
  const long = entry && !numeric && String(value ?? "").length > 40;
  return (
    <label className={cx(styles.field, numeric && styles.small, long && styles.wide)}>
      {label}
      {long ? (
        <textarea className={sheetStyles.textarea} rows={3} value={String(value ?? "")} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          className={cx(sheetStyles.input, numeric && sheetStyles.number)}
          type={numeric ? "number" : "text"}
          inputMode={numeric ? "numeric" : undefined}
          value={numeric ? Number(value ?? 0) : String(value ?? "")}
          readOnly={readOnly}
          onChange={(e) => onChange(numeric ? Number(e.target.value) : e.target.value)}
        />
      )}
    </label>
  );
}
