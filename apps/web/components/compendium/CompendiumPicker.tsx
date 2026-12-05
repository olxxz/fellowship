"use client";

import type { CompendiumEntry, CompendiumKind } from "@fellowship/db";
import { Button, Icon, Modal, type IconName } from "@fellowship/ui";
import { useEffect, useState } from "react";
import styles from "@/components/sheet/Inventory.module.sass";
import { kindInfo } from "@/lib/compendium";
import { getBrowserClient } from "@/lib/supabase/client";

const iconOf = (k: CompendiumKind): IconName => kindInfo(k)?.icon ?? "box";

/**
 * Escolher uma entrada do compêndio do Cenário (as que a pessoa pode ver), filtrando por nome ou nº. Serve ao
 * inventário (itens, armas…) e às listas da ficha (habilidades, perícias…).
 */
export function CompendiumPicker({
  spaceId,
  kinds,
  title = "Adicionar do compêndio",
  description,
  onClose,
  onPick,
}: {
  spaceId: string;
  kinds: CompendiumKind[];
  title?: string;
  description?: string;
  onClose: () => void;
  onPick: (entry: CompendiumEntry) => void;
}) {
  const [entries, setEntries] = useState<CompendiumEntry[] | null>(null);
  const [q, setQ] = useState("");
  const kindKey = kinds.join(",");
  useEffect(() => {
    let alive = true;
    void getBrowserClient()
      .from("compendium_entries")
      .select("id, number, kind, name, summary, body, data, icon, color, image_url")
      .eq("space_id", spaceId)
      .in("kind", kindKey.split(","))
      .order("number")
      .then(({ data }) => alive && setEntries((data ?? []) as unknown as CompendiumEntry[]));
    return () => {
      alive = false;
    };
  }, [spaceId, kindKey]);
  const needle = q.trim().toLowerCase();
  const list = (entries ?? []).filter((e) => !needle || String(e.number) === needle.replace("&", "") || e.name.toLowerCase().includes(needle));
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={title} description={description}>
      <input className={styles.addInput} autoFocus value={q} placeholder="Nome ou nº" aria-label="Buscar" onChange={(e) => setQ(e.target.value)} />
      {entries === null ? (
        <p className={styles.empty}>Carregando…</p>
      ) : list.length === 0 ? (
        <p className={styles.empty}>{entries.length ? "Nada com esse nome." : "Nada no compêndio ainda (ou o mestre não revelou)."}</p>
      ) : (
        <ul className={styles.list}>
          {list.map((e) => (
            <li key={e.id} className={styles.item}>
              <span className={styles.icon} aria-hidden="true">
                <Icon name={iconOf(e.kind)} size={16} />
              </span>
              <span className={styles.main}>
                <span className={styles.name}>
                  <span className={styles.nameText}>{e.name}</span>
                  <span className={styles.num}>nº{e.number}</span>
                </span>
                {e.summary && <span className={styles.meta}>{e.summary}</span>}
              </span>
              <span className={styles.actions}>
                <Button onClick={() => onPick(e)}>Adicionar</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
