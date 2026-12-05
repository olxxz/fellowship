"use client";

import { Icon, IconButton, Menu, Tabs, cx } from "@fellowship/ui";
import { createContext, useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { evaluateCondition, evaluateNumber, isFormula } from "@/lib/sheets/expr";
import { asAttribute, asEntries, asResource, asSkill, computeSheet, scopeAt, type NodeCalc, type SheetCalc } from "@/lib/sheets/ficha/compute";
import type { ResolvedBand } from "@fellowship/core";
import type { ElementNode, GroupNode, RepeaterNode, SheetNode, SheetTemplate, SheetValues, Value } from "@/lib/sheets/ficha/model";
import { findNode, hasTabs, nodeByKey, tabsOf } from "@/lib/sheets/ficha/tree";
import { addEntry, cloneEntry, moveEntry, removeEntry, resolveBands, rollFor, setValue, updateAt, valuesAt, type EntryPath, type RollRequest } from "@/lib/sheets/ficha/values";
import { CompendiumPicker } from "@/components/compendium/CompendiumPicker";
import { entryFromCompendium } from "@/lib/sheets/ficha/compendium";
import { RollButton } from "../fields";
import { Meter } from "./Meter";
import styles from "./SheetTree.module.sass";

/** Extras de uma rolagem: as faixas (o servidor escolhe pelo total e grava na mesa) e uma nota local ("desce para d8"). */
export interface RollExtra {
  faixas?: ResolvedBand[];
  note?: (total: number) => string | undefined;
}

/** Rola uma fórmula na mesa. Devolve o total (ou null se não rolou). */
export type TreeRoll = (formula: string, label: string, extra?: RollExtra) => Promise<number | null>;

export type SlotNode = Extract<SheetNode, { tipo: "inventario" | "corpo" | "armas" | "notas" }>;

interface Ctx {
  t: SheetTemplate;
  sheet: SheetValues;
  calc: SheetCalc;
  update: (fn: (s: SheetValues) => SheetValues) => void;
  readOnly: boolean;
  isMaster: boolean;
  automation: boolean;
  roll?: TreeRoll;
  slot: (n: SlotNode) => ReactNode;
  folder?: string;
  spaceId?: string;
}

const TreeCtx = createContext<Ctx | null>(null);
const useTree = () => useContext(TreeCtx)!;

const SLOTS = new Set(["inventario", "corpo", "armas", "notas"]);
/** Precisam de largura (botões e números lado a lado): em grupos estreitos, ocupam a linha inteira. */
const ROOMY = new Set(["recurso", "pericia", "rolagem", "dadoUso"]);

/**
 * Ficha em árvore: abas, grupos (com grupos dentro, em colunas), listas repetíveis e cada elemento com o seu
 * jeito de mostrar e mexer. Os valores mudam por `set`; quem chama aplica as regras (transbordo) e salva.
 */
export function SheetTree({
  template,
  sheet,
  set,
  readOnly,
  isMaster,
  automation,
  roll,
  slot,
  folder,
  spaceId,
}: {
  template: SheetTemplate;
  sheet: SheetValues;
  set: (s: SheetValues) => void;
  readOnly: boolean;
  isMaster: boolean;
  automation: boolean;
  roll?: TreeRoll;
  slot: (n: SlotNode) => ReactNode;
  /** Pasta dos envios (imagens que cada ficha põe). Sem ela, não dá para enviar. */
  folder?: string;
  /** Cenário do compêndio: com ele, listas ligadas a tipos do compêndio ganham "Do compêndio". */
  spaceId?: string;
}) {
  const calc = useMemo(() => computeSheet(template, sheet, automation), [template, sheet, automation]);
  const ctx: Ctx = { t: template, sheet, calc, update: (fn) => set(fn(sheet)), readOnly, isMaster, automation, roll, slot, folder, spaceId };
  const tabs = tabsOf(template).filter((tab) => evaluateCondition(tab.visivelSe, calc.root.expr()));
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  if (!current || (tabs.length === 1 && current.filhos.length === 0))
    return <p className={styles.empty}>Esta ficha ainda está vazia. O mestre monta o modelo em Ajustes da campanha → Ficha da campanha.</p>;

  return (
    <TreeCtx.Provider value={ctx}>
      {hasTabs(template) && tabs.length > 1 ? (
        <Tabs.Root value={current.id} onValueChange={(v) => setActive(String(v))} className={styles.tabs}>
          <Tabs.List className={styles.tabList}>
            {tabs.map((tab) => (
              <Tabs.Tab key={tab.id} value={tab.id}>
                {tab.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <div className={styles.stack}>
            <Nodes nodes={current.filhos} path={[]} depth={0} locked={false} />
          </div>
        </Tabs.Root>
      ) : (
        <div className={styles.stack}>
          <Nodes nodes={current.filhos} path={[]} depth={0} locked={false} />
        </div>
      )}
    </TreeCtx.Provider>
  );
}

/** Um nó aparece se a condição dele (no escopo onde está) for verdadeira. */
function useVisible(n: SheetNode, path: EntryPath) {
  const { calc } = useTree();
  if (!n.visivelSe) return true;
  return evaluateCondition(n.visivelSe, scopeAt(calc, path.map((p) => p.entry)).expr());
}

/** Os filhos em sequência (raiz: um embaixo do outro) ou numa grade de `cols` colunas. */
function Nodes({ nodes, path, depth, locked, cols }: { nodes: SheetNode[]; path: EntryPath; depth: number; locked: boolean; cols?: number | "auto" }) {
  if (!cols) return nodes.map((n) => <NodeView key={n.id} n={n} path={path} depth={depth} locked={locked} />);
  return (
    <div className={styles.gridWrap}>
      <div className={styles.grid} data-cols={cols}>
        {nodes.map((n) => {
          const wide = n.tipo === "grupo" || n.tipo === "repetidor" || SLOTS.has(n.tipo) || (n.tipo === "texto" && n.varias) || n.tipo === "aviso";
          const span = cols === "auto" ? (wide ? "full" : String(Math.min(n.largura ?? 1, 4))) : String(Math.min(n.largura ?? (wide && cols > 1 ? cols : 1), cols));
          return (
            <div key={n.id} className={styles.cell} data-span={span} data-roomy={ROOMY.has(n.tipo) ? "" : undefined}>
              <NodeView n={n} path={path} depth={depth} locked={locked} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NodeView({ n, path, depth, locked }: { n: SheetNode; path: EntryPath; depth: number; locked: boolean }) {
  const { slot } = useTree();
  const visible = useVisible(n, path);
  if (!visible) return null;
  const lock = locked || !!n.soMestre;
  if (n.tipo === "grupo") return <GroupView n={n} path={path} depth={depth} locked={lock} />;
  if (n.tipo === "repetidor") return <RepeaterView n={n} path={path} depth={depth} locked={lock} />;
  if (SLOTS.has(n.tipo)) return <>{slot(n as SlotNode)}</>;
  return <ElementView n={n as ElementNode} path={path} locked={lock} />;
}

// ─────────────────────────────── Recipientes ───────────────────────────────

function Frame({ title, depth, collapsible, actions, children, lockedIcon }: { title: string; depth: number; collapsible?: boolean; actions?: ReactNode; children: ReactNode; lockedIcon?: boolean }) {
  const [open, setOpen] = useState(true);
  const heading = (
    <>
      {collapsible && <Icon name="chevronDown" size={14} className={open ? undefined : styles.closed} />}
      <span className={styles.frameTitle}>{title}</span>
      {lockedIcon && <Icon name="lock" size={12} className={styles.lockIcon} />}
    </>
  );
  return (
    <section className={depth === 0 ? styles.section : styles.subsection}>
      {(title || actions) && (
        <header className={styles.frameHead}>
          {collapsible ? (
            <button type="button" className={styles.frameToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
              {heading}
            </button>
          ) : (
            <h3 className={styles.frameHeading}>{heading}</h3>
          )}
          {actions}
        </header>
      )}
      {open && <div className={styles.frameBody}>{children}</div>}
    </section>
  );
}

function GroupView({ n, path, depth, locked }: { n: GroupNode; path: EntryPath; depth: number; locked: boolean }) {
  const { isMaster } = useTree();
  const body = <Nodes nodes={n.filhos} path={path} depth={depth + 1} locked={locked} cols={n.colunas} />;
  if (n.semMoldura) return body;
  return (
    <Frame title={n.label} depth={depth} collapsible={n.recolhivel} lockedIcon={!!n.soMestre && !isMaster}>
      {n.dica && <p className={styles.hint}>{n.dica}</p>}
      {body}
    </Frame>
  );
}

function RepeaterView({ n, path, depth, locked }: { n: RepeaterNode; path: EntryPath; depth: number; locked: boolean }) {
  const { sheet, update, readOnly, isMaster, spaceId } = useTree();
  const [picking, setPicking] = useState(false);
  const ro = readOnly || (locked && !isMaster);
  const fromCompendium = !ro && !!spaceId && !!n.fonte?.length;
  const entries = asEntries(valuesAt(sheet, path)[n.id]);
  const item = n.item.toLowerCase() || "entrada";
  const [head, ...rest] = n.filhos;
  const titled = head?.tipo === "texto" && !head.varias && n.exibir === "cartoes";
  const body = titled ? rest : n.filhos;
  return (
    <Frame
      title={n.label}
      depth={depth}
      lockedIcon={!!n.soMestre && !isMaster}
      actions={
        !ro && (
          <>
            {fromCompendium && <IconButton icon="book" variant="ghost" label={`${n.item || "Entrada"} do compêndio`} tooltip="Do compêndio" onClick={() => setPicking(true)} />}
            <IconButton icon="plus" variant="ghost" label={`Acrescentar ${item}`} onClick={() => update((s) => addEntry(s, path, n.id).sheet)} />
          </>
        )
      }
    >
      {picking && spaceId && n.fonte && (
        <CompendiumPicker
          spaceId={spaceId}
          kinds={n.fonte}
          title={`${n.label}: do compêndio`}
          description="Vira uma entrada desta lista, com o que o compêndio tem (dá para mudar depois)."
          onClose={() => setPicking(false)}
          onPick={(e) => {
            update((s) => addEntry(s, path, n.id, entryFromCompendium(n, e)).sheet);
            setPicking(false);
          }}
        />
      )}
      {n.dica && <p className={styles.hint}>{n.dica}</p>}
      {entries.length === 0 && <p className={styles.empty}>Nada ainda{!ro ? ` (o + acrescenta ${item})` : ""}.</p>}
      {entries.length > 0 && (
        <ul className={n.exibir === "linhas" ? styles.lines : styles.cards}>
          {entries.map((e, i) => {
            const here: EntryPath = [...path, { rep: n.id, entry: e.id }];
            const menu = !ro && (
              <Menu.Root>
                <Menu.Trigger render={<IconButton icon="more" variant="ghost" label={`Opções: ${item} ${i + 1}`} className={styles.entryMenu} />} />
                <Menu.Popup align="end">
                  {i > 0 && (
                    <Menu.Item icon="chevronDown" className={styles.flipIcon} onClick={() => update((s) => moveEntry(s, path, n.id, e.id, -1))}>
                      Subir
                    </Menu.Item>
                  )}
                  {i < entries.length - 1 && (
                    <Menu.Item icon="chevronDown" onClick={() => update((s) => moveEntry(s, path, n.id, e.id, 1))}>
                      Descer
                    </Menu.Item>
                  )}
                  <Menu.Item
                    icon="copy"
                    onClick={() =>
                      update((s) =>
                        updateAt(s, path, (v) => {
                          const list = asEntries(v[n.id]);
                          const at = list.findIndex((x) => x.id === e.id);
                          return { ...v, [n.id]: [...list.slice(0, at + 1), cloneEntry(e), ...list.slice(at + 1)] };
                        }),
                      )
                    }
                  >
                    Duplicar
                  </Menu.Item>
                  <Menu.Separator />
                  <Menu.Item icon="trash" tone="danger" onClick={() => update((s) => removeEntry(s, path, n.id, e.id))}>
                    Tirar
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Root>
            );
            if (n.exibir === "linhas")
              return (
                <li key={e.id} className={styles.line}>
                  <div className={styles.lineFields}>
                    {n.filhos.map((c) => (
                      <LineCell key={c.id} n={c} path={here} locked={locked} />
                    ))}
                  </div>
                  {menu}
                </li>
              );
            return (
              <li key={e.id} className={styles.card}>
                <div className={styles.cardHead}>
                  {titled ? <EntryTitle n={head as Extract<ElementNode, { tipo: "texto" }>} path={here} locked={locked} placeholder={n.item || head.label} /> : <span className={styles.cardIndex}>{`${n.item || "Entrada"} ${i + 1}`}</span>}
                  {menu}
                </div>
                {body.length > 0 && <Nodes nodes={body} path={here} depth={depth + 1} locked={locked} cols="auto" />}
              </li>
            );
          })}
        </ul>
      )}
    </Frame>
  );
}

function LineCell({ n, path, locked }: { n: SheetNode; path: EntryPath; locked: boolean }) {
  const visible = useVisible(n, path);
  if (!visible) return null;
  const grows = n.tipo === "texto" || n.tipo === "opcoes";
  return (
    <div className={styles.lineCell} data-grow={grows ? "" : undefined}>
      {n.tipo === "grupo" || n.tipo === "repetidor" || SLOTS.has(n.tipo) ? null : <ElementView n={n as ElementNode} path={path} locked={locked || !!n.soMestre} compact />}
    </div>
  );
}

function EntryTitle({ n, path, locked, placeholder }: { n: Extract<ElementNode, { tipo: "texto" }>; path: EntryPath; locked: boolean; placeholder: string }) {
  const { sheet, update, readOnly, isMaster } = useTree();
  const ro = readOnly || ((locked || !!n.soMestre) && !isMaster);
  const v = valuesAt(sheet, path)[n.id];
  return <input className={styles.entryTitle} value={typeof v === "string" ? v : ""} readOnly={ro} placeholder={placeholder} aria-label={n.label} maxLength={200} onChange={(e) => update((s) => setValue(s, path, n.id, e.target.value))} />;
}

// ─────────────────────────────── Elementos ───────────────────────────────

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const signed = (n: number) => `${n >= 0 ? "+" : ""}${fmt(n)}`;

/** Número que só vale ao sair do campo (ou Enter): digitar "150" não passa por "1" e "15" (o XP subiria de nível no meio). */
function NumInput({ value, onCommit, readOnly, label, className, min, max }: { value: number; onCommit: (v: number) => void; readOnly?: boolean; label: string; className?: string; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft.replace(",", "."));
    setDraft(null);
    if (draft.trim() === "" || !Number.isFinite(n)) return;
    const clamped = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      className={cx(styles.input, styles.number, className)}
      type="number"
      value={draft ?? fmt(value)}
      readOnly={readOnly}
      aria-label={label}
      onFocus={(e) => {
        if (readOnly) return;
        setDraft(fmt(value));
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function Label({ n, locked }: { n: ElementNode; locked: boolean }) {
  return (
    <span className={styles.label}>
      {n.label}
      {locked && <Icon name="lock" size={11} className={styles.lockIcon} />}
    </span>
  );
}

function BonusPill({ c }: { c?: NodeCalc }) {
  if (!c?.bonus) return null;
  return (
    <span className={styles.bonus} title={c.fontes ? `De ${c.fontes}` : "Dos itens"}>
      {signed(c.bonus)}
    </span>
  );
}

function ElementView({ n, path, locked, compact }: { n: ElementNode; path: EntryPath; locked: boolean; compact?: boolean }) {
  const { sheet, calc, update, readOnly, isMaster, automation, roll, folder, t } = useTree();
  const ro = readOnly || (locked && !isMaster);
  const showLock = locked && !isMaster && !readOnly;
  const scope = scopeAt(calc, path.map((p) => p.entry));
  const c = scope.nodes[n.id];
  const v = valuesAt(sheet, path)[n.id];
  const set = (value: Value) => update((s) => setValue(s, path, n.id, value));
  const label = compact ? null : <Label n={n} locked={showLock} />;
  const hint = !compact && n.dica ? <span className={styles.hint}>{n.dica}</span> : null;

  const doRoll = (req: RollRequest | null) => {
    if (!req || !roll) return;
    const prefix = path.length ? entryLabel(t, sheet, path) : "";
    void roll(req.formula, prefix ? `${prefix}: ${req.label}` : req.label, req.faixas?.length ? { faixas: resolveBands(req.faixas, calc, req, path) } : undefined);
  };
  const rollButton = roll && !readOnly ? () => doRoll(rollFor(n, calc, sheet, path)) : undefined;

  switch (n.tipo) {
    case "texto": {
      const text = typeof v === "string" ? v : v === undefined ? "" : String(v);
      return (
        <label className={styles.field}>
          {label}
          {n.varias ? (
            <textarea className={styles.textarea} value={text} readOnly={ro} placeholder={n.placeholder ?? (compact ? n.label : "")} aria-label={n.label} rows={Math.min(12, Math.max(compact ? 1 : 3, text.split("\n").length + 1))} onChange={(e) => set(e.target.value)} />
          ) : (
            <input className={styles.input} value={text} readOnly={ro} placeholder={n.placeholder ?? (compact ? n.label : "")} aria-label={n.label} maxLength={500} onChange={(e) => set(e.target.value)} />
          )}
          {hint}
        </label>
      );
    }
    case "numero": {
      const raw = v === undefined ? (n.padrao ?? 0) : Number(v) || 0;
      return (
        <div className={styles.field}>
          {label}
          <span className={styles.numberRow}>
            <NumInput value={raw} readOnly={ro} label={n.label} min={c?.min} max={c?.max} onCommit={set} />
            <BonusPill c={c} />
          </span>
          {hint}
        </div>
      );
    }
    case "formula":
      return (
        <div className={styles.field}>
          {label}
          {automation && n.formula.trim() ? (
            <output className={styles.computed} title={`Fórmula: ${n.formula}`} aria-label={n.label} data-error={c?.erro ? "" : undefined}>
              {c?.erro ? "erro" : fmt(c?.valor ?? 0)}
            </output>
          ) : (
            <NumInput value={Number(v) || 0} readOnly={ro} label={n.label} onCommit={set} />
          )}
          {hint}
        </div>
      );
    case "opcoes":
      return (
        <label className={styles.field}>
          {label}
          <select className={styles.input} value={typeof v === "string" ? v : ""} disabled={ro} aria-label={n.label} onChange={(e) => set(e.target.value)}>
            <option value="">{compact ? n.label : "–"}</option>
            {n.opcoes.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          {hint}
        </label>
      );
    case "marcador":
      return (
        <label className={styles.check} title={compact ? n.label : undefined}>
          <input type="checkbox" checked={!!v} disabled={ro} onChange={(e) => set(e.target.checked)} />
          {!compact && n.label}
          {showLock && <Icon name="lock" size={11} className={styles.lockIcon} />}
        </label>
      );
    case "rolagem": {
      const own = typeof v === "string" ? v : "";
      return (
        <div className={styles.field}>
          {label}
          <span className={styles.rollRow}>
            {n.formula.trim() ? (
              <code className={styles.formula} title={n.formula}>
                {n.formula}
              </code>
            ) : (
              <input className={styles.input} value={own} readOnly={ro} placeholder={compact ? n.label : "1d20 + {forca}"} aria-label={n.label} maxLength={200} onChange={(e) => set(e.target.value)} />
            )}
            {(n.formula.trim() || own.trim()) && <RollButton label={n.label} onRoll={rollButton} />}
          </span>
          {hint}
        </div>
      );
    }
    case "recurso":
      return <ResourceView n={n} c={c} v={v} ro={ro} label={label} hint={hint} set={set} automation={automation} scopeEval={(f) => evaluateNumber(f, scope.expr())} />;
    case "trilha": {
      const max = c?.max ?? 0;
      const value = c?.valor ?? 0;
      return (
        <div className={styles.field}>
          <span className={styles.metaRow}>
            {label}
            <span className={styles.count}>
              {fmt(value)}/{fmt(max)}
            </span>
          </span>
          {n.aparencia.tipo === "numero" ? (
            <Stepper value={value} min={0} max={max} ro={ro} label={n.label} onChange={set} />
          ) : (
            <Meter value={value} max={max} color={n.cor} appearance={n.aparencia} label={n.label} discrete onSet={ro ? undefined : set} />
          )}
          {hint}
        </div>
      );
    }
    case "contador": {
      const value = c?.valor ?? 0;
      return (
        <div className={styles.field}>
          {label}
          <Stepper value={value} min={c?.min} max={c?.max} ro={ro} label={n.label} onChange={set} />
          {c?.max !== undefined && n.aparencia.tipo !== "numero" && <Meter value={value} max={c.max} color={n.cor} appearance={n.aparencia} label={n.label} discrete onSet={ro ? undefined : set} />}
          {hint}
        </div>
      );
    }
    case "relogio":
      return (
        <div className={styles.field}>
          {label}
          <Clock value={c?.valor ?? 0} segments={n.segmentos} color={n.cor} label={n.label} onSet={ro ? undefined : set} />
          {hint}
        </div>
      );
    case "dadoUso": {
      const step = Math.max(0, Math.round(Number(v) || 0));
      const face = n.faces[step];
      return (
        <div className={styles.field}>
          {label}
          <span className={styles.usage} style={{ ["--meter" as string]: n.cor } as CSSProperties}>
            <span className={styles.usageDie} data-out={face ? undefined : ""}>
              {face ? `d${face}` : "Acabou"}
            </span>
            {face && roll && !readOnly && (
              <RollButton
                label={`${n.label} (d${face})`}
                onRoll={async () => {
                  // Dado de uso: tirou 1 ou 2, desce um dado.
                  const total = await roll(`1d${face}`, n.label, { note: (r) => (r <= 2 ? (n.faces[step + 1] ? `desce para d${n.faces[step + 1]}` : "acabou") : undefined) });
                  if (total !== null && total <= 2) update((s) => setValue(s, path, n.id, step + 1));
                }}
              />
            )}
            {!ro && face && <IconButton icon="minus" variant="ghost" label={`${n.label}: descer um dado`} onClick={() => set(step + 1)} />}
            {!ro && step > 0 && <IconButton icon="back" variant="ghost" label={`${n.label}: voltar ao d${n.faces[0]}`} onClick={() => set(0)} />}
          </span>
          {hint}
        </div>
      );
    }
    case "atributo": {
      const a = asAttribute(v, n.padrao ?? 0);
      const upd = (p: Partial<typeof a>) => set({ ...a, ...p });
      const total = c?.valor ?? a.valor;
      const mod = c?.mod;
      return (
        <div className={styles.attr} data-bonus={n.bonus ? "" : undefined}>
          <span className={styles.attrName}>
            {n.label}
            {showLock && <Icon name="lock" size={11} className={styles.lockIcon} />}
          </span>
          <strong className={styles.attrTotal} title={c?.fontes ? `Inclui ${c.fontes}` : mod !== null && mod !== undefined ? `Total ${fmt(total)}` : "Total"}>
            {mod !== null && mod !== undefined ? signed(mod) : fmt(total)}
            <BonusPill c={c} />
          </strong>
          <span className={styles.attrInputs}>
            <NumInput value={a.valor} readOnly={ro} label={`${n.label}: valor`} onCommit={(valor) => upd({ valor })} />
            {n.bonus && <NumInput value={a.bonus} readOnly={ro} label={`${n.label}: bônus à mão`} className={styles.attrBonus} onCommit={(bonus) => upd({ bonus })} />}
          </span>
          <RollButton label={n.label} onRoll={rollButton} />
        </div>
      );
    }
    case "pericia": {
      const sk = asSkill(v);
      const attrNode = n.atributo ? nodeByKey(t.raiz, n.atributo) : null;
      return (
        <div className={styles.skill}>
          {n.niveis > 0 && (
            <button
              type="button"
              className={styles.mark}
              data-level={sk.marca}
              data-max={n.niveis}
              disabled={ro}
              aria-label={`${n.rotuloMarca ?? "Marca"}: ${n.label} (${sk.marca} de ${n.niveis})`}
              title={n.rotuloMarca ?? "Marca"}
              onClick={() => set({ ...sk, marca: (sk.marca + 1) % (n.niveis + 1) })}
            />
          )}
          <span className={styles.skillName}>
            {n.label}
            {attrNode && <span className={styles.skillAttr}>{attrNode.label.slice(0, 3)}</span>}
          </span>
          <span className={styles.skillValue} title={c?.fontes ? `Inclui ${c.fontes}` : undefined}>
            {signed(c?.valor ?? 0)}
          </span>
          <RollButton label={n.label} onRoll={rollButton} />
        </div>
      );
    }
    case "imagem": {
      const url = n.url || (typeof v === "string" ? v : "");
      if (!n.url && !ro && folder)
        return (
          <div className={styles.field}>
            {label}
            <ImageUploadField compact label={n.label} name={n.id} value={url} onChange={set} shape="square" bucket="cenarios" folder={folder} preview={(u) => <span className={styles.image} style={u ? { backgroundImage: `url("${u}")` } : undefined} />} />
          </div>
        );
      return (
        <div className={styles.field}>
          {label}
          {url ? <span className={styles.image} role="img" aria-label={n.label} style={{ backgroundImage: `url("${url}")` }} /> : <span className={styles.empty}>Sem imagem.</span>}
        </div>
      );
    }
    case "aviso":
      return (
        <div className={styles.notice}>
          {n.label && <strong>{n.label}</strong>}
          <p>{n.texto}</p>
        </div>
      );
    default:
      return null;
  }
}

/** Nome da entrada (para a rolagem: "Bola de fogo: Dano"): o primeiro texto dela, ou o nome da lista. */
function entryLabel(t: SheetTemplate, s: SheetValues, path: EntryPath): string {
  const rep = findNode(t, path.at(-1)!.rep)?.node;
  if (!rep || rep.tipo !== "repetidor") return "";
  const first = rep.filhos.find((c) => c.tipo === "texto");
  const name = first ? valuesAt(s, path)[first.id] : undefined;
  return typeof name === "string" && name.trim() ? name.trim() : rep.label;
}

function Stepper({ value, min, max, ro, label, onChange }: { value: number; min?: number; max?: number; ro: boolean; label: string; onChange: (v: number) => void }) {
  const clamp = (x: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, x));
  return (
    <span className={styles.stepper}>
      {!ro && <IconButton icon="minus" variant="ghost" label={`Diminuir ${label}`} disabled={min !== undefined && value <= min} onClick={() => onChange(clamp(value - 1))} />}
      <NumInput value={value} readOnly={ro} label={label} min={min} max={max} onCommit={onChange} className={styles.stepValue} />
      {!ro && <IconButton icon="plus" variant="ghost" label={`Aumentar ${label}`} disabled={max !== undefined && value >= max} onClick={() => onChange(clamp(value + 1))} />}
      {max !== undefined && <span className={styles.count}>/ {fmt(max)}</span>}
    </span>
  );
}

function ResourceView({
  n,
  c,
  v,
  ro,
  label,
  hint,
  set,
  automation,
  scopeEval,
}: {
  n: Extract<ElementNode, { tipo: "recurso" }>;
  c?: NodeCalc;
  v: Value | undefined;
  ro: boolean;
  label: ReactNode;
  hint: ReactNode;
  set: (v: Value) => void;
  automation: boolean;
  scopeEval: (f: string) => number | null;
}) {
  const r = asResource(v);
  const atual = c?.valor ?? r.atual;
  const max = c?.max ?? 0;
  const bonus = c?.bonus ?? 0;
  const base = max - bonus;
  const [editing, setEditing] = useState<string | null>(null);
  const lockedMax = ro || !!c?.travado;
  const ownFormula = !c?.travado ? c?.formula : undefined;
  const setAtual = (a: number) => set({ ...r, atual: a });
  const commitMax = () => {
    const text = editing?.trim();
    setEditing(null);
    if (!text) return;
    if (automation && isFormula(text)) set({ ...r, maxFormula: text, max: scopeEval(text) ?? r.max ?? 0 });
    else if (Number.isFinite(Number(text.replace(",", ".")))) set({ atual: r.atual, max: Number(text.replace(",", ".")) });
  };
  const tip = [c?.travado ? `Fórmula do mestre: ${n.max}` : ownFormula ? `Fórmula: ${ownFormula}` : "", bonus ? `${signed(bonus)} de ${c?.fontes || "itens"}` : ""].filter(Boolean).join(" · ");
  const fill = n.aparencia.tipo === "enche";
  return (
    <div className={styles.resource} data-fill={fill ? "" : undefined} style={{ ["--meter" as string]: n.cor } as CSSProperties}>
      {fill && <Meter value={atual} max={max} color={n.cor} appearance={n.aparencia} label={n.label} />}
      <div className={styles.resourceMain}>
        <div className={styles.resourceHead}>
          {label}
          <span className={styles.resourceValues}>
            {!ro && <IconButton icon="minus" variant="ghost" label={`Diminuir ${n.label}`} onClick={() => setAtual(atual - 1)} />}
            <NumInput value={atual} readOnly={ro} label={`${n.label} atual`} onCommit={setAtual} className={styles.resourceInput} />
            <span aria-hidden="true">/</span>
            <input
              className={cx(styles.input, styles.resourceInput, (c?.travado || ownFormula) && styles.formulaMax)}
              value={editing ?? fmt(max)}
              readOnly={lockedMax}
              title={tip || (lockedMax ? undefined : automation ? "Número ou fórmula, como {nivel} * 10" : "Máximo")}
              aria-label={`${n.label} máximo`}
              onFocus={() => !lockedMax && setEditing(ownFormula ?? fmt(base))}
              onChange={(e) => setEditing(e.target.value)}
              onBlur={commitMax}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            {!ro && <IconButton icon="plus" variant="ghost" label={`Aumentar ${n.label}`} onClick={() => setAtual(atual + 1)} />}
          </span>
        </div>
        {!fill && <Meter value={atual} max={max} color={n.cor} appearance={n.aparencia} label={n.label} onSet={ro ? undefined : setAtual} />}
        {hint}
      </div>
    </div>
  );
}

/** Relógio de segmentos (tocar num segmento marca até ele; no último marcado, desmarca). */
function Clock({ value, segments, color, label, onSet }: { value: number; segments: number; color: string; label: string; onSet?: (v: number) => void }) {
  const R = 30;
  const wedge = (i: number) => {
    const a0 = (i / segments) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2 - Math.PI / 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M32 32L${32 + R * Math.cos(a0)} ${32 + R * Math.sin(a0)}A${R} ${R} 0 ${large} 1 ${32 + R * Math.cos(a1)} ${32 + R * Math.sin(a1)}Z`;
  };
  return (
    <svg className={styles.clock} viewBox="0 0 64 64" role={onSet ? "group" : "img"} aria-label={`${label}: ${value} de ${segments}`} style={{ ["--meter" as string]: color } as CSSProperties}>
      {Array.from({ length: segments }, (_, i) => (
        <path
          key={i}
          d={wedge(i)}
          data-on={i < value ? "" : undefined}
          role={onSet ? "button" : undefined}
          tabIndex={onSet ? 0 : undefined}
          aria-label={onSet ? `${label}: marcar ${i + 1}` : undefined}
          onClick={onSet ? () => onSet(value === i + 1 ? i : i + 1) : undefined}
          onKeyDown={onSet ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSet(value === i + 1 ? i : i + 1)) : undefined}
        />
      ))}
    </svg>
  );
}
