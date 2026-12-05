"use client";

import type { CompendiumEntry } from "@fellowship/db";
import { Button, Icon, IconButton, Menu, Modal, cx, type IconName } from "@fellowship/ui";
import { useEffect, useState, type ReactNode } from "react";
import { describeEffect, type Effect } from "@/components/compendium/effects";
import { kindInfo } from "@/lib/compendium";
import { applyEquip, planEquip, slotUsage, slotsOf, suggestedSlot, unequip, TWO_HANDS, type BodySlot } from "@/lib/sheets/equipment";
import { normKey } from "@/lib/sheets/formula";
import { rollAttack, type InventoryItem } from "@/lib/sheets/inventory";
import { getBrowserClient } from "@/lib/supabase/client";
import { Section } from "./fields";
import styles from "./Inventory.module.sass";

type Roll = (formula: string, label: string) => Promise<number | null>;

export const kindIcon = (k: string): IconName => {
  try {
    return kindInfo(k as CompendiumEntry["kind"]).icon;
  } catch {
    return "box";
  }
};

const slotLabel = (slotId: string | undefined, slots: BodySlot[]) =>
  slotId === TWO_HANDS ? "Duas mãos" : (slots.find((s) => s.id === slotId)?.nome ?? (slotId ? "Equipado" : ""));

const meta = (it: InventoryItem) => [it.dano && `Dano ${it.dano}${it.tipoDano ? ` ${it.tipoDano}` : ""}`, ...it.efeitos.map(describeEffect)].filter(Boolean).join(" · ");

/**
 * Equipar com encaixes: pergunta o encaixe quando o item não diz, avisa se está cheio (trocar tira quem está lá) e
 * deixa o mestre passar do limite (fica marcado como exceção). Devolve `request` e o diálogo para pôr na tela.
 */
export function useEquip(items: InventoryItem[], onChange: (items: InventoryItem[]) => void, slots: BodySlot[], isMaster: boolean) {
  const [picking, setPicking] = useState<InventoryItem | null>(null);
  const [conflict, setConflict] = useState<{ item: InventoryItem; slotId: string; names: string[]; out: InventoryItem[] } | null>(null);

  function tryEquip(item: InventoryItem, slotId: string | null) {
    const plan = planEquip(items, item, slotId, slots);
    if (plan.ok) return onChange(applyEquip(items, item.id, slotId));
    setConflict({ item, slotId: slotId!, names: plan.slotNames, out: plan.conflicts });
  }

  function request(item: InventoryItem, slotId?: string | null) {
    if (item.equipado) return onChange(unequip(items, item.id));
    const target = slotId !== undefined ? slotId : suggestedSlot(item, slots);
    if (target === null && slotId === undefined) return setPicking(item);
    tryEquip(item, target);
  }

  const dialog = (
    <>
      {picking && (
        <Modal open onOpenChange={(o) => !o && setPicking(null)} title={`Equipar ${picking.nome}`} description="Onde vai no corpo? (No compêndio, o campo “Encaixe no corpo” faz isso sozinho.)">
          <div className={styles.slotPicker}>
            {slots.map((s) => {
              const n = slotUsage(items, s.id, picking.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={styles.slotOption}
                  onClick={() => {
                    setPicking(null);
                    tryEquip(picking, s.id);
                  }}
                >
                  <span>{s.nome}</span>
                  <span className={styles.usage} data-full={n >= s.capacidade ? "" : undefined}>
                    {n}/{s.capacidade}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              className={cx(styles.slotOption, styles.slotNone)}
              onClick={() => {
                setPicking(null);
                tryEquip(picking, null);
              }}
            >
              Sem encaixe (só deixar equipado)
            </button>
          </div>
        </Modal>
      )}
      {conflict && (
        <Modal open onOpenChange={(o) => !o && setConflict(null)} title={`${conflict.names.join(" e ")}: sem espaço`} description={`Para equipar ${conflict.item.nome}, ${conflict.out.map((x) => x.nome).join(" e ")} ${conflict.out.length > 1 ? "saem" : "sai"} do encaixe (continua no inventário).`}>
          <div className={styles.dialogActions}>
            {isMaster && (
              <Button
                variant="ghost"
                title="Regra é regra, mas o mestre pode abrir exceção (fica marcada no item)"
                onClick={() => {
                  onChange(applyEquip(items, conflict.item.id, conflict.slotId, { exception: true }));
                  setConflict(null);
                }}
              >
                Equipar mesmo assim (exceção)
              </Button>
            )}
            <Button variant="ghost" onClick={() => setConflict(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                onChange(applyEquip(items, conflict.item.id, conflict.slotId, { swap: conflict.out }));
                setConflict(null);
              }}
            >
              Trocar
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
  return { request, dialog };
}

type Equip = ReturnType<typeof useEquip>["request"];

/** Uma linha de item: ícone, nome e efeitos; à direita atacar, onde está equipado e o menu. */
function ItemRow({ it, items, slots, onChange, readOnly, roll, equip }: { it: InventoryItem; items: InventoryItem[]; slots: BodySlot[]; onChange: (items: InventoryItem[]) => void; readOnly: boolean; roll?: Roll; equip: Equip }) {
  const info = meta(it);
  const where = it.equipado ? slotLabel(it.slot, slots) : "";
  const upd = (p: Partial<InventoryItem>) => onChange(items.map((x) => (x.id === it.id ? { ...x, ...p } : x)));
  return (
    <li className={styles.item} data-equipped={it.equipado ? "" : undefined}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={kindIcon(it.kind)} size={16} />
      </span>
      <span className={styles.main}>
        <span className={styles.name}>
          <span className={styles.nameText}>{it.nome}</span>
          {it.qtd > 1 && <span className={styles.qty}>×{it.qtd}</span>}
          {it.numero ? <span className={styles.num}>nº{it.numero}</span> : null}
        </span>
        {info && <span className={styles.meta}>{info}</span>}
      </span>
      <span className={styles.actions}>
        {it.dano && roll && (
          <Button variant="mesa" icon="sword" className={styles.attack} onClick={() => void rollAttack(it, items, roll)}>
            Atacar
          </Button>
        )}
        {it.equipado ? (
          <button type="button" className={styles.worn} disabled={readOnly} title={readOnly ? where : "Desequipar"} onClick={() => equip(it)}>
            <Icon name="check" size={14} />
            {where}
            {it.excecao && (
              <span className={styles.exception} title="Exceção do mestre (passou do limite do encaixe)">
                !
              </span>
            )}
          </button>
        ) : (
          !readOnly && (
            <Button variant="ghost" className={styles.equip} onClick={() => equip(it)}>
              Equipar
            </Button>
          )
        )}
        {!readOnly && (
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="more" variant="ghost" label={`Opções de ${it.nome}`} />} />
            <Menu.Popup align="end">
              {!it.equipado && (
                <Menu.Group label="Equipar em">
                  {slots.map((s) => (
                    <Menu.Item key={s.id} onClick={() => equip(it, s.id)}>
                      {s.nome} ({slotUsage(items, s.id, it.id)}/{s.capacidade})
                    </Menu.Item>
                  ))}
                </Menu.Group>
              )}
              <Menu.Separator />
              <Menu.Item icon="plus" onClick={() => upd({ qtd: it.qtd + 1 })}>
                Mais um ({it.qtd + 1})
              </Menu.Item>
              {it.qtd > 1 && (
                <Menu.Item icon="minus" onClick={() => upd({ qtd: it.qtd - 1 })}>
                  Menos um ({it.qtd - 1})
                </Menu.Item>
              )}
              <Menu.Separator />
              <Menu.Item icon="trash" tone="danger" onClick={() => onChange(items.filter((x) => x.id !== it.id))}>
                Tirar do inventário
              </Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        )}
      </span>
    </li>
  );
}

/**
 * Inventário (é também a mochila): itens do compêndio (com efeitos e dano) ou avulsos. Equipar põe o item num
 * encaixe do corpo; os bônus dos efeitos somam nos atributos.
 */
export function Inventory({
  items,
  onChange,
  readOnly,
  spaceId,
  roll,
  slots,
  equip,
  money,
}: {
  items: InventoryItem[];
  onChange: (items: InventoryItem[]) => void;
  readOnly: boolean;
  spaceId: string;
  roll?: Roll;
  slots: BodySlot[];
  equip: Equip;
  /** As moedas da campanha (cada uma com a quantidade do personagem), no topo do inventário. */
  money?: { coins: Array<{ id: string; nome: string; sigla: string; value: number }>; onChange: (id: string, v: number) => void };
}) {
  const [adding, setAdding] = useState(false);
  const [manual, setManual] = useState("");
  return (
    <Section title="Inventário" actions={!readOnly && <IconButton icon="plus" label="Adicionar do compêndio" variant="ghost" onClick={() => setAdding(true)} />}>
      {money && money.coins.length > 0 && (
        <div className={styles.coins}>
          {money.coins.map((c) => (
            <label key={c.id} className={styles.money} title={c.nome}>
              <Icon name="coins" size={16} />
              <span>{money.coins.length > 1 ? c.sigla : c.nome}</span>
              <input type="number" value={c.value} readOnly={readOnly} aria-label={c.nome} onChange={(e) => money.onChange(c.id, Number(e.target.value) || 0)} />
            </label>
          ))}
        </div>
      )}
      {items.length === 0 && <p className={styles.empty}>Nada ainda. Adicione do compêndio (o +) para os bônus, o dano e o encaixe entrarem sozinhos.</p>}
      <ul className={styles.list}>
        {items.map((it) => (
          <ItemRow key={it.id} it={it} items={items} slots={slots} onChange={onChange} readOnly={readOnly} roll={roll} equip={equip} />
        ))}
      </ul>
      {!readOnly && (
        <form
          className={styles.addRow}
          onSubmit={(e) => {
            e.preventDefault();
            if (!manual.trim()) return;
            onChange([...items, { id: crypto.randomUUID(), nome: manual.trim(), kind: "item", equipado: false, qtd: 1, efeitos: [] }]);
            setManual("");
          }}
        >
          <input className={styles.addInput} value={manual} placeholder="Item avulso (escreva e Enter)" aria-label="Item avulso" onChange={(e) => setManual(e.target.value)} />
          <IconButton type="submit" icon="plus" variant="ghost" label="Adicionar item avulso" />
        </form>
      )}
      {adding && <AddFromCompendium spaceId={spaceId} onClose={() => setAdding(false)} onPick={(it) => onChange([...items, it])} />}
    </Section>
  );
}

/** Lista curta das armas do inventário (para a seção Armas e artefatos), com atacar e equipar. */
export function WeaponList({ items, slots, onChange, readOnly, roll, equip }: { items: InventoryItem[]; slots: BodySlot[]; onChange: (items: InventoryItem[]) => void; readOnly: boolean; roll?: Roll; equip: Equip }) {
  const weapons = items.filter((x) => x.kind === "arma" || !!x.dano);
  if (!weapons.length) return null;
  return (
    <ul className={styles.list}>
      {weapons.map((it) => (
        <ItemRow key={it.id} it={it} items={items} slots={slots} onChange={onChange} readOnly={readOnly} roll={roll} equip={equip} />
      ))}
    </ul>
  );
}

/**
 * Corpo: cada encaixe com o que está equipado nele e quanto cabe. Tocar num item desequipa; num encaixe livre,
 * escolhe o que equipar ali. Itens escritos à mão em fichas antigas aparecem como anotação do encaixe.
 */
export function BodySection({
  items,
  slots,
  readOnly,
  equip,
  legacy,
  title = "Corpo",
}: {
  items: InventoryItem[];
  slots: BodySlot[];
  readOnly: boolean;
  equip: Equip;
  /** Itens escritos à mão (fichas antigas), por nome do encaixe. */
  legacy?: { slot: string; itens: Array<{ nome: string; efeito: string }> }[];
  title?: string;
}) {
  const loose = items.filter((x) => x.equipado && slotsOf(x.slot).length === 0);
  const legacyFor = (s: BodySlot) => (legacy ?? []).filter((l) => normKey(l.slot) === normKey(s.nome) || normKey(l.slot) === s.id).flatMap((l) => l.itens.filter((i) => i.nome.trim()));
  return (
    <Section title={title}>
      <div className={styles.body}>
        {slots.map((s) => {
          const worn = items.filter((x) => x.equipado && slotsOf(x.slot).includes(s.id));
          const n = slotUsage(items, s.id);
          const old = legacyFor(s);
          const candidates = items.filter((x) => !x.equipado && (suggestedSlot(x, slots) === s.id || (suggestedSlot(x, slots) === TWO_HANDS && slotsOf(TWO_HANDS).includes(s.id)) || !suggestedSlot(x, slots)));
          return (
            <div key={s.id} className={styles.slot} data-full={n >= s.capacidade ? "" : undefined} data-over={n > s.capacidade ? "" : undefined}>
              <span className={styles.slotHead}>
                <span className={styles.slotName}>{s.nome}</span>
                <span className={styles.pips} aria-label={`${n} de ${s.capacidade}`}>
                  {Array.from({ length: Math.max(s.capacidade, n) }, (_, i) => (
                    <span key={i} data-on={i < n ? "" : undefined} data-over={i >= s.capacidade ? "" : undefined} />
                  ))}
                </span>
              </span>
              {worn.map((it) => (
                <button key={it.id} type="button" className={styles.chip} disabled={readOnly} title={readOnly ? meta(it) : `Desequipar ${it.nome}`} onClick={() => equip(it)}>
                  <Icon name={kindIcon(it.kind)} size={14} />
                  <span className={styles.chipText}>{it.nome}</span>
                  {it.excecao && <span className={styles.exception}>!</span>}
                </button>
              ))}
              {old.map((o, i) => (
                <span key={`old${i}`} className={cx(styles.chip, styles.chipOld)} title={o.efeito || "Escrito à mão (ficha antiga)"}>
                  <span className={styles.chipText}>{o.nome}</span>
                </span>
              ))}
              {!readOnly && n < s.capacidade && candidates.length > 0 && (
                <Menu.Root>
                  <Menu.Trigger render={<button type="button" className={styles.slotAdd} aria-label={`Equipar em ${s.nome}`} />}>
                    <Icon name="plus" size={14} /> {worn.length || old.length ? "" : "Equipar"}
                  </Menu.Trigger>
                  <Menu.Popup>
                    {candidates.slice(0, 12).map((it) => (
                      <Menu.Item key={it.id} icon={kindIcon(it.kind)} onClick={() => equip(it, suggestedSlot(it, slots) === TWO_HANDS ? TWO_HANDS : s.id)}>
                        {it.nome}
                      </Menu.Item>
                    ))}
                  </Menu.Popup>
                </Menu.Root>
              )}
              {worn.length === 0 && old.length === 0 && (readOnly || candidates.length === 0) && <span className={styles.slotEmpty}>vazio</span>}
            </div>
          );
        })}
        {loose.length > 0 && (
          <div className={styles.slot}>
            <span className={styles.slotHead}>
              <span className={styles.slotName}>Sem encaixe</span>
            </span>
            {loose.map((it) => (
              <button key={it.id} type="button" className={styles.chip} disabled={readOnly} onClick={() => equip(it)}>
                <Icon name={kindIcon(it.kind)} size={14} />
                <span className={styles.chipText}>{it.nome}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}

function AddFromCompendium({ spaceId, onClose, onPick }: { spaceId: string; onClose: () => void; onPick: (it: InventoryItem) => void }) {
  const [entries, setEntries] = useState<CompendiumEntry[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    void getBrowserClient()
      .from("compendium_entries")
      .select("id, number, kind, name, summary, data, icon, color, image_url")
      .eq("space_id", spaceId)
      .in("kind", ["item", "arma", "armadura", "magia"])
      .order("number")
      .then(({ data }) => setEntries((data ?? []) as unknown as CompendiumEntry[]));
  }, [spaceId]);
  const list = (entries ?? []).filter((e) => !q || String(e.number) === q.replace("&", "") || e.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Adicionar do compêndio" description="Itens, armas, armaduras e magias do Cenário (os que você pode ver).">
      <input className={styles.addInput} autoFocus value={q} placeholder="Nome ou nº" aria-label="Buscar" onChange={(e) => setQ(e.target.value)} />
      {entries === null ? (
        <p className={styles.empty}>Carregando…</p>
      ) : list.length === 0 ? (
        <p className={styles.empty}>Nada encontrado. Peça ao mestre para revelar no compêndio.</p>
      ) : (
        <ul className={styles.list}>
          {list.map((e) => (
            <PickRow key={e.id} entry={e}>
              <Button
                onClick={() => {
                  const d = e.data as { dano?: string; tipoDano?: string; efeitos?: Effect[]; encaixe?: string; ocupa?: number | string };
                  const ocupa = Math.max(1, Math.round(Number(d.ocupa) || 1));
                  onPick({ id: crypto.randomUUID(), entryId: e.id, numero: e.number, nome: e.name, kind: e.kind, equipado: false, qtd: 1, dano: d.dano, tipoDano: d.tipoDano, efeitos: d.efeitos ?? [], encaixe: d.encaixe || undefined, ocupa: ocupa > 1 ? ocupa : undefined });
                  onClose();
                }}
              >
                Adicionar
              </Button>
            </PickRow>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function PickRow({ entry, children }: { entry: CompendiumEntry; children: ReactNode }) {
  return (
    <li className={styles.item}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={kindIcon(entry.kind)} size={16} />
      </span>
      <span className={styles.main}>
        <span className={styles.name}>
          <span className={styles.nameText}>{entry.name}</span>
          <span className={styles.num}>nº{entry.number}</span>
        </span>
        {entry.summary && <span className={styles.meta}>{entry.summary}</span>}
      </span>
      <span className={styles.actions}>{children}</span>
    </li>
  );
}
