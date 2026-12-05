"use client";

import { Button, IconButton, toast } from "@fellowship/ui";
import type { CompendiumEntry } from "@fellowship/db";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { useAssetIndex } from "@/lib/useAssetIndex";
import { EntryThumb } from "./CompendiumView";
import styles from "./Compendium.module.sass";

interface MemberRow {
  id: string;
  role: string | null;
  character_id: string | null;
  member_entry_id: string | null;
}

const fold = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const errorText = (e: { message?: string } | null, fallback: string) => (e?.message && !/^(JWT|permission)/i.test(e.message) ? e.message : fallback);

/**
 * Membros de um grupo ou facção: personagens das campanhas do Cenário e entradas do compêndio (NPCs, criaturas,
 * outros grupos), cada um com um papel opcional. Quem cuida do compêndio põe, muda o papel e tira.
 */
export function EntryMembers({ entry, all, canEdit, onOpen }: { entry: CompendiumEntry; all: CompendiumEntry[]; canEdit: boolean; onOpen?: (id: string) => void }) {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const assets = useAssetIndex(entry.space_id ?? undefined);
  const characters = useMemo(() => assets.filter((a) => a.type === "personagem"), [assets]);

  const load = useCallback(async () => {
    const { data, error } = await getBrowserClient().from("entry_members").select("id, role, character_id, member_entry_id").eq("entry_id", entry.id).order("created_at");
    if (error) return setRows([]); // sem a tabela ainda: nada
    setRows((data ?? []) as MemberRow[]);
  }, [entry.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primeira leitura (os membros vêm do banco)
    void load();
  }, [load]);

  const memberOf = (r: MemberRow) => {
    if (r.character_id) {
      const c = characters.find((a) => a.id === r.character_id);
      return c ? { name: c.name, sub: c.kind === "pc" ? "Personagem de jogador" : "NPC", thumb: { image_url: c.image, icon: null, color: c.color, kind: "personagem" as const, name: c.name }, open: null } : null;
    }
    const e = all.find((x) => x.id === r.member_entry_id);
    return e ? { name: e.name, sub: `nº${e.number}`, thumb: e, open: e.id } : null;
  };

  // Candidatos: personagens e entradas que ainda não são membros (nem a própria entrada).
  const taken = new Set((rows ?? []).flatMap((r) => [r.character_id, r.member_entry_id]).filter(Boolean) as string[]);
  const q = fold(query.trim());
  const options = q
    ? [
        ...characters.filter((c) => !taken.has(c.id) && fold(c.name).includes(q)).map((c) => ({ kind: "character" as const, id: c.id, name: c.name, sub: c.kind === "pc" ? "Personagem" : "NPC" })),
        ...all
          .filter((e) => e.id !== entry.id && !taken.has(e.id) && ["personagem", "criatura", "grupo", "faccao"].includes(e.kind) && fold(e.name).includes(q))
          .map((e) => ({ kind: "entry" as const, id: e.id, name: e.name, sub: `nº${e.number}` })),
      ].slice(0, 8)
    : [];

  async function add(o: (typeof options)[number]) {
    setBusy(true);
    const { error } = await getBrowserClient().rpc("add_entry_member", {
      p_entry: entry.id,
      p_character: o.kind === "character" ? o.id : null,
      p_member_entry: o.kind === "entry" ? o.id : null,
      p_role: role,
    });
    setBusy(false);
    if (error) return void toast.error(errorText(error, "Não foi possível pôr o membro."));
    setQuery("");
    setRole("");
    void load();
  }

  async function saveRole(r: MemberRow, value: string) {
    if ((r.role ?? "") === value.trim()) return;
    const { error } = await getBrowserClient().rpc("set_entry_member_role", { p_id: r.id, p_role: value });
    if (error) return void toast.error(errorText(error, "Não foi possível mudar o papel."));
    setRows((all) => all?.map((x) => (x.id === r.id ? { ...x, role: value.trim() || null } : x)) ?? null);
  }

  async function remove(r: MemberRow) {
    const { error } = await getBrowserClient().rpc("remove_entry_member", { p_id: r.id });
    if (error) return void toast.error(errorText(error, "Não foi possível tirar."));
    setRows((all) => all?.filter((x) => x.id !== r.id) ?? null);
  }

  if (rows === null) return null;
  const shown = rows.map((r) => ({ r, m: memberOf(r) })).filter((x) => x.m);

  return (
    <section className={styles.members} aria-labelledby={`membros-${entry.id}`}>
      <h3 id={`membros-${entry.id}`} className={styles.membersTitle}>
        Membros {shown.length > 0 && <span>{shown.length}</span>}
      </h3>
      {shown.length === 0 ? (
        <p className={styles.help}>{canEdit ? "Ninguém ainda. Procure um personagem ou entrada abaixo." : "Ninguém ainda."}</p>
      ) : (
        <ul className={styles.memberList}>
          {shown.map(({ r, m }) => (
            <li key={r.id} className={styles.member}>
              <EntryThumb entry={m!.thumb} />
              <span className={styles.memberText}>
                {m!.open && onOpen ? (
                  <button type="button" className={styles.linkButton} onClick={() => onOpen(m!.open!)}>
                    {m!.name}
                  </button>
                ) : (
                  <strong>{m!.name}</strong>
                )}
                {canEdit ? (
                  <input className={styles.memberRole} defaultValue={r.role ?? ""} maxLength={40} placeholder="Papel (opcional)" aria-label={`Papel de ${m!.name}`} onBlur={(e) => void saveRole(r, e.target.value)} />
                ) : (
                  <span className={styles.help}>{r.role ?? m!.sub}</span>
                )}
              </span>
              {canEdit && <IconButton icon="close" variant="ghost" label={`Tirar ${m!.name}`} onClick={() => void remove(r)} />}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className={styles.memberAdd}>
          <input className={styles.memberSearch} value={query} placeholder="Pôr membro: procure um personagem ou entrada" aria-label="Procurar membro" onChange={(e) => setQuery(e.target.value)} />
          <input className={styles.memberRole} value={role} maxLength={40} placeholder="Papel (opcional)" aria-label="Papel do novo membro" onChange={(e) => setRole(e.target.value)} />
          {options.length > 0 && (
            <ul className={styles.memberOptions}>
              {options.map((o) => (
                <li key={`${o.kind}:${o.id}`}>
                  <Button variant="ghost" disabled={busy} onClick={() => void add(o)}>
                    {o.name} <span className={styles.help}>{o.sub}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
