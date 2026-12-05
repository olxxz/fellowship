"use client";

import { Button, Icon, IconButton, Menu, Modal, cx, toast, type IconName } from "@fellowship/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Section } from "@/components/sheet/fields";
import { SheetTree, type SlotNode } from "@/components/sheet/tree/SheetTree";
import type { BodySlot } from "@/lib/sheets/equipment";
import { addNode, makeNode, mergeTabs, moveInto, newTab, splitIntoTabs, usedSingletons } from "@/lib/sheets/ficha/factory";
import { NODE_TYPES, SINGLETONS, hasKey, isContainer, type AnyNode, type Currency, type NodeType, type SheetTemplate, type SheetValues } from "@/lib/sheets/ficha/model";
import { normalizeTemplate } from "@/lib/sheets/ficha/normalize";
import { PRESETS } from "@/lib/sheets/ficha/presets";
import { cloneNode, findNode, hasTabs, keysInScope, mapNode, moveSibling, newId, removeNode, walk } from "@/lib/sheets/ficha/tree";
import { applyOverflow } from "@/lib/sheets/ficha/values";
import { Check, Field, Inspector, TextIn } from "./Inspector";
import styles from "./SheetEditor.module.sass";

/** Limite do banco para o modelo (jsonb < 64 KB), com folga. */
const MAX_BYTES = 60_000;

export interface EditorSource {
  id: string;
  nome: string;
  descricao: string;
  make: () => SheetTemplate;
}

/**
 * Editor da ficha em árvore. Estrutura à esquerda (cada item abre as propriedades no lugar), a ficha como fica à
 * direita com um personagem de teste. No celular, alterna entre "Editar" e "Ver ficha".
 * `onSave` grava (no modelo da campanha ou nos modelos da conta); `extraSources`: os modelos da pessoa, para
 * começar de um deles.
 */
export function SheetEditor({
  initial,
  meId,
  backHref,
  backLabel,
  automation = true,
  saveLabel,
  onSave,
  extraSources = [],
}: {
  initial: { name: string; config: SheetTemplate };
  meId: string;
  backHref: string;
  backLabel: string;
  automation?: boolean;
  saveLabel: string;
  onSave: (name: string, config: SheetTemplate) => Promise<{ error?: string } | void>;
  extraSources?: EditorSource[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [t, setT] = useState<SheetTemplate>(() => normalizeTemplate(initial.config));
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ parentId: string | null } | null>(null);
  const [panel, setPanel] = useState<"estrutura" | "moedas" | "corpo">("estrutura");
  const [mobileView, setMobileView] = useState<"editar" | "ver">("editar");
  const [sample, setSample] = useState<SheetValues>({ v: 3, valores: {} });
  const [asPlayer, setAsPlayer] = useState(false);
  const [auto, setAuto] = useState(automation);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const [restart, setRestart] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const importRef = useRef<HTMLInputElement>(null);

  const change = (next: SheetTemplate) => {
    setT(next);
    setDirty(true);
  };
  const patch = (id: string, p: Partial<AnyNode>) => change(mapNode(t, id, (n) => ({ ...n, ...p }) as AnyNode));

  // Sair com mudanças não salvas pede confirmação.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const sources: EditorSource[] = useMemo(() => [...PRESETS, ...extraSources], [extraSources]);

  function save() {
    const config = normalizeTemplate(t);
    if (JSON.stringify(config).length > MAX_BYTES) return void toast.error("A ficha ficou grande demais", "Tire alguns elementos ou textos fixos longos.");
    if (!name.trim()) return void toast.error("Dê um nome ao modelo.");
    start(async () => {
      const r = await onSave(name.trim(), config);
      if (r && r.error) return void toast.error(r.error);
      setDirty(false);
      setT(config);
      toast.success("Ficha salva");
      router.refresh();
    });
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ fellowship: "modelo-de-ficha", nome: name, modelo: normalizeTemplate(t) }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name.trim() || "ficha"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importJson(file: File | undefined) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { nome?: unknown; modelo?: unknown };
      const modelo = normalizeTemplate(data.modelo ?? data);
      if (!modelo.raiz.length) throw new Error();
      change(modelo);
      if (typeof data.nome === "string" && data.nome.trim()) setName(data.nome.slice(0, 60));
      setSelected(null);
      toast.success("Modelo importado", "Confira e salve.");
    } catch {
      toast.error("Arquivo inválido", "Escolha um modelo de ficha exportado pelo Fellowship.");
    }
    if (importRef.current) importRef.current.value = "";
  }

  const tabs = hasTabs(t);
  const used = usedSingletons(t);

  const toggle = (id: string) => setCollapsed((c) => (c.has(id) ? new Set([...c].filter((x) => x !== id)) : new Set([...c, id])));

  const add = (tipo: NodeType, parentId: string | null) => {
    const node = makeNode(tipo, t, parentId);
    change(addNode(t, node, parentId));
    setSelected(node.id);
    setAdding(null);
    if (parentId) setCollapsed((c) => new Set([...c].filter((x) => x !== parentId)));
  };

  const duplicate = (id: string) => {
    const v = findNode(t, id);
    if (!v || SINGLETONS.includes(v.node.tipo as NodeType)) return;
    const copy = cloneNode(v.node, keysInScope(t, v.parent?.id ?? null));
    const siblings = v.parent ? (v.parent as { filhos: AnyNode[] }).filhos : t.raiz;
    const at = siblings.findIndex((n) => n.id === id);
    const parentId = v.parent?.id ?? null;
    const insert = (list: AnyNode[]) => [...list.slice(0, at + 1), copy, ...list.slice(at + 1)];
    change(parentId === null ? { ...t, raiz: insert(t.raiz) as SheetTemplate["raiz"] } : mapNode(t, parentId, (p) => ({ ...p, filhos: insert((p as { filhos: AnyNode[] }).filhos) }) as AnyNode));
    setSelected(copy.id);
  };

  const remove = (id: string) => {
    const v = findNode(t, id);
    if (!v) return;
    const count = isContainer(v.node) ? countInside(v.node) : 0;
    if (count > 0 && !confirm(`Tirar "${v.node.label}" e os ${count} itens dentro?`)) return;
    change(removeNode(t, id));
    if (selected === id) setSelected(null);
  };

  /** Recipientes para onde um nó pode ir (não ele mesmo nem os de dentro dele). */
  const destinations = (id: string) => {
    const out: Array<{ id: string | null; label: string; depth: number }> = [];
    const node = findNode(t, id)?.node;
    if (!node) return out;
    const isTab = node.tipo === "aba";
    if (isTab) return out;
    if (!tabs) out.push({ id: null, label: "Página (fora dos grupos)", depth: 0 });
    walk(t, (v) => {
      if (v.node.id === id) return false;
      if (v.node.tipo === "aba" || v.node.tipo === "grupo" || (v.node.tipo === "repetidor" && !SINGLETONS.includes(node.tipo as NodeType))) out.push({ id: v.node.id, label: v.node.label || NODE_TYPES[v.node.tipo as NodeType]?.nome || "Aba", depth: v.depth });
    });
    return out;
  };

  const renderRows = (nodes: AnyNode[], depth: number) =>
    nodes.map((n, i) => {
      const open = selected === n.id;
      const container = isContainer(n);
      const closed = collapsed.has(n.id);
      const meta = n.tipo === "aba" ? { nome: "Aba", icon: "layers" } : NODE_TYPES[n.tipo];
      return (
        <li key={n.id} className={styles.node} data-open={open ? "" : undefined} style={{ ["--depth" as string]: Math.min(depth, 5) }}>
          <div className={styles.nodeHead}>
            {container ? (
              <button type="button" className={styles.caret} aria-label={closed ? `Abrir ${n.label}` : `Fechar ${n.label}`} aria-expanded={!closed} onClick={() => toggle(n.id)}>
                <Icon name="chevronDown" size={14} className={closed ? styles.caretClosed : undefined} />
              </button>
            ) : (
              <span className={styles.caretSpace} />
            )}
            <button type="button" className={styles.nodeMain} aria-expanded={open} onClick={() => setSelected(open ? null : n.id)}>
              <Icon name={meta.icon as IconName} size={15} className={styles.nodeIcon} />
              <span className={styles.nodeLabel}>{n.label || meta.nome}</span>
              {hasKey(n) && <code className={styles.nodeKey}>{`{${n.key}}`}</code>}
              <span className={styles.nodeType}>{meta.nome}</span>
            </button>
            <Menu.Root>
              <Menu.Trigger render={<IconButton icon="more" variant="ghost" label={`Opções de ${n.label}`} className={styles.nodeMenu} />} />
              <Menu.Popup align="end">
                {i > 0 && (
                  <Menu.Item icon="chevronDown" className={styles.flip} onClick={() => change(moveSibling(t, n.id, -1))}>
                    Subir
                  </Menu.Item>
                )}
                {i < nodes.length - 1 && (
                  <Menu.Item icon="chevronDown" onClick={() => change(moveSibling(t, n.id, 1))}>
                    Descer
                  </Menu.Item>
                )}
                {!SINGLETONS.includes(n.tipo as NodeType) && (
                  <Menu.Item icon="copy" onClick={() => duplicate(n.id)}>
                    Duplicar
                  </Menu.Item>
                )}
                {n.tipo !== "aba" && destinations(n.id).length > 0 && (
                  <>
                    <Menu.Separator />
                    <Menu.Group label="Mover para">
                      {destinations(n.id).map((d) => (
                        <Menu.Item key={d.id ?? "raiz"} icon="move" onClick={() => change(moveInto(t, n.id, d.id))}>
                          <span style={{ paddingLeft: d.depth * 10 }}>{d.label}</span>
                        </Menu.Item>
                      ))}
                    </Menu.Group>
                  </>
                )}
                <Menu.Separator />
                <Menu.Item icon="trash" tone="danger" onClick={() => remove(n.id)}>
                  Tirar
                </Menu.Item>
              </Menu.Popup>
            </Menu.Root>
          </div>
          {open && (
            <div className={styles.nodeBody}>
              <Inspector t={t} node={n} patch={(p) => patch(n.id, p)} meId={meId} />
            </div>
          )}
          {container && !closed && (
            <ul className={styles.children}>
              {renderRows((n as { filhos: AnyNode[] }).filhos, depth + 1)}
              <li style={{ ["--depth" as string]: Math.min(depth + 1, 5) }} className={styles.addRow}>
                <button type="button" className={styles.addInside} onClick={() => setAdding({ parentId: n.id })}>
                  <Icon name="plus" size={14} /> {n.tipo === "repetidor" ? "Campo na entrada" : `Em ${n.label || "aqui"}`}
                </button>
              </li>
            </ul>
          )}
        </li>
      );
    });

  const editor = (
    <section className={styles.editor} aria-label="Montar a ficha">
      <div className={styles.panelTabs} role="tablist" aria-label="Partes do modelo">
        {(
          [
            ["estrutura", "Estrutura"],
            ["moedas", "Moedas"],
            ["corpo", "Encaixes do corpo"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={panel === k} className={styles.panelTab} onClick={() => setPanel(k)}>
            {l}
          </button>
        ))}
      </div>

      {panel === "estrutura" && (
        <>
          {t.raiz.length === 0 ? (
            <div className={styles.blank}>
              <Icon name="sheet" size={28} />
              <p>Ficha em branco. Comece por um grupo (um título com coisas dentro) e ponha o que o seu sistema tiver: vida, atributos, perícias, listas.</p>
            </div>
          ) : (
            <ul className={styles.tree}>{renderRows(t.raiz, 0)}</ul>
          )}
          <div className={styles.rootActions}>
            {tabs ? (
              <Button
                icon="plus"
                onClick={() => {
                  const r = newTab(t);
                  change(r.t);
                  setSelected(r.id);
                }}
              >
                Aba
              </Button>
            ) : (
              <Button icon="plus" onClick={() => setAdding({ parentId: null })}>
                Acrescentar
              </Button>
            )}
            {tabs ? (
              <Button variant="ghost" onClick={() => change(mergeTabs(t))}>
                Juntar as abas numa página
              </Button>
            ) : (
              t.raiz.length > 0 && (
                <Button variant="ghost" icon="layers" onClick={() => change(splitIntoTabs(t))}>
                  Dividir em abas
                </Button>
              )
            )}
          </div>
          <p className={styles.tip}>
            Dica: nas fórmulas, abra uma chave <code>{"{"}</code> para ver as variáveis que existem ali. Toque num item para mudar o nome, a variável e o resto.
          </p>
        </>
      )}
      {panel === "moedas" && <CurrencyEditor value={t.moedas} onChange={(moedas) => change({ ...t, moedas })} />}
      {panel === "corpo" && <SlotsEditor value={t.slots} onChange={(slots) => change({ ...t, slots })} />}
    </section>
  );

  const preview = (
    <section className={styles.preview} aria-label="Como a ficha fica">
      <div className={styles.previewBar}>
        <strong>Como fica</strong>
        <Check checked={asPlayer} onChange={setAsPlayer}>
          Ver como jogador
        </Check>
        <Check checked={auto} onChange={setAuto}>
          Automática
        </Check>
        <Button variant="ghost" onClick={() => setSample({ v: 3, valores: {} })}>
          Limpar teste
        </Button>
      </div>
      {lastRoll && <p className={styles.rollNote}>Rolaria na mesa: <code>{lastRoll}</code></p>}
      <div className={styles.previewSheet}>
        <SheetTree
          template={t}
          sheet={sample}
          set={(s) => setSample(applyOverflow(t, s, auto))}
          readOnly={false}
          isMaster={!asPlayer}
          automation={auto}
          roll={async (f, l, describe) => {
            const total = Math.floor(Math.random() * 20) + 1;
            const extra = describe?.(total);
            setLastRoll(`${l}: ${f}${extra ? ` (com ${total}: ${extra})` : ""}`);
            return total;
          }}
          slot={(n) => <SlotPreview n={n} />}
        />
      </div>
    </section>
  );

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link
          href={backHref}
          className={styles.back}
          onClick={(e) => {
            if (dirty && !confirm("Sair sem salvar? As mudanças se perdem.")) e.preventDefault();
          }}
        >
          <Icon name="back" size={16} /> {backLabel}
        </Link>
        <input className={styles.name} value={name} maxLength={60} aria-label="Nome do modelo de ficha" onChange={(e) => (setName(e.target.value), setDirty(true))} />
        <Menu.Root>
          <Menu.Trigger render={<IconButton icon="more" variant="ghost" label="Mais opções do modelo" />} />
          <Menu.Popup align="end">
            <Menu.Item icon="layers" onClick={() => setRestart(true)}>
              Começar de outro modelo
            </Menu.Item>
            <Menu.Item icon="paperclip" onClick={exportJson}>
              Exportar (arquivo)
            </Menu.Item>
            <Menu.Item icon="sheet" onClick={() => importRef.current?.click()}>
              Importar de um arquivo
            </Menu.Item>
          </Menu.Popup>
        </Menu.Root>
        <div className={styles.mobileSwitch} role="tablist" aria-label="Editar ou ver">
          <button type="button" role="tab" aria-selected={mobileView === "editar"} onClick={() => setMobileView("editar")}>
            Editar
          </button>
          <button type="button" role="tab" aria-selected={mobileView === "ver"} onClick={() => setMobileView("ver")}>
            Ver ficha
          </button>
        </div>
        <Button className={styles.save} variant="primary" icon="check" loading={pending} loadingLabel="Salvando…" onClick={save}>
          {saveLabel}
        </Button>
        <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importJson(e.target.files?.[0])} />
      </header>

      <div className={styles.split} data-view={mobileView}>
        {editor}
        {preview}
      </div>

      {adding && <AddPicker inRepeater={isInRepeater(t, adding.parentId)} used={used} onPick={(tipo) => add(tipo, adding.parentId)} onClose={() => setAdding(null)} />}

      {restart && (
        <Modal open size="lg" onOpenChange={(o) => !o && setRestart(false)} title="Começar de outro modelo" description="Troca a estrutura pela do modelo escolhido (o nome continua). Dá para mexer em tudo depois.">
          <div className={styles.presets}>
            {sources.map((p) => (
              <button
                key={p.id}
                type="button"
                className={styles.preset}
                onClick={() => {
                  if (t.raiz.length && !confirm("Trocar a estrutura atual por esta?")) return;
                  change(normalizeTemplate(p.make()));
                  setSelected(null);
                  setRestart(false);
                }}
              >
                <strong>{p.nome}</strong>
                <span>{p.descricao}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function countInside(n: AnyNode): number {
  return "filhos" in n ? n.filhos.reduce((a, c) => a + 1 + countInside(c), 0) : 0;
}

function isInRepeater(t: SheetTemplate, parentId: string | null): boolean {
  if (!parentId) return false;
  const v = findNode(t, parentId);
  return !!v && (v.node.tipo === "repetidor" || v.repeaters.length > 0);
}

const GROUPS = ["Recipientes", "Valores", "Contagem", "Rolagens", "Especiais"] as const;

function AddPicker({ inRepeater, used, onPick, onClose }: { inRepeater: boolean; used: Set<NodeType>; onPick: (t: NodeType) => void; onClose: () => void }) {
  return (
    <Modal open size="lg" onOpenChange={(o) => !o && onClose()} title="Acrescentar" description={inRepeater ? "Um campo que cada entrada da lista vai ter." : "Escolha o que pôr. Grupos podem ter outros grupos dentro."}>
      <div className={styles.picker}>
        {GROUPS.map((g) => {
          const types = (Object.keys(NODE_TYPES) as NodeType[]).filter((k) => NODE_TYPES[k].grupo === g && !(inRepeater && SINGLETONS.includes(k)));
          if (!types.length) return null;
          return (
            <section key={g} className={styles.pickerGroup}>
              <h4>{g}</h4>
              <div className={styles.pickerGrid}>
                {types.map((k) => {
                  const taken = SINGLETONS.includes(k) && used.has(k);
                  return (
                    <button key={k} type="button" className={styles.pickerItem} disabled={taken} onClick={() => onPick(k)}>
                      <Icon name={NODE_TYPES[k].icon as IconName} size={18} />
                      <strong>{NODE_TYPES[k].nome}</strong>
                      <span>{taken ? "Já está na ficha (um só)." : NODE_TYPES[k].descricao}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}

function SlotPreview({ n }: { n: SlotNode }) {
  const text: Record<SlotNode["tipo"], string> = {
    inventario: "Os itens do personagem (do compêndio ou avulsos), com equipar e atacar, e as moedas.",
    corpo: "Os encaixes do corpo, com o que está equipado em cada um.",
    armas: "As armas do inventário, com o botão de atacar.",
    notas: "Notas de texto, imagens e gravações de voz.",
  };
  return (
    <Section title={n.label}>
      <p className={styles.help}>{text[n.tipo]}</p>
    </Section>
  );
}

function CurrencyEditor({ value, onChange }: { value: Currency[]; onChange: (v: Currency[]) => void }) {
  const base = value.find((m) => m.valor === 1) ?? value[0];
  const set = (i: number, p: Partial<Currency>) => onChange(value.map((m, j) => (j === i ? { ...m, ...p } : m)));
  return (
    <div className={styles.stack}>
      <p className={styles.help}>
        As moedas aparecem no inventário. A cotação diz quanto cada uma vale na moeda base (a que vale 1): em D&amp;D, a peça de ouro é a base e a de prata vale 0,1. Nas fórmulas, cada moeda é a sigla (<code>{"{PO}"}</code>) e <code>{"{dinheiro}"}</code> é o total na moeda base.
      </p>
      {value.map((m, i) => (
        <div key={m.id} className={styles.currency}>
          <Field label="Nome">
            <TextIn value={m.nome} max={40} onChange={(nome) => set(i, { nome })} />
          </Field>
          <Field label="Sigla">
            <TextIn value={m.sigla} max={8} onChange={(sigla) => set(i, { sigla })} />
          </Field>
          <Field label={base && base.id !== m.id ? `Vale (em ${base.sigla})` : "Vale"}>
            <input className={cx(styles.input, styles.numberInput)} type="number" min={0.0001} step="any" value={m.valor} aria-label={`Cotação de ${m.nome}`} onChange={(e) => set(i, { valor: Number(e.target.value) > 0 ? Number(e.target.value) : 1 })} />
          </Field>
          <IconButton icon="close" variant="ghost" label={`Tirar ${m.nome}`} onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button type="button" className={styles.addSmall} onClick={() => onChange([...value, { id: newId(), nome: value.length ? "Prata" : "Ouro", sigla: value.length ? "PP" : "PO", valor: value.length ? 0.1 : 1 }])}>
        + moeda
      </button>
    </div>
  );
}

function SlotsEditor({ value, onChange }: { value: BodySlot[]; onChange: (v: BodySlot[]) => void }) {
  return (
    <div className={styles.stack}>
      <p className={styles.help}>Onde os itens equipados ficam e quantos cabem em cada um (para o elemento Corpo). Passar do limite pede para trocar; o mestre pode abrir exceção.</p>
      {value.map((s, i) => (
        <div key={s.id} className={styles.currency}>
          <Field label="Encaixe">
            <TextIn value={s.nome} max={30} onChange={(nome) => onChange(value.map((x, j) => (j === i ? { ...x, nome } : x)))} />
          </Field>
          <Field label="Cabem">
            <input
              className={cx(styles.input, styles.numberInput)}
              type="number"
              min={1}
              max={20}
              value={s.capacidade}
              aria-label={`Quantos cabem em ${s.nome}`}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, capacidade: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } : x)))}
            />
          </Field>
          <IconButton icon="close" variant="ghost" label={`Tirar ${s.nome}`} onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button type="button" className={styles.addSmall} onClick={() => onChange([...value, { id: newId(), nome: "Novo encaixe", capacidade: 1 }])}>
        + encaixe
      </button>
    </div>
  );
}

