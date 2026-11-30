"use client";

import { Button, Icon, IconButton, cx, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import type { Character, MapToken } from "@fellowship/db";
import { TokenFace } from "./map/TokenFace";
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
export const ordered = (list: Combatant[]) => [...list].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999) || a.position - b.position);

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
  tokens,
  characters,
  onAddScene,
}: {
  /** Tokens do mapa (para mostrar o rosto de cada combatente). */
  tokens: MapToken[];
  characters: Character[];
  /** Pôr no combate quem está na cena e ainda não entrou. */
  onAddScene?: () => void;
  combat: Combat;
  combatants: Combatant[];
  isMaster: boolean;
  myCharacterIds: Set<string>;
  /** Rola 1d20 na mesa (como o personagem, se houver) e devolve o total. */
  rollFor: (c: Combatant) => Promise<number | null>;
  onChange: () => void;
}) {
  const list = ordered(combatants.filter((c) => c.combat_id === combat.id));
  const tokenOf = (c: Combatant) => (c.token_id ? tokens.find((t) => t.id === c.token_id) : undefined);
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

  // Antes de todos terem iniciativa: cada um mostra o valor (ou o dado para rolar). Depois, só a ordem dos rostos.
  const rolling = list.some((c) => c.initiative == null);
  // A vez de agora sempre em primeiro: quem já jogou vai para o fim da fila.
  const turn = Math.min(combat.turn, Math.max(0, list.length - 1));
  const shown = rolling ? list : [...list.slice(turn), ...list.slice(0, turn)];
  const duplicate = async (c: Combatant) => {
    const n = list.filter((x) => (c.token_id ? x.token_id === c.token_id : x.label.replace(/ \(\d+\)$/, "") === c.label.replace(/ \(\d+\)$/, ""))).length + 1;
    await rpc("add_combatant", { p_combat: combat.id, p_label: `${c.label.replace(/ \(\d+\)$/, "")} (${n})`, p_color: c.color, p_token: c.token_id, p_character: c.character_id, p_hidden: c.hidden });
    onChange();
  };

  return (
    <div className={cx(styles.initiative, !rolling && styles.initSettled)} role="region" aria-label={`Combate, rodada ${combat.round}${current ? `, vez de ${current.label}` : ""}`}>
      <span className={styles.initRound} title="Rodada">
        <Icon name="sword" size={14} /> {combat.round}
      </span>
      <ol className={styles.initList}>
        {shown.map((c) => {
          const mine = !!c.character_id && myCharacterIds.has(c.character_id);
          const canSet = isMaster || mine;
          const isCurrent = !rolling && current?.id === c.id;
          return (
            <li
              key={c.id}
              className={cx(styles.initItem, isCurrent && styles.initCurrent, c.hidden && styles.initHidden)}
              style={{ ["--init" as string]: c.color }}
              title={`${c.label}${c.initiative != null ? ` · iniciativa ${c.initiative}` : ""}`}
            >
              <span className={styles.initFace}>
                <TokenFace
                  look={tokenOf(c) ?? { kind: "ficha", label: c.label, color: c.color, image_url: null, icon: null, fill: null, icon_color: null, icon_fill: false }}
                  portrait={c.character_id ? characters.find((x) => x.id === c.character_id)?.portrait_url : null}
                  px={30}
                />
              </span>
              {isCurrent && <span className={styles.initName}>{c.label}</span>}
              {rolling &&
                (canSet ? (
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
                ))}
              {isMaster && (
                <span className={styles.initItemTools}>
                  <IconButton icon="copy" variant="ghost" label={`${c.label} age mais uma vez na rodada (entra de novo na ordem)`} tooltipSide="bottom" onClick={() => void duplicate(c)} />
                  <IconButton icon="close" variant="ghost" label={`Tirar ${c.label} do combate`} tooltipSide="bottom" onClick={() => void rpc("remove_combatant", { p_combatant: c.id }).then(onChange)} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {isMaster && (
        <span className={styles.initControls}>
          {onAddScene && <IconButton icon="users" label="Pôr no combate quem está na cena" tooltipSide="bottom" onClick={onAddScene} />}
          {rolling && (
            <Button
              icon="dice"
              onClick={() => void Promise.all(list.filter((x) => x.initiative == null).map((c) => rollInit(c)))}
              title="Rola a iniciativa de todo mundo que ainda não tem, de uma vez: os dados caem juntos, cada um na cor de quem é"
            >
              Rolar todos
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
