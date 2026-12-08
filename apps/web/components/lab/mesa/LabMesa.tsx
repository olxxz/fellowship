"use client";

import { Icon } from "@fellowship/ui";
import { useRouter } from "next/navigation";
import { type RefObject, useState } from "react";
import type { DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { useAmbience } from "./ambience";
import { type LabModel, type LabRole, actorById, MASTER, PCS, sceneById } from "./data";
import type { MapTool } from "./LabMap";
import { MesaReal } from "./MesaReal";
import { Palco } from "./Palco";
import { type DirectorMode, useDiceFeed, useDirector, useNow, type Viewer } from "./parts";
import { useLab } from "./store";
import styles from "./lab.module.sass";

// Laboratório da Mesa 1.0: dois modelos de tela (Palco e Mesa de verdade) sobre o mesmo estado de exemplo.
// Mestre, jogador e espectador se troca pela barra do laboratório (ou abrindo outra aba com outro papel: as
// abas ficam sincronizadas). Nada vai ao banco.

export interface LabParams {
  model: LabModel;
  role: LabRole;
  me: string;
}

/** O que os dois modelos usam: estado, relógio, som, seleção, alvo, câmera do espectador, chat. `dice`: os dados 3D da casca. */
export function useTable(viewer: Viewer, dice: RefObject<DiceStageHandle | null>) {
  const s = useLab();
  const now = useNow(500);
  const scene = sceneById(s.cena);
  const amb = s.ambiente[s.cena] ?? scene.ambiente;
  const sound = useAmbience(amb.som, amb.musica);
  useDiceFeed(s.mensagens, dice);
  const [tool, setTool] = useState<MapTool>("mover");
  const [selected, setSelected] = useState<string | null>(viewer.role === "mestre" ? "carnical-a" : null);
  const [target, setTarget] = useState<string | null>(null);
  const [chat, setChat] = useState<"fechado" | "aberto" | "janela">("fechado");
  const [director, setDirector] = useState<DirectorMode>("iniciativa");
  const [pick, setPick] = useState(PCS[0]!.id);
  const focus = useDirector(s, director, pick);

  /** O ator do HUD: o personagem do jogador; para o mestre, o que ele selecionou. */
  const actorId = viewer.role === "jogador" ? viewer.me : viewer.role === "mestre" ? selected : null;
  const actor = actorId ? actorById(actorId) : undefined;

  function select(id: string | null) {
    if (viewer.role === "espectador") {
      if (id) {
        setPick(id);
        setDirector("fixo");
      }
      return;
    }
    if (!id) {
      if (target) setTarget(null);
      else if (viewer.role === "mestre") setSelected(null);
      return;
    }
    if (viewer.role === "jogador") {
      setTarget(id === viewer.me ? null : id);
      return;
    }
    // Mestre: com alguém selecionado, clicar no outro lado (monstro ↔ personagem) marca o alvo.
    const cur = selected ? actorById(selected) : undefined;
    const other = actorById(id);
    if (cur && other && cur.tipo !== other.tipo) setTarget(id);
    else {
      setSelected(id);
      setTarget(null);
    }
  }

  function popOut() {
    const q = new URLSearchParams({ como: viewer.role, personagem: viewer.me ?? "" });
    window.open(`/lab/mesa/chat?${q}`, "lab-mesa-chat", "popup,width=420,height=760");
    setChat("janela");
  }

  return { s, now, scene, amb, sound, tool, setTool, selected, target, setTarget, select, actor, chat, setChat, popOut, director, setDirector, pick, setPick, focus };
}

export type Table = ReturnType<typeof useTable>;

export function LabMesa({ params }: { params: LabParams }) {
  const viewer: Viewer = { role: params.role, me: params.role === "jogador" ? params.me : null };
  return (
    <>
      {params.model === "palco" ? <Palco key={`${params.role}:${params.me}`} viewer={viewer} /> : <MesaReal key={`${params.role}:${params.me}`} viewer={viewer} />}
      <LabBar params={params} />
    </>
  );
}

function LabBar({ params }: { params: LabParams }) {
  const router = useRouter();
  const go = (patch: Partial<LabParams>) => {
    const p = { ...params, ...patch };
    router.replace(`/lab/mesa?${new URLSearchParams({ modelo: p.model, como: p.role, personagem: p.me })}`, { scroll: false });
  };
  const other = new URLSearchParams({ modelo: params.model, como: params.role === "mestre" ? "jogador" : "mestre", personagem: params.me });
  const who = params.role === "jogador" ? `Jogador: ${actorById(params.me)?.nome}` : params.role === "mestre" ? MASTER.nome : "Espectador";
  return (
    <details className={styles.labBar}>
      <summary>
        <Icon name="sparkle" size={14} /> Protótipo · {params.model === "palco" ? "Palco" : "Mesa de verdade"} · {who}
      </summary>
      <div className={styles.labMenu}>
        <span className={styles.muted}>Modelo</span>
        <div className={styles.chips}>
          <button type="button" className={styles.chip} aria-pressed={params.model === "palco"} onClick={() => go({ model: "palco" })}>
            A · Palco
          </button>
          <button type="button" className={styles.chip} aria-pressed={params.model === "mesa"} onClick={() => go({ model: "mesa" })}>
            B · Mesa de verdade
          </button>
        </div>
        <span className={styles.muted}>Ver como</span>
        <div className={styles.chips}>
          <button type="button" className={styles.chip} aria-pressed={params.role === "mestre"} onClick={() => go({ role: "mestre" })}>
            Mestre
          </button>
          {PCS.map((a) => (
            <button key={a.id} type="button" className={styles.chip} aria-pressed={params.role === "jogador" && params.me === a.id} onClick={() => go({ role: "jogador", me: a.id })}>
              {a.nome}
            </button>
          ))}
          <button type="button" className={styles.chip} aria-pressed={params.role === "espectador"} onClick={() => go({ role: "espectador" })}>
            Espectador
          </button>
        </div>
        <a className={styles.labLink} href={`/lab/mesa?${other}`} target="_blank" rel="noreferrer">
          Abrir outra aba como {params.role === "mestre" ? "jogador" : "mestre"} (ficam sincronizadas)
        </a>
      </div>
    </details>
  );
}
