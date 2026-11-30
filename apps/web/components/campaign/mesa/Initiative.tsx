"use client";

import { Button, Icon, IconButton, cx, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { useHotkey } from "@/lib/hotkeys";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";

export interface Combat {
  id: string;
  campaign_id: string;
  scene_id: string | null;
  round: number;
  turn: number;
}

export interface Combatant {
  id: string;
  combat_id: string;
  token_id: string | null;
  character_id: string | null;
  label: string;
  color: string;
  initiative: number | null;
  position: number;
  hidden: boolean;
}

/** Ordem do combate: maior iniciativa primeiro; sem iniciativa vão para o fim. */
export const ordered = (list: Combatant[]) =>
  [...list].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999) || a.position - b.position);

/** Combates da campanha em tempo real (o banco só manda os combatentes que a pessoa pode ver). */
export function useCombats(campaignId: string) {
  const [combats, setCombats] = useState<Combat[]>([]);
  const [combatants, setCombatants] = useState<Combatant[]>([]);
  const reload = useCallback(async () => {
    const supabase = getBrowserClient();
    const [c, k] = await Promise.all([
      supabase.from("combats").select("id, campaign_id, scene_id, round, turn").eq("campaign_id", campaignId),
      supabase.from("combatants").select("id, combat_id, token_id, character_id, label, color, initiative, position, hidden").eq("campaign_id", campaignId),
    ]);
    if (!c.error) setCombats((c.data ?? []) as Combat[]);
    if (!k.error) setCombatants((k.data ?? []) as Combatant[]);
  }, [campaignId]);
  useEffect(() => {
    const supabase = getBrowserClient();
    let sub: RealtimeChannel | null = null;
    let disposed = false;
    let live = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      sub = supabase
        .channel(`combate:${campaignId}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "combats", filter: `campaign_id=eq.${campaignId}` }, () => void reload())
        .on("postgres_changes", { event: "*", schema: "public", table: "combatants", filter: `campaign_id=eq.${campaignId}` }, () => void reload())
        .subscribe((s) => {
          live = s === "SUBSCRIBED";
          if (live) void reload();
        });
    })();
    const poll = setInterval(() => !live && document.visibilityState === "visible" && void reload(), 4000);
    return () => {
      disposed = true;
      clearInterval(poll);
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaignId, reload]);
  return { combats, combatants, reload };
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await getBrowserClient().rpc(fn, args);
  if (error) toast.error(error.message);
  return { data, error };
}

/**
 * Barra de iniciativa: a ordem do combate, com a vez acesa. O mestre passa o turno (N / Shift+N), rola a
 * iniciativa de quem falta e encerra; o jogador rola ou escreve a do próprio personagem.
 */
export function InitiativeBar({
  combat,
  combatants,
  isMaster,
  myCharacterIds,
  rollFor,
  onChange,
}: {
  combat: Combat;
  combatants: Combatant[];
  isMaster: boolean;
  myCharacterIds: Set<string>;
  /** Rola 1d20 na mesa (como o personagem, se houver) e devolve o total. */
  rollFor: (c: Combatant) => Promise<number | null>;
  onChange: () => void;
}) {
  const list = ordered(combatants.filter((c) => c.combat_id === combat.id));
  const current = list[combat.turn] ?? null;
  const step = async (n: number) => {
    await rpc("advance_turn", { p_combat: combat.id, p_step: n });
    onChange();
  };
  useHotkey("n", () => isMaster && void step(1), isMaster);
  useHotkey("shift+n", () => isMaster && void step(-1), isMaster);

  async function rollInit(c: Combatant) {
    const total = await rollFor(c);
    if (total == null) return;
    await rpc("set_initiative", { p_combatant: c.id, p_value: total });
    onChange();
  }

  return (
    <div className={styles.initiative} role="region" aria-label={`Combate, rodada ${combat.round}`}>
      <span className={styles.initRound} title="Rodada">
        <Icon name="sword" size={14} /> {combat.round}
      </span>
      <ol className={styles.initList}>
        {list.map((c) => {
          const mine = !!c.character_id && myCharacterIds.has(c.character_id);
          const canSet = isMaster || mine;
          return (
            <li key={c.id} className={cx(styles.initItem, current?.id === c.id && styles.initCurrent, c.hidden && styles.initHidden)} style={{ ["--init" as string]: c.color }}>
              <span className={styles.initName} title={c.label}>
                {c.label}
              </span>
              {canSet ? (
                <span className={styles.initValue}>
                  <input
                    type="number"
                    value={c.initiative ?? ""}
                    placeholder="–"
                    aria-label={`Iniciativa de ${c.label}`}
                    onChange={(e) => void rpc("set_initiative", { p_combatant: c.id, p_value: e.target.value === "" ? null : Number(e.target.value) }).then(onChange)}
                  />
                  {c.initiative == null && <IconButton icon="dice" variant="ghost" label={`Rolar iniciativa de ${c.label}`} tooltipSide="bottom" onClick={() => void rollInit(c)} />}
                </span>
              ) : (
                <strong className={styles.initValue}>{c.initiative ?? "–"}</strong>
              )}
              {isMaster && <IconButton icon="close" variant="ghost" label={`Tirar ${c.label} do combate`} tooltipSide="bottom" onClick={() => void rpc("remove_combatant", { p_combatant: c.id }).then(onChange)} />}
            </li>
          );
        })}
      </ol>
      {isMaster && (
        <span className={styles.initControls}>
          {list.some((c) => c.initiative == null) && (
            <Button
              icon="dice"
              onClick={async () => {
                for (const c of list.filter((x) => x.initiative == null && !x.character_id)) await rollInit(c);
              }}
              title="Rola 1d20 para quem não é de jogador e ainda não tem iniciativa"
            >
              Rolar NPCs
            </Button>
          )}
          <IconButton icon="back" label="Turno anterior (Shift+N)" tooltipSide="bottom" onClick={() => void step(-1)} />
          <Button variant="mesa" onClick={() => void step(1)} title="Próximo turno (N)">
            Próximo
          </Button>
          <IconButton icon="close" variant="ghost" label="Encerrar o combate" tooltipSide="bottom" onClick={() => void rpc("end_combat", { p_combat: combat.id }).then(onChange)} />
        </span>
      )}
    </div>
  );
}
