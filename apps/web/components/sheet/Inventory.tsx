"use client";

import type { CompendiumEntry } from "@fellowship/db";
import { Button, Icon, IconButton, Modal, type IconName } from "@fellowship/ui";
import { useEffect, useState } from "react";
import { describeEffect, type Effect } from "@/components/compendium/effects";
import { kindInfo } from "@/lib/compendium";
import { rollAttack, type InventoryItem } from "@/lib/sheets/inventory";
import { getBrowserClient } from "@/lib/supabase/client";
import { Section } from "./fields";
import styles from "./Sheet.module.sass";

/**
 * Inventário ligado ao compêndio: equipar liga os bônus dos efeitos (somados nos atributos, com a origem ao
 * passar o mouse); armas têm "Atacar", que rola o dano, os danos extras e os gatilhos ao acertar.
 */
export function Inventory({
  items,
  onChange,
  readOnly,
  spaceId,
  roll,
}: {
  items: InventoryItem[];
  onChange: (items: InventoryItem[]) => void;
  readOnly: boolean;
  spaceId: string;
  roll?: (formula: string, label: string) => Promise<number | null>;
}) {
  const [adding, setAdding] = useState(false);
  const [manual, setManual] = useState("");
  const upd = (id: string, p: Partial<InventoryItem>) => onChange(items.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <Section title="Inventário" actions={!readOnly && <IconButton icon="plus" label="Adicionar do compêndio" variant="ghost" onClick={() => setAdding(true)} />}>
      {items.length === 0 && <p className={styles.empty}>Nada ainda. Adicione do compêndio para os bônus e o dano entrarem sozinhos.</p>}
      <ul className={styles.inventory}>
        {items.map((it) => (
          <li key={it.id} className={styles.invItem} data-equipped={it.equipado ? "" : undefined}>
            <label className={styles.invEquip} title={it.equipado ? "Equipado (os bônus valem)" : "Equipar"}>
              <input type="checkbox" checked={it.equipado} disabled={readOnly} onChange={(e) => upd(it.id, { equipado: e.target.checked })} aria-label={`Equipar ${it.nome}`} />
            </label>
            <span className={styles.invBody}>
              <span className={styles.invName}>
                <Icon name={kindIcon(it.kind)} size={14} />
                {it.nome}
                {it.numero ? <span className={styles.invNumber}>nº{it.numero}</span> : null}
                {it.qtd > 1 && <span className={styles.invNumber}>×{it.qtd}</span>}
              </span>
              {(it.dano || it.efeitos.length > 0) && (
                <span className={styles.invEffects}>
                  {[it.dano && `Dano ${it.dano}${it.tipoDano ? ` ${it.tipoDano}` : ""}`, ...it.efeitos.map(describeEffect)].filter(Boolean).join(" · ")}
                </span>
              )}
            </span>
            {it.dano && roll && (
              <Button variant="mesa" icon="sword" onClick={() => void rollAttack(it, items, roll)}>
                Atacar
              </Button>
            )}
            {!readOnly && (
              <>
                <input className={`${styles.input} ${styles.number}`} type="number" min={1} value={it.qtd} aria-label={`Quantidade de ${it.nome}`} onChange={(e) => upd(it.id, { qtd: Math.max(1, Number(e.target.value)) })} />
                <IconButton icon="close" variant="ghost" label={`Tirar ${it.nome}`} onClick={() => onChange(items.filter((x) => x.id !== it.id))} />
              </>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <form
          className={styles.listRow}
          onSubmit={(e) => {
            e.preventDefault();
            if (!manual.trim()) return;
            onChange([...items, { id: crypto.randomUUID(), nome: manual.trim(), kind: "item", equipado: false, qtd: 1, efeitos: [] }]);
            setManual("");
          }}
        >
          <input className={styles.input} value={manual} placeholder="Item avulso (sem efeitos)" aria-label="Item avulso" onChange={(e) => setManual(e.target.value)} />
          <IconButton type="submit" icon="plus" label="Adicionar item avulso" />
        </form>
      )}
      {adding && <AddFromCompendium spaceId={spaceId} onClose={() => setAdding(false)} onPick={(it) => onChange([...items, it])} />}
    </Section>
  );
}

const kindIcon = (k: string): IconName => {
  try {
    return kindInfo(k as CompendiumEntry["kind"]).icon;
  } catch {
    return "box";
  }
};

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
      <input className={styles.input} autoFocus value={q} placeholder="Nome ou nº" aria-label="Buscar" onChange={(e) => setQ(e.target.value)} />
      {entries === null ? (
        <p className={styles.empty}>Carregando…</p>
      ) : list.length === 0 ? (
        <p className={styles.empty}>Nada encontrado. Peça ao mestre para revelar no compêndio.</p>
      ) : (
        <ul className={styles.inventory}>
          {list.map((e) => (
            <li key={e.id} className={styles.invItem}>
              <span className={styles.invBody}>
                <span className={styles.invName}>
                  <Icon name={kindIcon(e.kind)} size={14} />
                  {e.name}
                  <span className={styles.invNumber}>nº{e.number}</span>
                </span>
                <span className={styles.invEffects}>{e.summary}</span>
              </span>
              <Button
                onClick={() => {
                  const d = e.data as { dano?: string; tipoDano?: string; efeitos?: Effect[] };
                  onPick({ id: crypto.randomUUID(), entryId: e.id, numero: e.number, nome: e.name, kind: e.kind, equipado: e.kind === "arma" || e.kind === "armadura", qtd: 1, dano: d.dano, tipoDano: d.tipoDano, efeitos: d.efeitos ?? [] });
                  onClose();
                }}
              >
                Adicionar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
