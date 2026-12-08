"use client";

import { cx, Icon, type IconName, RollCard } from "@fellowship/ui";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import type { DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { type LabActor, type LabMessage, type LabRole, type LabState, type Music, type Sound, type Weather, ACTORS, actorById, LETTER, MASTER, PCS, SCENES, sceneById } from "./data";
import { MASTER_PORTRAIT, Portrait } from "./Portrait";
import { colorOf, lab, nameOf } from "./store";
import styles from "./lab.module.sass";

// Peças que os dois modelos de tela dividem: chat, barras, ações da ficha, gaveta do mestre, espectador, carta.

export interface Viewer {
  role: LabRole;
  /** O personagem de quem joga (jogador). */
  me: string | null;
}

/** Quem fala no chat: o mestre, o personagem do jogador ou ninguém (espectador). */
export const authorOf = (v: Viewer) => (v.role === "mestre" ? MASTER.id : v.role === "jogador" ? v.me : null);

/** Relógio que anda de segundo em segundo (para legendas e avisos que somem). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Cada rolagem nova (depois que a aba abriu) rola os dados 3D, de quem quer que seja: todos veem a mesma. */
export function useDiceFeed(messages: LabMessage[], dice: RefObject<DiceStageHandle | null>) {
  const since = useRef(0);
  const shown = useRef(new Set<string>());
  useEffect(() => {
    if (!since.current) since.current = Date.now();
    for (const m of messages) {
      if (m.tipo !== "rolagem" || !m.rolagem || m.at < since.current || shown.current.has(m.id)) continue;
      shown.current.add(m.id);
      // Sem o id de quem rolou: no protótipo não há perfil para buscar o estilo de dados.
      void dice.current?.show(m.rolagem, colorOf(m.autor), nameOf(m.autor));
    }
  }, [messages, dice]);
}

export function PortraitOf({ id, size = 48 }: { id: string; size?: number }) {
  const a = actorById(id);
  return <Portrait p={a?.retrato ?? MASTER_PORTRAIT} size={size} label={a?.nome ?? MASTER.nome} />;
}

// ---------------------------------------------------------------------------------------------------------------
// Chat

export function ChatPanel({ state, viewer, onClose, onPopOut, className }: { state: LabState; viewer: Viewer; onClose?: () => void; onPopOut?: () => void; className?: string }) {
  const list = useRef<HTMLOListElement>(null);
  const [text, setText] = useState("");
  const [narrate, setNarrate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autor = authorOf(viewer);

  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.mensagens.length]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!autor) return;
    const value = text.trim();
    if (!value) return;
    const cmd = /^\/r(?:olar)?\s+(.+)$/i.exec(value);
    if (cmd) {
      const err = lab.roll(autor, cmd[1]!);
      if (err) return setError(err);
    } else lab.say(autor, value, narrate && viewer.role === "mestre");
    setText("");
    setError(null);
  }

  return (
    <section className={cx(styles.chat, className)} aria-label="Chat da mesa">
      <header className={styles.chatHead}>
        <strong>Chat</strong>
        <span className={styles.grow} />
        {onPopOut && (
          <button type="button" className={styles.iconBtn} onClick={onPopOut} title="Abrir em outra janela" aria-label="Abrir em outra janela">
            <Icon name="link" size={16} />
          </button>
        )}
        {onClose && (
          <button type="button" className={styles.iconBtn} onClick={onClose} title="Fechar" aria-label="Fechar o chat">
            <Icon name="close" size={16} />
          </button>
        )}
      </header>
      <ol ref={list} className={styles.chatList}>
        {state.mensagens.map((m) => (
          <li key={m.id} className={styles.chatItem} data-tipo={m.tipo}>
            <ChatLine m={m} viewer={viewer} />
          </li>
        ))}
      </ol>
      {autor ? (
        <form className={styles.composer} onSubmit={send}>
          {viewer.role === "mestre" && (
            <button type="button" className={styles.narrate} aria-pressed={narrate} onClick={() => setNarrate((n) => !n)} title="Narrar: a fala aparece grande, para todos, como legenda de cinema">
              <Icon name="quote" size={16} />
            </button>
          )}
          <input
            className={styles.input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={narrate && viewer.role === "mestre" ? "Narre a cena…" : `Falar como ${nameOf(autor)} · /r 1d20+3 rola`}
            aria-label="Mensagem"
            maxLength={600}
          />
          <button type="submit" className={styles.send} aria-label="Enviar">
            <Icon name="send" size={16} />
          </button>
          {error && <p className={styles.error}>{error}</p>}
        </form>
      ) : (
        <p className={styles.chatNote}>Espectadores só assistem.</p>
      )}
    </section>
  );
}

function ChatLine({ m, viewer }: { m: LabMessage; viewer: Viewer }) {
  const actor = actorById(m.autor);
  if (m.tipo === "sistema") return <p className={styles.system}>{m.texto}</p>;
  if (m.tipo === "narracao") return <p className={styles.narration}>{m.texto}</p>;
  return (
    <div className={styles.line}>
      <PortraitOf id={m.autor} size={30} />
      <div className={styles.lineBody}>
        <strong style={{ color: colorOf(m.autor) }}>{nameOf(m.autor)}</strong>
        {m.tipo === "rolagem" && m.rolagem ? (
          <RollCard
            roller={nameOf(m.autor)}
            label={m.rolagem.label || undefined}
            formula={m.rolagem.formula}
            dice={m.rolagem.dice}
            modifier={m.rolagem.modifier}
            total={m.rolagem.total}
            color={actor?.cor ?? 4}
            critical={m.rolagem.critical}
            viewerIsMaster={viewer.role === "mestre"}
          />
        ) : (
          <p>{m.texto}</p>
        )}
      </div>
    </div>
  );
}

/** Texto curto de uma mensagem (legendas e balões). */
export function summary(m: LabMessage) {
  if (m.tipo === "rolagem" && m.rolagem) return `${m.rolagem.label || m.rolagem.formula}: ${m.rolagem.total}${m.rolagem.critical ? ` (${m.rolagem.critical.label})` : ""}`;
  return m.texto ?? "";
}

// ---------------------------------------------------------------------------------------------------------------
// Barras e ações

const hpState = (hp: number, max: number) => (hp <= 0 ? "Caído" : hp / max > 0.75 ? "Ileso" : hp / max > 0.4 ? "Ferido" : "Muito ferido");

export function Bars({ actor, s, viewer, compact }: { actor: LabActor; s: LabState; viewer: Viewer; compact?: boolean }) {
  const hp = s.vida[actor.id] ?? actor.pvMax;
  const canEdit = viewer.role === "mestre" || (viewer.role === "jogador" && viewer.me === actor.id);
  const hidden = actor.tipo === "monstro" && viewer.role !== "mestre";
  const res = actor.recurso;
  const rv = res ? (s.recurso[actor.id] ?? res.max) : 0;
  return (
    <div className={cx(styles.bars, compact && styles.barsCompact)}>
      <Bar label="Vida" value={hp} max={actor.pvMax} tone="hp" hiddenText={hidden ? hpState(hp, actor.pvMax) : null} onChange={canEdit ? (d) => lab.hp(actor.id, d) : undefined} />
      {res && <Bar label={res.nome} value={rv} max={res.max} tone="mana" onChange={canEdit ? (d) => lab.resource(actor.id, d) : undefined} />}
    </div>
  );
}

function Bar({ label, value, max, tone, hiddenText, onChange }: { label: string; value: number; max: number; tone: "hp" | "mana"; hiddenText?: string | null; onChange?: (delta: number) => void }) {
  return (
    <div className={styles.bar} data-tone={tone}>
      {onChange && (
        <button type="button" className={styles.barBtn} onClick={() => onChange(-1)} aria-label={`Menos ${label.toLowerCase()}`}>
          −
        </button>
      )}
      <span className={styles.barTrack}>
        <span className={styles.barFill} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
        <span className={styles.barText}>
          {label} {hiddenText ?? `${value}/${max}`}
        </span>
      </span>
      {onChange && (
        <button type="button" className={styles.barBtn} onClick={() => onChange(1)} aria-label={`Mais ${label.toLowerCase()}`}>
          +
        </button>
      )}
    </div>
  );
}

const ACTION_ICON: Record<string, IconName> = { ataque: "sword", teste: "dice", cura: "heart" };

/** As ações da ficha, um toque cada. Com alvo, o ataque é resolvido sozinho (acerto, dano, vida). */
export function Actions({ actor, target, onTarget, disabled }: { actor: LabActor; target: string | null; onTarget: (id: string | null) => void; disabled?: boolean }) {
  const t = target ? actorById(target) : undefined;
  return (
    <div className={styles.actions}>
      {actor.acoes.map((a) => (
        <button key={a.id} type="button" className={styles.action} data-tipo={a.tipo} disabled={disabled} onClick={() => lab.act(actor.id, a.id, target)} title={a.tipo === "ataque" && !t ? "Escolha um alvo no mapa para resolver o acerto e o dano sozinho" : undefined}>
          <Icon name={ACTION_ICON[a.tipo] ?? "dice"} size={15} />
          {a.nome}
        </button>
      ))}
      {t && (
        <span className={styles.target}>
          <Icon name="target" size={14} /> {t.nome}
          <button type="button" className={styles.iconBtn} onClick={() => onTarget(null)} aria-label="Tirar o alvo">
            <Icon name="close" size={12} />
          </button>
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Gaveta do mestre

const WEATHER: Array<{ id: Weather; nome: string }> = [
  { id: "nenhum", nome: "Limpo" },
  { id: "chuva", nome: "Chuva" },
  { id: "neve", nome: "Neve" },
  { id: "brasas", nome: "Brasas" },
  { id: "nevoa", nome: "Névoa" },
];
const SOUNDS: Array<{ id: Sound; nome: string }> = [
  { id: "nenhum", nome: "Silêncio" },
  { id: "chuva", nome: "Chuva" },
  { id: "vento", nome: "Vento" },
  { id: "fogueira", nome: "Fogueira" },
  { id: "masmorra", nome: "Masmorra" },
];
const MUSIC: Array<{ id: Music; nome: string }> = [
  { id: "nenhuma", nome: "Sem música" },
  { id: "calma", nome: "Calma" },
  { id: "tensao", nome: "Tensão" },
];

export function MasterPanel({ s }: { s: LabState }) {
  const amb = s.ambiente[s.cena] ?? sceneById(s.cena).ambiente;
  const current = s.combate.ordem[s.combate.vez];
  return (
    <div className={styles.master}>
      <Group title="Cenas">
        <div className={styles.scenes}>
          {SCENES.map((sc) => (
            <button key={sc.id} type="button" className={styles.sceneBtn} aria-pressed={s.cena === sc.id} onClick={() => lab.scene(sc.id)}>
              <Icon name={sc.tipo === "mapa" ? "map" : "image"} size={16} />
              {sc.nome}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Ambiente desta cena">
        <Choice label="Clima" value={amb.clima} options={WEATHER} onChange={(clima) => lab.ambience(s.cena, { clima })} />
        <Choice label="Som" value={amb.som} options={SOUNDS} onChange={(som) => lab.ambience(s.cena, { som })} />
        <Choice label="Música" value={amb.musica} options={MUSIC} onChange={(musica) => lab.ambience(s.cena, { musica })} />
      </Group>
      <Group title="Combate">
        {s.combate.ativo ? (
          <div className={styles.row}>
            <span className={styles.muted}>
              Rodada {s.combate.rodada} · vez de {current ? nameOf(current) : "ninguém"}
            </span>
            <button type="button" className={styles.pill} onClick={() => lab.nextTurn()}>
              Próximo turno
            </button>
            <button type="button" className={styles.pillGhost} onClick={() => lab.combat(false)}>
              Encerrar
            </button>
          </div>
        ) : (
          <button type="button" className={styles.pill} onClick={() => lab.combat(true)}>
            Começar combate
          </button>
        )}
      </Group>
      <Group title="Mostrar a todos">
        <button type="button" className={styles.pill} aria-pressed={s.carta === LETTER.id} onClick={() => lab.letter(s.carta !== LETTER.id)}>
          <Icon name="book" size={15} /> {s.carta ? "Recolher a carta" : LETTER.titulo}
        </button>
      </Group>
      <button type="button" className={styles.reset} onClick={() => lab.reset()}>
        Recomeçar o cenário de teste
      </button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; nome: string }>; onChange: (v: T) => void }) {
  return (
    <div className={styles.choice} role="group" aria-label={label}>
      <span className={styles.muted}>{label}</span>
      <div className={styles.chips}>
        {options.map((o) => (
          <button key={o.id} type="button" className={styles.chip} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            {o.nome}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Espectador

export type DirectorMode = "iniciativa" | "passear" | "fixo";

/** Em quem a câmera do espectador está: a vez na iniciativa, um passeio pelos jogadores ou um escolhido. */
export function useDirector(s: LabState, mode: DirectorMode, pick: string) {
  const [tour, setTour] = useState(0);
  useEffect(() => {
    if (mode !== "passear") return;
    const t = setInterval(() => setTour((i) => i + 1), 7000);
    return () => clearInterval(t);
  }, [mode]);
  if (mode === "fixo") return pick;
  if (mode === "passear") return PCS[tour % PCS.length]!.id;
  return s.combate.ativo ? (s.combate.ordem[s.combate.vez] ?? PCS[0]!.id) : pick;
}

export function SpectatorBar({ mode, onMode, pick, onPick }: { mode: DirectorMode; onMode: (m: DirectorMode) => void; pick: string; onPick: (id: string) => void }) {
  return (
    <div className={styles.spectator} role="toolbar" aria-label="Câmera do espectador">
      <span className={styles.live}>Assistindo</span>
      {(
        [
          ["iniciativa", "Seguir a vez"],
          ["passear", "Passear pelo grupo"],
        ] as const
      ).map(([id, nome]) => (
        <button key={id} type="button" className={styles.chip} aria-pressed={mode === id} onClick={() => onMode(id)}>
          {nome}
        </button>
      ))}
      {PCS.map((a) => (
        <button
          key={a.id}
          type="button"
          className={styles.faceBtn}
          aria-pressed={mode === "fixo" && pick === a.id}
          onClick={() => {
            onPick(a.id);
            onMode("fixo");
          }}
          title={`Focar em ${a.nome}`}
        >
          <PortraitOf id={a.id} size={30} />
        </button>
      ))}
    </div>
  );
}

/** O personagem em foco, grande, com vida e a última rolagem (o que um espectador de stream quer ver). */
export function Spotlight({ s, id, viewer, className }: { s: LabState; id: string; viewer: Viewer; className?: string }) {
  const a = actorById(id);
  if (!a) return null;
  const last = [...s.mensagens].reverse().find((m) => m.autor === id && m.tipo === "rolagem");
  const turn = s.combate.ativo && s.combate.ordem[s.combate.vez] === id;
  return (
    <div className={cx(styles.spotlight, className)} key={id} style={{ ["--who" as string]: a.hex }}>
      <Portrait p={a.retrato} size={84} label={a.nome} />
      <div className={styles.spotBody}>
        <span className={styles.muted}>{turn ? "É a vez de" : a.titulo}</span>
        <strong className={styles.spotName}>{a.nome}</strong>
        <Bars actor={a} s={s} viewer={{ ...viewer, role: "espectador" }} compact />
        {last?.rolagem && (
          <span className={styles.spotRoll}>
            {last.rolagem.label || last.rolagem.formula}: <b>{last.rolagem.total}</b>
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

export function Letter({ s, viewer }: { s: LabState; viewer: Viewer }) {
  if (s.carta !== LETTER.id) return null;
  return (
    <div className={styles.letter} role="dialog" aria-label={LETTER.titulo}>
      <h3>{LETTER.titulo}</h3>
      {LETTER.texto.split("\n\n").map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {viewer.role === "mestre" && (
        <button type="button" className={styles.pillGhost} onClick={() => lab.letter(false)}>
          Recolher
        </button>
      )}
    </div>
  );
}

export function SoundButton({ sound }: { sound: { on: boolean; volume: number; setVolume: (v: number) => void; toggle: () => void } }) {
  return (
    <span className={styles.sound}>
      <button type="button" className={styles.chip} aria-pressed={sound.on} onClick={sound.toggle} title={sound.on ? "Desligar o som" : "Ligar o som da cena"}>
        <Icon name="wave" size={14} /> {sound.on ? "Som ligado" : "Ligar som"}
      </button>
      {sound.on && <input type="range" min={0} max={1} step={0.05} value={sound.volume} onChange={(e) => sound.setVolume(Number(e.target.value))} aria-label="Volume" className={styles.volume} />}
    </span>
  );
}

/** Os combatentes na ordem, com a vez destacada (vira a fileira de retratos). */
export function initiativeList(s: LabState) {
  return s.combate.ativo ? s.combate.ordem : PCS.map((a) => a.id);
}

export const monsters = ACTORS.filter((a) => a.tipo === "monstro");
