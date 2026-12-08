"use client";

import { cx, Icon, type IconName } from "@fellowship/ui";
import { useRef, useState } from "react";
import { DiceStage, type DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { type LabMessage, type LabState, actorById, MASTER, PCS } from "./data";
import { LabMap, type MapTool } from "./LabMap";
import { useTable } from "./LabMesa";
import { Actions, authorOf, Bars, ChatPanel, Letter, MasterPanel, PortraitOf, SoundButton, SpectatorBar, Spotlight, summary, type Viewer } from "./parts";
import { SceneArt } from "./SceneArt";
import { lab } from "./store";
import { Weather } from "@/components/palco/Weather";
import styles from "./lab.module.sass";

// Modelo B · Mesa de verdade: uma mesa de madeira vista de cima. Cada jogador tem a sua cadeira (retrato, vida,
// o balão com o que acabou de dizer); o mestre fica na cabeceira; o mapa é o tabuleiro no meio; os dados rolam
// numa bandeja de feltro; a ficha de quem joga fica na mão, embaixo.

const TOOLS: Array<{ id: MapTool; icon: IconName; label: string }> = [
  { id: "mover", icon: "move", label: "Mover" },
  { id: "apontar", icon: "pointer", label: "Apontar" },
  { id: "medir", icon: "ruler", label: "Medir" },
];
const DICE = [4, 6, 8, 10, 12, 20];

/** O que alguém disse por último, enquanto o balão ainda está no ar. */
function bubbleOf(s: LabState, autor: string, now: number): LabMessage | null {
  for (let i = s.mensagens.length - 1; i >= 0; i--) {
    const m = s.mensagens[i]!;
    if (now - m.at > 7000) return null;
    if (m.autor === autor && m.tipo !== "sistema") return m;
  }
  return null;
}

export function MesaReal({ viewer }: { viewer: Viewer }) {
  const dice = useRef<DiceStageHandle>(null);
  const t = useTable(viewer, dice);
  const { s, now, scene, amb } = t;
  const [drawer, setDrawer] = useState(false);
  const autor = authorOf(viewer);
  const spectator = viewer.role === "espectador";
  const current = s.combate.ativo ? s.combate.ordem[s.combate.vez] : null;
  const narration = [...s.mensagens].reverse().find((m) => m.tipo === "narracao");
  const masterBubble = bubbleOf(s, MASTER.id, now);

  return (
    <div className={styles.mesa} data-chat={t.chat === "aberto" || undefined}>
      <div className={styles.candle} aria-hidden="true" />

      <section className={styles.seats} aria-label="Jogadores">
        {PCS.map((a) => {
          const bubble = bubbleOf(s, a.id, now);
          const mine = viewer.role === "jogador" && viewer.me === a.id;
          return (
            <article key={a.id} className={styles.seat} data-turn={current === a.id || undefined} data-mine={mine || undefined} data-focus={spectator && t.focus === a.id ? "" : undefined} style={{ ["--who" as string]: a.hex }}>
              <button type="button" className={styles.seatFace} onClick={() => t.select(a.id)} aria-label={a.nome}>
                <PortraitOf id={a.id} size={60} />
              </button>
              <div className={styles.seatBody}>
                <strong>{a.nome}</strong>
                <span className={styles.muted}>{a.titulo}</span>
                <Bars actor={a} s={s} viewer={viewer} compact />
              </div>
              {bubble && (
                <p key={bubble.id} className={styles.bubble}>
                  {summary(bubble)}
                </p>
              )}
            </article>
          );
        })}
      </section>

      <section className={styles.board} aria-label={scene.nome}>
        <div className={styles.boardInner}>
          {scene.tipo === "mapa" ? (
            <LabMap state={s} role={viewer.role} me={viewer.me} tool={t.tool} selected={t.selected} target={t.target} onSelect={t.select} focus={spectator ? t.focus : null} follow={spectator} now={now} />
          ) : (
            <SceneArt art={scene.arte ?? "estrada"} />
          )}
          <Weather kind={amb.clima} />
          {narration && (
            <p key={narration.id} className={styles.parchment}>
              {narration.texto}
            </p>
          )}
          <span className={styles.boardName}>{scene.nome}</span>
          <Letter s={s} viewer={viewer} />
        </div>
      </section>

      <aside className={styles.head} aria-label="Cabeceira do mestre">
        <div className={styles.masterSeat}>
          <PortraitOf id={MASTER.id} size={52} />
          <div>
            <strong>Mestre</strong>
            <span className={styles.muted}>{s.combate.ativo ? `Rodada ${s.combate.rodada}` : "Narrando"}</span>
          </div>
          {masterBubble && masterBubble.tipo !== "narracao" && (
            <p key={masterBubble.id} className={styles.bubble}>
              {summary(masterBubble)}
            </p>
          )}
        </div>
        {s.combate.ativo && (
          <ol className={styles.order} aria-label="Ordem de iniciativa">
            {s.combate.ordem.map((id) => {
              const a = actorById(id)!;
              const down = (s.vida[id] ?? a.pvMax) <= 0;
              return (
                <li key={id} data-turn={current === id || undefined} data-down={down || undefined} style={{ ["--who" as string]: a.hex }}>
                  <PortraitOf id={id} size={30} />
                  {a.nome}
                </li>
              );
            })}
          </ol>
        )}
        <div className={styles.tray}>
          <div className={styles.trayFelt}>
            <DiceStage ref={dice} />
          </div>
          {autor && (
            <div className={styles.trayRim}>
              {DICE.map((d) => (
                <button key={d} type="button" className={styles.trayDie} onClick={() => lab.roll(autor, `1d${d}`)} aria-label={`Rolar d${d}`}>
                  d{d}
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      <section className={styles.hand} aria-label={spectator ? "Câmera" : "Sua ficha"}>
        {spectator ? (
          <>
            <Spotlight s={s} id={t.focus} viewer={viewer} className={styles.handCard} />
            <SpectatorBar mode={t.director} onMode={t.setDirector} pick={t.pick} onPick={t.setPick} />
          </>
        ) : (
          <>
            {t.actor ? (
              <div className={styles.handCard} style={{ ["--who" as string]: t.actor.hex }}>
                <PortraitOf id={t.actor.id} size={64} />
                <div className={styles.hudBody}>
                  <strong className={styles.hudName}>
                    {t.actor.nome} <span className={styles.muted}>{t.actor.titulo}</span>
                  </strong>
                  <Bars actor={t.actor} s={s} viewer={viewer} />
                  <Actions actor={t.actor} target={t.target} onTarget={t.setTarget} />
                </div>
              </div>
            ) : (
              <p className={cx(styles.handCard, styles.muted)}>Selecione um token no tabuleiro para agir por ele.</p>
            )}
          </>
        )}
      </section>

      <div className={styles.tableTools}>
        {!spectator &&
          scene.tipo === "mapa" &&
          TOOLS.map((tool) => (
            <button key={tool.id} type="button" className={styles.woodBtn} aria-pressed={t.tool === tool.id} onClick={() => t.setTool(tool.id)} title={tool.label} aria-label={tool.label}>
              <Icon name={tool.icon} size={18} />
            </button>
          ))}
        {viewer.role === "mestre" && (
          <>
            <button type="button" className={styles.woodBtn} aria-pressed={drawer} onClick={() => setDrawer((d) => !d)} title="Gaveta do mestre" aria-label="Gaveta do mestre">
              <Icon name="crown" size={18} />
            </button>
            {s.combate.ativo && (
              <button type="button" className={styles.woodWide} onClick={() => lab.nextTurn()}>
                Próximo turno
              </button>
            )}
          </>
        )}
        <span className={styles.grow} />
        <SoundButton sound={t.sound} />
        <button type="button" className={styles.woodWide} aria-pressed={t.chat === "aberto"} onClick={() => t.setChat(t.chat === "aberto" ? "fechado" : "aberto")}>
          <Icon name="book" size={16} /> Caderno
        </button>
      </div>

      {drawer && viewer.role === "mestre" && (
        <aside className={styles.drawerLeft} aria-label="Gaveta do mestre">
          <header className={styles.chatHead}>
            <strong>Gaveta do mestre</strong>
            <span className={styles.grow} />
            <button type="button" className={styles.iconBtn} onClick={() => setDrawer(false)} aria-label="Fechar a gaveta">
              <Icon name="close" size={16} />
            </button>
          </header>
          <MasterPanel s={s} />
        </aside>
      )}
      {t.chat === "aberto" && <ChatPanel state={s} viewer={viewer} className={cx(styles.drawerRight, styles.notebook)} onClose={() => t.setChat("fechado")} onPopOut={t.popOut} />}
    </div>
  );
}
