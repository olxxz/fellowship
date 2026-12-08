"use client";

import { Button, cx, Icon, IconButton, Popover, toast } from "@fellowship/ui";
import type { Character, MapToken, MapTokenNotes } from "@fellowship/db";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { grantAction } from "@/lib/app/campaign-actions";
import { cardData, DEFAULT_METERS, type CardMeter, type CardRoll } from "@/lib/mesa/actor";
import { loadValues } from "@/lib/sheets/ficha/load";
import { changeValue } from "@/lib/sheets/ficha/values";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";

/** Quem age na Mesa: um personagem, um token avulso (só o mestre) ou ninguém (o Narrador). */
export type MesaActor = { type: "character"; id: string } | { type: "token"; id: string } | null;

/** O que cada um quer ver no HUD (por campanha e personagem), guardado só neste navegador. */
interface HudPrefs {
  /** As barras escolhidas (null: as primeiras, sem escolha). */
  keys: string[] | null;
  rolls: boolean;
}
const PREFS_EVENT = "fellowship:hud";
function useHudPrefs(id: string): [HudPrefs, (p: HudPrefs) => void] {
  const key = `fellowship:hud:${id}`;
  const raw = useSyncExternalStore(
    (fn) => {
      window.addEventListener("storage", fn);
      window.addEventListener(PREFS_EVENT, fn);
      return () => {
        window.removeEventListener("storage", fn);
        window.removeEventListener(PREFS_EVENT, fn);
      };
    },
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  let prefs: HudPrefs = { keys: null, rolls: true };
  try {
    const p = raw ? (JSON.parse(raw) as Partial<HudPrefs>) : null;
    if (p) prefs = { keys: Array.isArray(p.keys) ? p.keys.filter((k): k is string => typeof k === "string") : null, rolls: p.rolls !== false };
  } catch {
    // Guardado estragado: volta ao padrão.
  }
  const save = (p: HudPrefs) => {
    try {
      localStorage.setItem(key, JSON.stringify(p));
    } catch {
      // Sem armazenamento (aba anônima): fica o padrão.
    }
    window.dispatchEvent(new Event(PREFS_EVENT));
  };
  return [prefs, save];
}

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

/** O que um cartão de personagem recebe (o da Mesa beta e o do Palco recebem o mesmo). */
export interface ActorCardProps {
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
}

/**
 * O cérebro do cartão, sem desenho: a ficha ao vivo, as barras escolhidas (com − e +), as rolagens rápidas e as
 * preferências de cada um. Cada Mesa desenha o cartão do seu jeito (ActorCard aqui, HeroCard no Palco) a partir disto.
 *
 * - `kind: "idle"`: o mestre sem ninguém em cena (narrando).
 * - `kind: "none"`: o jogador sem personagem (sem cartão).
 * - `kind: "actor"`: alguém em cena; o resto dos campos vale.
 */
export function useActorCard(p: ActorCardProps) {
  const { spaceId, campaignId, model, automation, actor, characters, token, note, isMaster, meId } = p;
  const initial = actor?.type === "character" ? (characters.find((c) => c.id === actor.id) ?? null) : null;
  const [row, setRow] = useLiveCharacter(initial);
  const values = useMemo(() => (row ? loadValues(model.config, row.sheet, row.template) : null), [row, model.config]);
  const data = useMemo(() => (values ? cardData(model.config, values, automation) : null), [values, model.config, automation]);
  const canEdit = !!row && (isMaster || row.owner_id === meId);
  const [prefs, setPrefs] = useHudPrefs(`${campaignId}:${actor?.type === "token" ? "token" : (actor?.id ?? "")}`);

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
  if (!actor || (actor.type === "character" && !row) || (actor.type === "token" && !token)) return isMaster ? { kind: "idle" as const } : { kind: "none" as const };

  const loose = !!token && !row; // token avulso, sem ficha: só a vida, nas notas
  const all: CardMeter[] = loose ? (note?.hp_max ? [{ key: "vida", label: "Vida", valor: note.hp ?? note.hp_max, max: note.hp_max, cor: "#d6455d" }] : []) : (data?.meters ?? []);
  // Sem escolha: as primeiras barras com máximo (vida, mana, balas…); números soltos (nível, XP) só se escolher.
  const meters = prefs.keys ? all.filter((m) => prefs.keys!.includes(m.key)) : all.filter((m) => m.max !== null).slice(0, DEFAULT_METERS);
  // As rolagens rápidas da ficha; o token avulso rola um d20 com o nome dele.
  const rolls: Array<CardRoll | { key: string; label: string; badge: string; formula: string }> = !prefs.rolls
    ? []
    : loose
      ? [{ key: "d20", label: "Rolar", badge: "d20", formula: "1d20" }]
      : (data?.rolls ?? []);
  return {
    kind: "actor" as const,
    row,
    name: row?.name ?? token!.label,
    color: row?.color ?? token!.color,
    portrait: row?.portrait_url ?? token?.image_url ?? null,
    /** Todas as barras que a ficha tem (para escolher) e as que aparecem. */
    all,
    meters,
    rolls,
    hasRolls: loose || !!data?.rolls.length,
    prefs,
    setPrefs,
    /** Esta barra tem − e +? (quem pode editar a ficha; no token avulso, o mestre e a vida das notas) */
    canBump: (m: CardMeter) => (loose ? !!note?.hp_max : canEdit && m.key !== ""),
    bump: (m: CardMeter, d: number) => (loose ? void bumpToken(d) : void bump(m.key, d)),
    /** Rola: a da ficha como está; a do token avulso com o nome dele no chat. */
    roll: (r: (typeof rolls)[number]) => p.onRoll("faixas" in r ? r : { formula: r.formula, label: loose ? token!.label : r.label }),
  };
}

export type ActorCardState = Extract<ReturnType<typeof useActorCard>, { kind: "actor" }>;

/** As opções do cartão (o que mostrar, agir como outro personagem, falar como): igual nas duas Mesas. */
export function ActorCardOptions({ card, props }: { card: ActorCardState; props: ActorCardProps }) {
  const { isMaster, myCharacters, onPick, onSpeakAs } = props;
  const { row, name } = card;
  return (
    <HudOptions
      meters={card.all}
      chosen={card.meters.map((m) => m.key)}
      rolls={card.prefs.rolls}
      hasRolls={card.hasRolls}
      onChange={card.setPrefs}
      extra={
        <>
          {!isMaster && myCharacters.length > 1 && (
            <label className={styles.ghOption}>
              <span>Agir como</span>
              <select className={styles.ghSelect} value={row?.id} onChange={(e) => onPick({ type: "character", id: e.target.value })}>
                {myCharacters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isMaster && row && onSpeakAs && (
            <Button variant="secondary" icon="chat" onClick={() => onSpeakAs({ id: row.id, name })}>
              Falar como {name}
            </Button>
          )}
        </>
      }
    />
  );
}

/**
 * Cartão no HUD da Mesa beta: o personagem em cena, com retrato, recursos (−/+) e rolagens rápidas. O jogador vê o
 * dele; o mestre, a ficha que selecionou no mapa até escolher outra (as rolagens saem como ela). Sem ninguém: "Narrador".
 */
export function ActorCard(props: ActorCardProps & { className?: string }) {
  const { className, isMaster, onPick, onOpenSheet } = props;
  const card = useActorCard(props);
  if (card.kind === "none") return null;
  if (card.kind === "idle")
    return (
      <div className={cx(styles.ghIdle, className)} role="status" data-peca="personagem" data-peca-nome="Seu personagem">
        <Icon name="quote" size={14} />
        Narrador · selecione uma ficha no mapa para agir como ela
      </div>
    );
  const { row, name, color, portrait } = card;
  return (
    <section className={cx(styles.gameHud, className)} aria-label={`Em cena: ${name}`} style={{ ["--actor" as string]: color }} data-peca="personagem" data-peca-nome="Seu personagem">
      <button type="button" className={styles.ghFace} onClick={() => row && onOpenSheet(row.id)} disabled={!row} title={row ? `Abrir a ficha de ${name}` : name} aria-label={row ? `Abrir a ficha de ${name}` : name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {portrait ? <img src={portrait} alt="" /> : <span aria-hidden="true">{name.charAt(0).toUpperCase()}</span>}
      </button>
      <div className={styles.ghBody}>
        <div className={styles.ghTop}>
          <strong className={styles.ghName}>{name}</strong>
          <Popover.Root>
            <Popover.Trigger render={<IconButton icon="settings" variant="ghost" className={styles.ghIcon} label="O que mostrar" />} />
            <Popover.Popup side="top" align="start" title="O que mostrar">
              <ActorCardOptions card={card} props={props} />
            </Popover.Popup>
          </Popover.Root>
          {isMaster && <IconButton icon="close" variant="ghost" className={styles.ghIcon} label="Voltar a narrar (sem personagem)" onClick={() => onPick(null)} />}
        </div>
        {card.meters.length > 0 && (
          <ul className={styles.ghBars}>
            {card.meters.map((m) => (
              <HudBar key={m.key} m={m} onBump={card.canBump(m) ? (d) => card.bump(m, d) : undefined} />
            ))}
          </ul>
        )}
        {card.rolls.length > 0 && (
          <div className={styles.ghRolls} role="group" aria-label="Rolagens rápidas">
            {card.rolls.map((r) => (
              <button key={r.key} type="button" className={styles.ghRoll} title={`${r.label}: ${r.formula}`} onClick={() => card.roll(r)}>
                {r.label} <strong>{r.badge}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** Barra de jogo: o nome e o número por dentro; − e + nas pontas ao passar o mouse (no toque, sempre). */
function HudBar({ m, onBump }: { m: CardMeter; onBump?: (delta: number) => void }) {
  const pct = m.max ? Math.max(0, Math.min(100, (100 * m.valor) / m.max)) : null;
  const text = `${m.label}: ${m.valor}${m.max !== null ? ` de ${m.max}` : ""}`;
  return (
    <li className={styles.ghBar} style={{ ["--meter" as string]: m.cor }} data-plain={pct === null ? "" : undefined}>
      {onBump && <IconButton icon="minus" variant="ghost" className={styles.ghBump} label={`${m.label}: −1`} onClick={() => onBump(-1)} />}
      <span className={styles.ghTrack} role="img" aria-label={text} title={text}>
        {pct !== null && <span className={styles.ghFill} style={{ width: `${pct}%` }} />}
        <span className={styles.ghLabel}>{m.label}</span>
        <span className={styles.ghValue}>
          {m.valor}
          {m.max !== null && <span>/{m.max}</span>}
        </span>
      </span>
      {onBump && <IconButton icon="plus" variant="ghost" className={styles.ghBump} label={`${m.label}: +1`} onClick={() => onBump(1)} />}
    </li>
  );
}

const MAX_SHOWN = 6;

function HudOptions({
  meters,
  chosen,
  rolls,
  hasRolls,
  onChange,
  extra,
}: {
  meters: CardMeter[];
  chosen: string[];
  rolls: boolean;
  hasRolls: boolean;
  onChange: (p: HudPrefs) => void;
  extra: ReactNode;
}) {
  const toggle = (key: string) => {
    const next = chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key];
    // Na ordem da ficha.
    onChange({ keys: meters.map((m) => m.key).filter((k) => next.includes(k)), rolls });
  };
  return (
    <div className={styles.ghOptions}>
      {meters.length === 0 ? (
        <p className={styles.ghHelp}>Esta ficha não tem vida, mana nem contadores.</p>
      ) : (
        <fieldset className={styles.ghChecks}>
          <legend className={styles.ghHelp}>Barras (até {MAX_SHOWN})</legend>
          {meters.map((m) => (
            <label key={m.key} className={styles.ghOption}>
              <input type="checkbox" checked={chosen.includes(m.key)} disabled={!chosen.includes(m.key) && chosen.length >= MAX_SHOWN} onChange={() => toggle(m.key)} />
              <span className={styles.ghSwatch} style={{ background: m.cor }} aria-hidden="true" />
              {m.label}
            </label>
          ))}
        </fieldset>
      )}
      {hasRolls && (
        <label className={styles.ghOption}>
          <input type="checkbox" checked={rolls} onChange={(e) => onChange({ keys: chosen, rolls: e.target.checked })} />
          Rolagens rápidas
        </label>
      )}
      {extra}
    </div>
  );
}
