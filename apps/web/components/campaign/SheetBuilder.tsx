"use client";

import { Button, Icon, IconButton, Menu, Modal, cx, toast, type IconName } from "@fellowship/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { BlockSheetView } from "@/components/sheet/BlockSheetView";
import { Section } from "@/components/sheet/fields";
import { saveTemplateAction } from "@/lib/app/campaign-actions";
import {
  BLOCK_KINDS,
  PRESETS,
  emptyBlockSheet,
  keyOf,
  uid,
  type BlockConfig,
  type BlockKind,
  type BlockSheet,
  type FieldDef,
  type FieldType,
  type SheetBlock,
  type ResourceDef,
  type ListItemDef,
  type AttributeDef,
} from "@/lib/sheets/blocks";
import { DEFAULT_SLOTS, type BodySlot } from "@/lib/sheets/equipment";
import { campaignAppHref } from "@/lib/routes";
import styles from "./SheetBuilder.module.sass";

const FIELD_TYPES: Array<[FieldType, string]> = [
  ["texto", "Texto"],
  ["numero", "Número"],
  ["formula", "Fórmula (calculada)"],
  ["rolagem", "Rolagem (com dado)"],
  ["opcoes", "Lista de opções"],
  ["marcador", "Sim / não"],
];

/** Bloco novo, já com um exemplo dentro (para não começar vazio). */
function newBlock(kind: BlockKind): SheetBlock {
  const id = uid();
  const titulo = BLOCK_KINDS[kind].nome;
  switch (kind) {
    case "campos":
      return { id, kind, titulo: "Personagem", campos: [{ id: uid(), key: "nivel", label: "Nível", tipo: "numero" }] };
    case "recursos":
      return { id, kind, titulo: "Recursos", recursos: [{ id: uid(), key: "vida", label: "Vida", cor: "#e5534b" }] };
    case "atributos":
      return { id, kind, titulo: "Atributos", bonus: false, teste: "1d20 + {total}", atributos: [{ id: "forca", key: "forca", nome: "Força" }] };
    case "lista":
      return { id, kind, titulo: "Perícias", formula: "1d20 + {total} + {marcado} * 2", marcador: { rotulo: "Treinado", niveis: 1 }, itens: [{ id: uid(), key: "atletismo", nome: "Atletismo" }] };
    case "colecao":
      return { id, kind, titulo: "Habilidades", item: "Habilidade", campos: [{ id: uid(), key: "nome", label: "Nome", tipo: "texto" }, { id: uid(), key: "descricao", label: "Descrição", tipo: "texto" }] };
    case "texto":
      return { id, kind, titulo: "História" };
    case "inventario":
      return { id, kind, titulo: "Inventário", dinheiro: "Dinheiro" };
    default:
      return { id, kind, titulo } as SheetBlock;
  }
}

/** Variáveis que as fórmulas deste modelo podem usar, com de onde vêm. */
function variablesOf(config: BlockConfig) {
  const out: Array<{ v: string; de: string }> = [];
  for (const b of config.blocos) {
    if (b.kind === "campos") for (const f of b.campos) if (f.tipo === "numero" || f.tipo === "formula" || f.tipo === "marcador") out.push({ v: f.key, de: f.label });
    if (b.kind === "atributos")
      for (const a of b.atributos) {
        out.push({ v: a.key, de: `${a.nome} (total)` });
        if (b.mod) out.push({ v: `${a.key}mod`, de: `${a.nome} (modificador)` });
      }
    if (b.kind === "recursos")
      for (const r of b.recursos) {
        out.push({ v: r.key, de: `${r.label} atual` });
        out.push({ v: `${r.key}max`, de: `${r.label} máximo` });
      }
    if (b.kind === "lista") for (const it of b.itens) out.push({ v: it.key, de: `${it.nome} (valor fixo)` });
  }
  return out;
}

/**
 * Editor da ficha em blocos: à esquerda os blocos (acrescentar, ordenar, configurar); à direita a ficha como fica,
 * com um personagem de teste (dá para preencher e rolar de mentira) e "ver como jogador".
 */
export function SheetBuilder({ spaceId, campaignId, initial, automation }: { spaceId: string; campaignId: string; initial: { id: string | null; name: string; config: BlockConfig }; automation: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [config, setConfig] = useState<BlockConfig>(initial.config);
  const [open, setOpen] = useState<string | null>(initial.config.blocos[0]?.id ?? null);
  const [sample, setSample] = useState<BlockSheet>(emptyBlockSheet);
  const [asPlayer, setAsPlayer] = useState(false);
  const [auto, setAuto] = useState(automation);
  const [restart, setRestart] = useState(false);
  const [pending, start] = useTransition();
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const vars = useMemo(() => variablesOf(config), [config]);

  const setBlock = (id: string, b: SheetBlock) => setConfig({ ...config, blocos: config.blocos.map((x) => (x.id === id ? b : x)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= config.blocos.length) return;
    const blocos = [...config.blocos];
    [blocos[i], blocos[j]] = [blocos[j]!, blocos[i]!];
    setConfig({ ...config, blocos });
  };
  const add = (kind: BlockKind) => {
    const b = newBlock(kind);
    setConfig({ ...config, blocos: [...config.blocos, b], slots: kind === "corpo" && !config.slots.length ? DEFAULT_SLOTS.map((s) => ({ ...s })) : config.slots });
    setOpen(b.id);
  };

  function save() {
    start(async () => {
      const r = await saveTemplateAction(spaceId, campaignId, { id: initial.id, name, base: "blocos", config: config as unknown as Record<string, unknown> });
      if (r.error) return void toast.error(r.error);
      toast.success("Ficha salva", "Já é a ficha desta campanha. As fichas antigas foram convertidas (o original fica guardado).");
      router.push(campaignAppHref(spaceId, campaignId, "ajustes"));
      router.refresh();
    });
  }

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href={campaignAppHref(spaceId, campaignId, "ajustes")} className={styles.back}>
          <Icon name="back" size={16} /> Ajustes
        </Link>
        <input className={styles.name} value={name} maxLength={60} aria-label="Nome do modelo de ficha" onChange={(e) => setName(e.target.value)} />
        <Button variant="ghost" icon="layers" onClick={() => setRestart(true)}>
          Começar de outro modelo
        </Button>
        <Button variant="primary" icon="check" loading={pending} loadingLabel="Salvando…" onClick={save}>
          {initial.id ? "Salvar" : "Salvar e usar na campanha"}
        </Button>
      </header>

      <div className={styles.split}>
        <section className={styles.editor} aria-label="Blocos da ficha">
          {config.blocos.length === 0 && (
            <div className={styles.blank}>
              <Icon name="sheet" size={28} />
              <p>Ficha em branco. Acrescente blocos: vida, atributos, o que o seu sistema tiver.</p>
            </div>
          )}
          <ol className={styles.blocks}>
            {config.blocos.map((b, i) => (
              <li key={b.id} className={styles.block} data-open={open === b.id ? "" : undefined}>
                <div className={styles.blockHead}>
                  <button type="button" className={styles.blockToggle} aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>
                    <Icon name={BLOCK_KINDS[b.kind].icon as IconName} size={16} />
                    <span className={styles.blockTitle}>{b.titulo || BLOCK_KINDS[b.kind].nome}</span>
                    <span className={styles.blockKind}>{BLOCK_KINDS[b.kind].nome}</span>
                  </button>
                  <IconButton icon="chevronDown" variant="ghost" className={styles.up} label="Subir" disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconButton icon="chevronDown" variant="ghost" label="Descer" disabled={i === config.blocos.length - 1} onClick={() => move(i, 1)} />
                  <Menu.Root>
                    <Menu.Trigger render={<IconButton icon="more" variant="ghost" label="Mais" />} />
                    <Menu.Popup align="end">
                      <Menu.Item icon="copy" onClick={() => setConfig({ ...config, blocos: [...config.blocos.slice(0, i + 1), { ...structuredClone(b), id: uid() }, ...config.blocos.slice(i + 1)] })}>
                        Duplicar
                      </Menu.Item>
                      <Menu.Item icon="trash" tone="danger" onClick={() => setConfig({ ...config, blocos: config.blocos.filter((x) => x.id !== b.id) })}>
                        Tirar o bloco
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Root>
                </div>
                {open === b.id && (
                  <div className={styles.blockBody}>
                    <BlockEditor block={b} set={(nb) => setBlock(b.id, nb)} config={config} setSlots={(slots) => setConfig({ ...config, slots })} />
                  </div>
                )}
              </li>
            ))}
          </ol>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button icon="plus" className={styles.addBlock}>
                  Acrescentar bloco
                </Button>
              }
            />
            <Menu.Popup>
              {(Object.keys(BLOCK_KINDS) as BlockKind[]).map((k) => (
                <Menu.Item key={k} icon={BLOCK_KINDS[k].icon as IconName} hint={BLOCK_KINDS[k].descricao} onClick={() => add(k)}>
                  {BLOCK_KINDS[k].nome}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Root>

          {vars.length > 0 && (
            <details className={styles.vars} open>
              <summary>Variáveis para as fórmulas</summary>
              <p className={styles.help}>
                Use entre chaves: <code>{"{nivel} * 100"}</code>, <code>{"1d20 + {forca}"}</code>, <code>{"floor(({valor} - 10) / 2)"}</code>. Tem também <code>floor</code>, <code>ceil</code>, <code>round</code>, <code>min</code>, <code>max</code>.
              </p>
              <ul>
                {vars.map((v) => (
                  <li key={v.v}>
                    <code>{`{${v.v}}`}</code> {v.de}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className={styles.preview} aria-label="Como a ficha fica">
          <div className={styles.previewBar}>
            <strong>Como fica</strong>
            <label className={styles.toggle}>
              <input type="checkbox" checked={asPlayer} onChange={(e) => setAsPlayer(e.target.checked)} /> Ver como jogador
            </label>
            <label className={styles.toggle} title="Na campanha, o interruptor fica em Ajustes">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Automático
            </label>
            <Button variant="ghost" onClick={() => setSample(emptyBlockSheet())}>
              Limpar teste
            </Button>
          </div>
          {lastRoll && <p className={styles.rollNote}>Rolaria na mesa: <code>{lastRoll}</code></p>}
          <div className={styles.previewSheet}>
            <BlockSheetView
              config={config}
              sheet={sample}
              set={setSample}
              readOnly={false}
              isMaster={!asPlayer}
              automation={auto}
              roll={(f, l) => setLastRoll(`${l}: ${f}`)}
              slot={(kind, block) => <Placeholder title={block.titulo} kind={kind} />}
            />
          </div>
        </section>
      </div>

      {restart && (
        <Modal open size="lg" onOpenChange={(o) => !o && setRestart(false)} title="Começar de outro modelo" description="Troca os blocos pelos do modelo escolhido (o nome continua). Dá para mexer em tudo depois.">
          <div className={styles.presets}>
            {Object.entries(PRESETS).map(([k, p]) => (
              <button
                key={k}
                type="button"
                className={styles.preset}
                onClick={() => {
                  const c = p.make();
                  setConfig(c);
                  setOpen(c.blocos[0]?.id ?? null);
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

function Placeholder({ title, kind }: { title: string; kind: string }) {
  const text: Record<string, string> = {
    inventario: "Os itens do personagem (do compêndio ou avulsos), com equipar e atacar.",
    corpo: "Os encaixes do corpo, com o que está equipado em cada um.",
    armas: "As armas do inventário, com o botão de atacar.",
    notas: "Notas de texto, imagens e gravações de voz.",
  };
  return (
    <Section title={title}>
      <p className={styles.help}>{text[kind]}</p>
    </Section>
  );
}

// ─────────────────────────────── Editores de cada bloco ───────────────────────────────

function Row({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}

function Text({ label, value, onChange, placeholder, mono, small }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean; small?: boolean }) {
  return (
    <label className={cx(styles.field, small && styles.small)}>
      <span>{label}</span>
      <input className={cx(styles.input, mono && styles.mono)} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function PlayerEdits({ value, onChange, label = "Jogador edita" }: { value: boolean | undefined; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className={styles.toggle} title="Desligado: o jogador só lê (você preenche)">
      <input type="checkbox" checked={value !== false} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

/** Lista de itens editável com acrescentar, tirar e reordenar (campos, recursos, atributos, itens da lista). */
function ItemList<T extends { id: string }>({ items, set, render, make, addLabel }: { items: T[]; set: (v: T[]) => void; render: (it: T, upd: (p: Partial<T>) => void) => ReactNode; make: () => T; addLabel: string }) {
  return (
    <div className={styles.items}>
      {items.map((it, i) => (
        <div key={it.id} className={styles.item}>
          <div className={styles.itemBody}>{render(it, (p) => set(items.map((x) => (x.id === it.id ? { ...x, ...p } : x))))}</div>
          <div className={styles.itemTools}>
            <IconButton icon="chevronDown" variant="ghost" className={styles.up} label="Subir" disabled={i === 0} onClick={() => set(items.map((x, j) => (j === i - 1 ? it : j === i ? items[i - 1]! : x)))} />
            <IconButton icon="close" variant="ghost" label="Tirar" onClick={() => set(items.filter((x) => x.id !== it.id))} />
          </div>
        </div>
      ))}
      <button type="button" className={styles.addItem} onClick={() => set([...items, make()])}>
        <Icon name="plus" size={14} /> {addLabel}
      </button>
    </div>
  );
}

/** Variável que segue o rótulo enquanto a pessoa não a escreveu à mão. */
const relabel = <T extends { key: string }>(it: T, oldLabel: string, label: string): Partial<T> => (it.key === keyOf(oldLabel) ? ({ key: keyOf(label) } as Partial<T>) : {});

function FieldsEditor({ campos, set }: { campos: FieldDef[]; set: (c: FieldDef[]) => void }) {
  return (
    <ItemList<FieldDef>
      items={campos}
      set={set}
      addLabel="campo"
      make={() => ({ id: uid(), key: `campo${campos.length + 1}`, label: `Campo ${campos.length + 1}`, tipo: "texto" })}
      render={(f, upd) => (
        <>
          <Row>
            <Text label="Rótulo" value={f.label} onChange={(label) => upd({ label, ...relabel(f, f.label, label) })} />
            <label className={styles.field}>
              <span>Tipo</span>
              <select className={styles.input} value={f.tipo} onChange={(e) => upd({ tipo: e.target.value as FieldType })}>
                {FIELD_TYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <Text small mono label="Variável" value={f.key} onChange={(key) => upd({ key: keyOf(key) })} />
            <PlayerEdits value={f.jogadorEdita} onChange={(jogadorEdita) => upd({ jogadorEdita })} label="Jogador edita" />
          </Row>
          {(f.tipo === "formula" || f.tipo === "rolagem") && (
            <Text
              mono
              label={f.tipo === "formula" ? "Fórmula" : "Rolagem (vazio: cada ficha escreve a sua)"}
              value={f.formula ?? ""}
              placeholder={f.tipo === "formula" ? "2 + floor(({nivel} - 1) / 4)" : "1d20 + {destreza}"}
              onChange={(formula) => upd({ formula })}
            />
          )}
          {f.tipo === "opcoes" && <Text label="Opções (separadas por vírgula)" value={(f.opcoes ?? []).join(", ")} placeholder="Leal, Neutro, Caótico" onChange={(v) => upd({ opcoes: v.split(",").map((x) => x.trim()).filter(Boolean) })} />}
        </>
      )}
    />
  );
}

function BlockEditor({ block: b, set, config, setSlots }: { block: SheetBlock; set: (b: SheetBlock) => void; config: BlockConfig; setSlots: (s: BodySlot[]) => void }) {
  const attrs = config.blocos.flatMap((x) => (x.kind === "atributos" ? x.atributos : []));
  return (
    <>
      <Row>
        <Text label="Título do bloco" value={b.titulo} onChange={(titulo) => set({ ...b, titulo })} />
        <PlayerEdits value={b.jogadorEdita} onChange={(jogadorEdita) => set({ ...b, jogadorEdita })} label="Jogador edita o bloco" />
      </Row>
      {b.kind === "campos" && <FieldsEditor campos={b.campos} set={(campos) => set({ ...b, campos })} />}
      {b.kind === "recursos" && (
        <ItemList<ResourceDef>
          items={b.recursos}
          set={(recursos) => set({ ...b, recursos })}
          addLabel="recurso"
          make={() => ({ id: uid(), key: `recurso${b.recursos.length + 1}`, label: "Recurso", cor: "#5b8def" })}
          render={(r, upd) => (
            <Row>
              <Text label="Nome" value={r.label} onChange={(label) => upd({ label, ...relabel(r, r.label, label) })} />
              <label className={cx(styles.field, styles.tiny)}>
                <span>Cor</span>
                <input type="color" className={styles.color} value={r.cor} onChange={(e) => upd({ cor: e.target.value })} />
              </label>
              <Text mono label="Máximo (vazio: cada ficha escreve)" value={r.max ?? ""} placeholder="50 + {resistencia} * 10" onChange={(max) => upd({ max })} />
              <Text small mono label="Variável" value={r.key} onChange={(key) => upd({ key: keyOf(key) })} />
            </Row>
          )}
        />
      )}
      {b.kind === "atributos" && (
        <>
          <Row>
            <Text mono label="Teste (ao tocar no dado)" value={b.teste} placeholder="1d20 + {total}" onChange={(teste) => set({ ...b, teste })} />
            <Text mono label="Modificador (vazio: sem)" value={b.mod ?? ""} placeholder="floor(({valor} - 10) / 2)" onChange={(mod) => set({ ...b, mod })} />
          </Row>
          <p className={styles.help}>
            No teste: <code>{"{total}"}</code> é o atributo com os bônus, <code>{"{mod}"}</code> o modificador. No modificador, <code>{"{valor}"}</code> é o total.
          </p>
          <Row>
            <label className={styles.toggle}>
              <input type="checkbox" checked={b.bonus} onChange={(e) => set({ ...b, bonus: e.target.checked })} /> Coluna de bônus à mão
            </label>
            <label className={cx(styles.field, styles.tiny)}>
              <span>Inicial</span>
              <input className={styles.input} type="number" value={b.padrao ?? 0} onChange={(e) => set({ ...b, padrao: Number(e.target.value) || 0 })} />
            </label>
          </Row>
          <ItemList<AttributeDef>
            items={b.atributos}
            set={(atributos) => set({ ...b, atributos })}
            addLabel="atributo"
            make={() => ({ id: uid(), key: `atributo${b.atributos.length + 1}`, nome: "Atributo", grupo: b.atributos.at(-1)?.grupo })}
            render={(a, upd) => (
              <Row>
                <Text label="Nome" value={a.nome} onChange={(nome) => upd({ nome, ...relabel(a, a.nome, nome) })} />
                <Text label="Grupo (opcional)" value={a.grupo ?? ""} placeholder="Físicos" onChange={(grupo) => upd({ grupo: grupo || undefined })} />
                <Text small mono label="Variável" value={a.key} onChange={(key) => upd({ key: keyOf(key) })} />
              </Row>
            )}
          />
        </>
      )}
      {b.kind === "lista" && (
        <>
          <Text mono label="Rolagem de cada item" value={b.formula} placeholder="1d20 + {mod} + {marcado} * {proficiencia}" onChange={(formula) => set({ ...b, formula })} />
          <p className={styles.help}>
            <code>{"{total}"}</code> e <code>{"{mod}"}</code> vêm do atributo ligado; <code>{"{marcado}"}</code> é 0, 1 ou 2 (a marcação); <code>{"{bonus}"}</code>, um bônus à mão.
          </p>
          <Row>
            <Text label="Marcação (vazio: sem)" value={b.marcador?.rotulo ?? ""} placeholder="Proficiente" onChange={(rotulo) => set({ ...b, marcador: rotulo ? { rotulo, niveis: b.marcador?.niveis ?? 1 } : undefined })} />
            {b.marcador && (
              <label className={styles.field}>
                <span>Níveis</span>
                <select className={styles.input} value={b.marcador.niveis} onChange={(e) => set({ ...b, marcador: { ...b.marcador!, niveis: Number(e.target.value) } })}>
                  <option value={1}>Sim / não</option>
                  <option value={2}>Dois níveis (ex.: especialista)</option>
                </select>
              </label>
            )}
          </Row>
          <ItemList<ListItemDef>
            items={b.itens}
            set={(itens) => set({ ...b, itens })}
            addLabel="item"
            make={() => ({ id: uid(), key: `item${b.itens.length + 1}`, nome: "Item" })}
            render={(it, upd) => (
              <Row>
                <Text label="Nome" value={it.nome} onChange={(nome) => upd({ nome, ...relabel(it, it.nome, nome) })} />
                <label className={styles.field}>
                  <span>Atributo</span>
                  <select className={styles.input} value={it.atributo ?? ""} onChange={(e) => upd({ atributo: e.target.value || undefined })}>
                    <option value="">Nenhum</option>
                    {attrs.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </Row>
            )}
          />
        </>
      )}
      {b.kind === "colecao" && (
        <>
          <Text label="Nome de uma entrada (para o botão +)" value={b.item} placeholder="Habilidade" onChange={(item) => set({ ...b, item })} />
          <p className={styles.help}>Campos de cada entrada; o primeiro é o título. Rolagem dentro da entrada enxerga os números dela pela variável.</p>
          <FieldsEditor campos={b.campos} set={(campos) => set({ ...b, campos })} />
        </>
      )}
      {b.kind === "texto" && <Text label="Texto de exemplo (quando vazio)" value={b.placeholder ?? ""} onChange={(placeholder) => set({ ...b, placeholder })} />}
      {b.kind === "inventario" && <Text label="Dinheiro (vazio: sem)" value={b.dinheiro ?? ""} placeholder="Peças de ouro" onChange={(dinheiro) => set({ ...b, dinheiro: dinheiro || undefined })} />}
      {b.kind === "corpo" && (
        <>
          <p className={styles.help}>Encaixes e quantos itens cabem em cada um. Passar do limite pede para trocar; só o mestre abre exceção.</p>
          <div className={styles.slotPresets}>
            <Button
              variant="ghost"
              onClick={() =>
                setSlots([
                  { id: "cabeca", nome: "Cabeça", capacidade: 1 },
                  { id: "peito", nome: "Peito", capacidade: 1 },
                  { id: "maos", nome: "Mãos", capacidade: 2 },
                  { id: "pernas", nome: "Pernas", capacidade: 1 },
                  { id: "pes", nome: "Pés", capacidade: 1 },
                ])
              }
            >
              Simples
            </Button>
            <Button variant="ghost" onClick={() => setSlots(DEFAULT_SLOTS.map((s) => ({ ...s })))}>
              Detalhado
            </Button>
          </div>
          <ItemList
            items={config.slots}
            set={setSlots}
            addLabel="encaixe"
            make={() => ({ id: uid(), nome: "Encaixe", capacidade: 1 })}
            render={(s, upd) => (
              <Row>
                <Text label="Encaixe" value={s.nome} onChange={(nome) => upd({ nome })} />
                <label className={cx(styles.field, styles.tiny)}>
                  <span>Cabem</span>
                  <input className={styles.input} type="number" min={1} max={20} value={s.capacidade} onChange={(e) => upd({ capacidade: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
                </label>
              </Row>
            )}
          />
        </>
      )}
      {(b.kind === "armas" || b.kind === "notas") && <p className={styles.help}>{BLOCK_KINDS[b.kind].descricao} Não precisa configurar.</p>}
    </>
  );
}
