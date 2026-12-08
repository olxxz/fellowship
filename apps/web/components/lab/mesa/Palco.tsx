"use client";

import { cx, Icon, type IconName } from "@fellowship/ui";
import { useRef, useState } from "react";
import { DiceStage, type DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { actorById } from "./data";
import { LabMap, type MapTool } from "./LabMap";
import { useTable } from "./LabMesa";
import { Actions, authorOf, Bars, ChatPanel, initiativeList, Letter, MasterPanel, PortraitOf, SoundButton, SpectatorBar, Spotlight, summary, type Viewer } from "./parts";
import { SceneArt } from "./SceneArt";
import { colorOf, lab, nameOf } from "./store";
import { Weather } from "@/components/palco/Weather";
import styles from "./lab.module.sass";

// Modelo A · Palco: a cena é a tela inteira e o resto aparece só quando é preciso. Retratos (que viram a ordem
// de iniciativa) no alto, um dock embaixo, o HUD do personagem no canto, o chat como legenda que some (e abre
// ao lado ou noutra janela) e a narração do mestre grande, como legenda de cinema.

const TOOLS: Array<{ id: MapTool; icon: IconName; label: string }> = [
  { id: "mover", icon: "move", label: "Mover (arrastar tokens e o mapa)" },
  { id: "apontar", icon: "pointer", label: "Apontar (todos veem)" },
  { id: "medir", icon: "ruler", label: "Medir" },
];
const DICE = [4, 6, 8, 10, 12, 20];

export function Palco({ viewer }: { viewer: Viewer }) {
  const dice = useRef<DiceStageHandle>(null);
  const t = useTable(viewer, dice);
  const { s, now, scene, amb } = t;
  const [drawer, setDrawer] = useState(false);
  const [diceOpen, setDiceOpen] = useState(false);
  const autor = authorOf(viewer);
  const spectator = viewer.role === "espectador";
  const narration = [...s.mensagens].reverse().find((m) => m.tipo === "narracao");
  const freshNarration = narration && now - narration.at < 9000 ? narration : null;
  const captions = s.mensagens.filter((m) => m.tipo !== "narracao" && now - m.at < 7000).slice(-3);
  const order = initiativeList(s);
  const current = s.combate.ativo ? s.combate.ordem[s.combate.vez] : null;
  const myTurn = viewer.role === "jogador" && current === viewer.me;

  return (
    <div className={styles.palco} data-chat={t.chat === "aberto" || undefined}>
      <div className={styles.stage}>
        {scene.tipo === "mapa" ? (
          <LabMap state={s} role={viewer.role} me={viewer.me} tool={t.tool} selected={t.selected} target={t.target} onSelect={t.select} focus={spectator ? t.focus : null} follow={spectator} now={now} />
        ) : (
          <SceneArt art={scene.arte ?? "estrada"} />
        )}
        <Weather kind={amb.clima} />
        <div className={styles.vignette} />
        <DiceStage ref={dice} />
      </div>

      <div className={styles.pTopLeft}>
        <ol className={styles.faces} aria-label={s.combate.ativo ? "Ordem de iniciativa" : "O grupo"}>
          {order.map((id) => {
            const a = actorById(id);
            if (!a) return null;
            const hp = s.vida[id] ?? a.pvMax;
            const hidden = a.tipo === "monstro" && viewer.role !== "mestre";
            return (
              <li key={id}>
                <button
                  type="button"
                  className={styles.face}
                  data-turn={current === id || undefined}
                  data-down={hp <= 0 || undefined}
                  style={{ ["--who" as string]: a.hex, ["--hp" as string]: hidden ? 1 : hp / a.pvMax }}
                  onClick={() => t.select(id)}
                  title={`${a.nome}${hidden ? "" : ` · ${hp}/${a.pvMax}`}`}
                >
                  <PortraitOf id={id} size={44} />
                </button>
              </li>
            );
          })}
        </ol>
        {s.combate.ativo && <span className={styles.round}>Rodada {s.combate.rodada}</span>}
      </div>

      <div className={styles.pTopRight}>
        <span className={styles.sceneName}>{scene.nome}</span>
        <SoundButton sound={t.sound} />
        {t.chat !== "aberto" && (
          <button type="button" className={styles.chip} onClick={() => t.setChat("aberto")}>
            <Icon name="chat" size={14} /> Chat
          </button>
        )}
      </div>

      {myTurn && <div className={styles.yourTurn}>Sua vez</div>}

      <div className={styles.captions} aria-live="polite">
        {freshNarration && (
          <p key={freshNarration.id} className={styles.bigCaption}>
            {freshNarration.texto}
          </p>
        )}
        {t.chat !== "aberto" &&
          captions.map((m) => (
            <p key={m.id} className={styles.caption} data-tipo={m.tipo}>
              {m.tipo !== "sistema" && <b style={{ color: colorOf(m.autor) }}>{nameOf(m.autor)}</b>} {summary(m)}
            </p>
          ))}
      </div>

      {spectator ? (
        <>
          <Spotlight s={s} id={t.focus} viewer={viewer} className={styles.pHud} />
          <div className={styles.dockWrap}>
            <SpectatorBar mode={t.director} onMode={t.setDirector} pick={t.pick} onPick={t.setPick} />
          </div>
        </>
      ) : (
        <>
          {t.actor && (
            <div className={styles.pHud} style={{ ["--who" as string]: t.actor.hex }}>
              <button type="button" className={styles.hudFace} title={t.actor.titulo}>
                <PortraitOf id={t.actor.id} size={76} />
              </button>
              <div className={styles.hudBody}>
                <strong className={styles.hudName}>
                  {t.actor.nome} <span className={styles.muted}>{t.actor.titulo}</span>
                </strong>
                <Bars actor={t.actor} s={s} viewer={viewer} />
                <Actions actor={t.actor} target={t.target} onTarget={t.setTarget} />
              </div>
            </div>
          )}
          <div className={styles.dockWrap}>
            <div className={styles.dock} role="toolbar" aria-label="Ferramentas">
              {scene.tipo === "mapa" &&
                TOOLS.map((tool) => (
                  <button key={tool.id} type="button" className={styles.dockBtn} aria-pressed={t.tool === tool.id} onClick={() => t.setTool(tool.id)} title={tool.label} aria-label={tool.label}>
                    <Icon name={tool.icon} size={18} />
                  </button>
                ))}
              {scene.tipo === "mapa" && <span className={styles.dockSep} />}
              <span className={styles.diceWrap}>
                <button type="button" className={cx(styles.dockBtn, styles.dockDice)} aria-expanded={diceOpen} onClick={() => setDiceOpen((o) => !o)} title="Rolar dados" aria-label="Rolar dados">
                  <Icon name="dice" size={20} />
                </button>
                {diceOpen && autor && (
                  <span className={styles.diceMenu}>
                    {DICE.map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={styles.chip}
                        onClick={() => {
                          lab.roll(autor, `1d${d}`);
                          setDiceOpen(false);
                        }}
                      >
                        d{d}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              <button type="button" className={styles.dockBtn} aria-pressed={t.chat === "aberto"} onClick={() => t.setChat(t.chat === "aberto" ? "fechado" : "aberto")} title="Chat" aria-label="Chat">
                <Icon name="chat" size={18} />
              </button>
              {viewer.role === "mestre" && (
                <>
                  <span className={styles.dockSep} />
                  <button type="button" className={styles.dockBtn} aria-pressed={drawer} onClick={() => setDrawer((d) => !d)} title="Gaveta do mestre" aria-label="Gaveta do mestre">
                    <Icon name="crown" size={18} />
                  </button>
                  {s.combate.ativo && (
                    <button type="button" className={styles.dockNext} onClick={() => lab.nextTurn()}>
                      Próximo turno
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}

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

      {t.chat === "aberto" && <ChatPanel state={s} viewer={viewer} className={styles.drawerRight} onClose={() => t.setChat("fechado")} onPopOut={t.popOut} />}

      <Letter s={s} viewer={viewer} />
    </div>
  );
}
