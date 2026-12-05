"use client";

import { Icon, IconButton, cx, toast } from "@fellowship/ui";
import type { Character, MapToken, MapTokenNotes } from "@fellowship/db";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useMemo, useState } from "react";
import { grantAction } from "@/lib/app/campaign-actions";
import { cardData, type CardRoll } from "@/lib/mesa/actor";
import { loadValues } from "@/lib/sheets/ficha/load";
import { changeValue } from "@/lib/sheets/ficha/values";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";

/** Quem age na Mesa: um personagem, um token avulso (só o mestre) ou ninguém (o Narrador). */
export type MesaActor = { type: "character"; id: string } | { type: "token"; id: string } | null;

type Row = Pick<Character, "id" | "name" | "color" | "portrait_url" | "owner_id" | "template" | "sheet">;

/** A ficha do personagem ao vivo: começa com a da página e acompanha o banco (quem mexer em outra tela). */
function useLiveCharacter(initial: Row | null) {
  const [row, setRow] = useState<Row | null>(initial);
  const [seen, setSeen] = useState(initial);
  // Trocou de personagem (ou a página trouxe uma versão nova): recomeça dela.
  if (initial !== seen) {
    setSeen(initial);
    setRow(initial);
  }
  const id = initial?.id;
  useEffect(() => {
    if (!id) return;
    const supabase = getBrowserClient();
    let disposed = false;
    let sub: RealtimeChannel | null = null;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (disposed) return;
      sub = supabase
        .channel(`cartao:${id}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters", filter: `id=eq.${id}` }, (p) => {
          const n = p.new as Partial<Row>;
          setRow((r) => (r && r.id === id ? { ...r, ...n } : r));
        })
        .subscribe();
    })();
    return () => {
      disposed = true;
      if (sub) void supabase.removeChannel(sub);
    };
  }, [id]);
  return [row, setRow] as const;
}

/**
 * Cartão no HUD: o personagem em cena, com retrato, recursos (−/+) e rolagens rápidas. O jogador vê o dele; o
 * mestre, a ficha que selecionou no mapa até escolher outra (as rolagens saem como ela). Sem ninguém: "Narrador".
 */
export function ActorCard({
  spaceId,
  campaignId,
  model,
  automation,
  actor,
  characters,
  token,
  note,
  isMaster,
  meId,
  myCharacters,
  onPick,
  onRoll,
  onOpenSheet,
  onSpeakAs,
}: {
  spaceId: string;
  campaignId: string;
  model: SheetModel;
  automation: boolean;
  actor: MesaActor;
  characters: Character[];
  /** O token avulso em cena (mestre). */
  token: MapToken | null;
  note: MapTokenNotes | undefined;
  isMaster: boolean;
  meId: string;
  myCharacters: Character[];
  onPick: (a: MesaActor) => void;
  onRoll: (r: CardRoll | { formula: string; label: string }) => void;
  onOpenSheet: (characterId: string) => void;
  onSpeakAs?: (c: { id: string; name: string }) => void;
}) {
  const initial = actor?.type === "character" ? (characters.find((c) => c.id === actor.id) ?? null) : null;
  const [row, setRow] = useLiveCharacter(initial);
  const [open, setOpen] = useState(true);
  const values = useMemo(() => (row ? loadValues(model.config, row.sheet, row.template) : null), [row, model.config]);
  const data = useMemo(() => (values ? cardData(model.config, values, automation) : null), [values, model.config, automation]);
  const canEdit = !!row && (isMaster || row.owner_id === meId);

  async function bump(key: string, delta: number) {
    if (!row || !values) return;
    // Na hora na tela; o servidor aplica de novo na ficha mais recente e o tempo real confirma.
    const next = changeValue(model.config, values, key, { mode: "add", amount: delta }, automation);
    if (next) setRow({ ...row, sheet: next as unknown as Row["sheet"], template: "blocos" as Row["template"] });
    const r = await grantAction(spaceId, campaignId, { characterIds: [row.id], key, delta });
    if (r.error || !r.changed?.length) toast.error(r.error ?? "Não foi possível mudar a ficha.");
  }

  async function bumpToken(delta: number) {
    if (!token || !note?.hp_max) return;
    const { error } = await getBrowserClient().rpc("set_token_hp", { p_token: token.id, p_hp: (note.hp ?? note.hp_max) + delta });
    if (error) toast.error("Não foi possível mudar a vida.");
  }

  // Ninguém em cena: o mestre narra; o jogador sem personagem não tem cartão.
  if (!actor || (actor.type === "character" && !row) || (actor.type === "token" && !token)) {
    if (!isMaster) return null;
    return (
      <div className={cx(styles.actorCard, styles.actorIdle)} role="status">
        <Icon name="quote" size={16} />
        <span>
          <strong>Narrador</strong> · selecione uma ficha no mapa para agir como ela
        </span>
      </div>
    );
  }

  const name = row?.name ?? token!.label;
  const color = row?.color ?? token!.color;
  const portrait = row?.portrait_url ?? token?.image_url ?? null;
  const hpToken = token && note?.hp_max ? { valor: note.hp ?? note.hp_max, max: note.hp_max } : null;

  return (
    <section className={cx(styles.actorCard, !open && styles.actorClosed)} aria-label={`Em cena: ${name}`} style={{ ["--actor" as string]: color }}>
      <header className={styles.actorHead}>
        <span className={styles.actorFace} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {portrait ? <img src={portrait} alt="" /> : name.charAt(0).toUpperCase()}
        </span>
        <span className={styles.actorName}>
          <strong>{name}</strong>
          {!isMaster && myCharacters.length > 1 ? (
            <select className={styles.actorPick} value={row?.id} aria-label="Agir como" onChange={(e) => onPick({ type: "character", id: e.target.value })}>
              {myCharacters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <span className={styles.actorWho}>{isMaster ? (row ? "Rolagens saem como ela" : "Token") : "Seu personagem"}</span>
          )}
        </span>
        {row && <IconButton icon="sheet" variant="ghost" label={`Abrir a ficha de ${name}`} onClick={() => onOpenSheet(row.id)} />}
        {isMaster && row && onSpeakAs && <IconButton icon="chat" variant="ghost" label={`Falar como ${name}`} onClick={() => onSpeakAs({ id: row.id, name })} />}
        <IconButton icon={open ? "minus" : "plus"} variant="ghost" label={open ? "Recolher o cartão" : "Abrir o cartão"} aria-expanded={open} onClick={() => setOpen(!open)} />
        {isMaster && <IconButton icon="close" variant="ghost" label="Voltar a narrar (sem personagem)" onClick={() => onPick(null)} />}
      </header>

      {open && (
        <>
          {(data?.meters.length || hpToken) && (
            <ul className={styles.actorMeters}>
              {hpToken && <Meter label="Vida" valor={hpToken.valor} max={hpToken.max} cor="#d6455d" onBump={(d) => void bumpToken(d)} />}
              {data?.meters.map((m) => <Meter key={m.key} label={m.label} valor={m.valor} max={m.max} cor={m.cor} onBump={canEdit ? (d) => void bump(m.key, d) : undefined} />)}
            </ul>
          )}
          {data && data.rolls.length > 0 && (
            <div className={styles.actorRolls} role="group" aria-label="Rolagens rápidas">
              {data.rolls.map((r) => (
                <button key={r.key} type="button" className={styles.actorRoll} title={`${r.label}: ${r.formula}`} onClick={() => onRoll(r)}>
                  <span>{r.label}</span>
                  <strong>{r.badge}</strong>
                </button>
              ))}
            </div>
          )}
          {!row && token && (
            <div className={styles.actorRolls}>
              <button type="button" className={styles.actorRoll} onClick={() => onRoll({ formula: "1d20", label: token.label })}>
                <span>Rolar</span>
                <strong>d20</strong>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Meter({ label, valor, max, cor, onBump }: { label: string; valor: number; max: number | null; cor: string; onBump?: (delta: number) => void }) {
  const pct = max && max > 0 ? Math.max(0, Math.min(100, (100 * valor) / max)) : null;
  return (
    <li className={styles.actorMeter} style={{ ["--meter" as string]: cor }}>
      <span className={styles.actorMeterHead}>
        <span>{label}</span>
        <strong>
          {valor}
          {max !== null && <span>/{max}</span>}
        </strong>
      </span>
      <span className={styles.actorMeterRow}>
        {onBump && <IconButton icon="minus" variant="ghost" label={`${label}: −1`} onClick={() => onBump(-1)} />}
        <span className={styles.actorBar} role="img" aria-label={`${label}: ${valor}${max !== null ? ` de ${max}` : ""}`}>
          {pct !== null && <span style={{ width: `${pct}%` }} />}
        </span>
        {onBump && <IconButton icon="plus" variant="ghost" label={`${label}: +1`} onClick={() => onBump(1)} />}
      </span>
    </li>
  );
}
