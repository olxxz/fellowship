"use client";

import type { RollPayload } from "@fellowship/db";
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { DiceCrit } from "@/components/dice/DiceCrit";
import { createDiceBox, critOf, type DiceBoxLike, diceNotation, dieScreenPositions, disposeDiceBox, freezeDice, loadDicePrefs, loadDiceView, rollStyled, setDiceSize } from "@/lib/dice3d";
import { remoteDiceStyle } from "@/lib/diceSync";
import styles from "./Mesa.module.sass";

// Dados 3D por cima do palco. O resultado já vem do servidor: a física só anima até a face sorteada
// (notação "2d20@15,3" da biblioteca). A biblioteca (three.js + física) só baixa na primeira rolagem, e a mesa de
// dados (o WebGL) fecha depois de um tempo sem rolar: não fica ocupando memória de vídeo enquanto se joga no mapa.

const MAX_DICE = 12;
/** Sem rolar por este tempo depois que os dados somem, a mesa de dados fecha (a próxima rolagem abre de novo). */
const RELEASE_MS = 60_000;

export interface DiceStageHandle {
  /** Rola na mesa; `who` aparece ao passar o mouse. A promessa resolve quando os dados param. */
  show: (roll: RollPayload, color?: string, who?: string, authorId?: string) => Promise<void>;
}

/** "1d20+2d6@15,3,4": agrupa por tipo de dado, na ordem, com os valores sorteados (dados que não existem viram outros). */
export function toNotation(roll: RollPayload) {
  return diceNotation(roll.dice.slice(0, MAX_DICE))?.notation ?? null;
}

/** `campaignId`: usa o estilo de dados que a pessoa fez para esta campanha, se houver. */
export const DiceStage = forwardRef<DiceStageHandle, { campaignId?: string; meId?: string }>(function DiceStage({ campaignId, meId }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const box = useRef<Promise<DiceBoxLike> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Fila: rolagens que chegam juntas (iniciativa de todos, dois jogadores ao mesmo tempo) somam na mesa,
  // cada uma na cor de quem rolou, em vez de uma apagar a outra.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const onTable = useRef(false);
  // Quem rolou cada dado que está na mesa (na ordem da biblioteca), para o nome ao passar o mouse.
  const owners = useRef<Array<{ name: string; color: string; label: string }>>([]);
  const [hover, setHover] = useState<{ x: number; y: number; name: string; color: string; label: string } | null>(null);
  const [crit, setCrit] = useState<{ kind: "sucesso" | "falha" | null; id: number }>({ kind: null, id: 0 });
  // A biblioteca acha o palco por seletor CSS: o id do React vira só letras e números.
  const id = useRef(`dados-${useId().replace(/[^a-zA-Z0-9]/g, "")}`);

  const getBox = useCallback(() => {
    box.current ??= createDiceBox(`#${id.current}`);
    return box.current;
  }, []);

  const closeBox = useCallback(() => {
    clearTimeout(release.current);
    const b = box.current;
    box.current = null;
    void b?.then(disposeDiceBox, () => undefined);
  }, []);

  useImperativeHandle(ref, () => ({
    show(roll, color, who, authorId) {
      const prepared = diceNotation(roll.dice.slice(0, MAX_DICE));
      const notation = prepared?.notation;
      const el = container.current;
      if (!notation || !el) return Promise.resolve();
      clearTimeout(hide.current);
      clearTimeout(release.current);
      el.dataset.visible = "";
      let landed: () => void = () => undefined;
      const done = new Promise<void>((r) => (landed = r));
      queue.current = queue.current
        .then(() => getBox())
        .then(async (b) => {
          // Os seus dados com o seu estilo; os dos outros, com o estilo de cada um (guardado na conta).
          const prefs = (authorId && authorId !== meId ? await remoteDiceStyle(authorId, campaignId) : null) ?? loadDicePrefs(campaignId);
          const view = loadDiceView();
          setDiceSize(b, view.tamanho);
          if (!onTable.current) owners.current = [];
          const count = notation
            .split("@")[0]!
            .split("+")
            .reduce((n, g) => n + Number(g.split("d")[0]), 0);
          for (let i = 0; i < count; i++) owners.current.push({ name: who ?? "", color: color ?? "#9b9ba5", label: roll.label ?? roll.formula });
          // Já tem dado na mesa: soma este (não apaga os outros). Sem nada: rola do zero.
          const run = rollStyled(b, prefs, color, notation, onTable.current, prepared!.relabel);
          // O crítico vem do servidor (segue o dado principal da campanha); sem ele, olha o d20.
          const crit = !prefs.criticos ? null : roll.critical ? (roll.critical.kind === "success" ? "sucesso" : "falha") : critOf(roll.dice);
          onTable.current = true;
          void run.then(() => {
            landed();
            freezeDice(b);
            if (crit) setCrit((c) => ({ kind: crit, id: c.id + 1 }));
            clearTimeout(hide.current);
            // Fica na mesa pelo tempo escolhido e some (contado da última rolagem que parou).
            hide.current = setTimeout(
              () => {
                delete el.dataset.visible;
                onTable.current = false;
                setHover(null);
                setTimeout(() => b.clearDice(), 400);
                release.current = setTimeout(closeBox, RELEASE_MS);
              },
              Math.max(1.2, view.permanencia || 600) * 1000,
            );
          });
          // Se a animação travar, o chat não fica esperando para sempre.
          setTimeout(landed, 8000);
          // A próxima rolagem da fila só entra quando esta parar: somar dados enquanto outros ainda rolam
          // apagava a mesa (e a rolagem de alguém, como o lobo na iniciativa, sumia).
          await Promise.race([run, new Promise((r) => setTimeout(r, 8000))]);
        })
        .catch(() => {
          landed();
          delete el.dataset.visible;
          onTable.current = false;
          // Falhou ao abrir (ou no meio): a próxima rolagem tenta do zero.
          closeBox();
        });
      return done;
    },
  }));

  // Passar o mouse perto de um dado mostra quem rolou (o palco não pega cliques: o mapa continua por baixo).
  useEffect(() => {
    let frame = 0;
    const onMove = (e: MouseEvent) => {
      if (!onTable.current || !box.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(async () => {
        const el = container.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) return setHover(null);
        const pending = box.current;
        if (!pending) return;
        const b = await pending;
        const pos = dieScreenPositions(b, rect);
        let best = -1;
        let dist = 46;
        pos.forEach((p, i) => {
          const d = Math.hypot(p.x - x, p.y - y);
          if (d < dist) [dist, best] = [d, i];
        });
        const owner = owners.current[best];
        setHover(best >= 0 && owner?.name ? { x: pos[best]!.x, y: pos[best]!.y, ...owner } : null);
      });
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  // Saindo da Mesa: fecha a mesa de dados (o navegador só aguenta poucos WebGL abertos ao mesmo tempo).
  useEffect(
    () => () => {
      clearTimeout(hide.current);
      closeBox();
    },
    [closeBox],
  );

  return (
    <div ref={container} id={id.current} className={styles.diceStage} aria-hidden="true">
      <DiceCrit kind={crit.kind} id={crit.id} />
      {hover && (
        <span className={styles.diceWho} style={{ left: hover.x, top: hover.y, ["--who" as string]: hover.color }}>
          <strong>{hover.name}</strong> {hover.label}
        </span>
      )}
    </div>
  );
});
