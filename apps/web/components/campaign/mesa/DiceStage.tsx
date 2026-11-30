"use client";

import type { RollPayload } from "@fellowship/db";
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { DiceCrit } from "@/components/dice/DiceCrit";
import { createDiceBox, critOf, type DiceBoxLike, diceNotation, loadDicePrefs, rollStyled } from "@/lib/dice3d";
import styles from "./Mesa.module.sass";

// Dados 3D por cima do palco. O resultado já vem do servidor: a física só anima até a face sorteada
// (notação "2d20@15,3" da biblioteca). A biblioteca (three.js + física) só baixa na primeira rolagem.

const MAX_DICE = 12;

export interface DiceStageHandle {
  show: (roll: RollPayload, color?: string) => void;
}

/** "1d20+2d6@15,3,4": agrupa por tipo de dado, na ordem, com os valores sorteados (dados que não existem viram outros). */
export function toNotation(roll: RollPayload) {
  return diceNotation(roll.dice.slice(0, MAX_DICE))?.notation ?? null;
}

/** `campaignId`: usa o estilo de dados que a pessoa fez para esta campanha, se houver. */
export const DiceStage = forwardRef<DiceStageHandle, { campaignId?: string }>(function DiceStage({ campaignId }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const box = useRef<Promise<DiceBoxLike> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Fila: rolagens que chegam juntas (iniciativa de todos, dois jogadores ao mesmo tempo) somam na mesa,
  // cada uma na cor de quem rolou, em vez de uma apagar a outra.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const onTable = useRef(false);
  const [crit, setCrit] = useState<{ kind: "sucesso" | "falha" | null; id: number }>({ kind: null, id: 0 });
  // A biblioteca acha o palco por seletor CSS: o id do React vira só letras e números.
  const id = useRef(`dados-${useId().replace(/[^a-zA-Z0-9]/g, "")}`);

  const getBox = useCallback(() => {
    box.current ??= createDiceBox(`#${id.current}`);
    return box.current;
  }, []);

  useImperativeHandle(ref, () => ({
    show(roll, color) {
      const prepared = diceNotation(roll.dice.slice(0, MAX_DICE));
      const notation = prepared?.notation;
      const el = container.current;
      if (!notation || !el) return;
      clearTimeout(hide.current);
      el.dataset.visible = "";
      queue.current = queue.current
        .then(() => getBox())
        .then(async (b) => {
          const prefs = loadDicePrefs(campaignId);
          // Já tem dado na mesa: soma este (não apaga os outros). Sem nada: rola do zero.
          const run = rollStyled(b, prefs, color, notation!, onTable.current, prepared!.relabel);
          // O crítico vem do servidor (segue o dado principal da campanha); sem ele, olha o d20.
          const crit = !prefs.criticos ? null : roll.critical ? (roll.critical.kind === "success" ? "sucesso" : "falha") : critOf(roll.dice);
          if (crit) void run.then(() => setCrit((c) => ({ kind: crit, id: c.id + 1 })));
          onTable.current = true;
          void run.then(() => {
            clearTimeout(hide.current);
            // Fica um instante na mesa e some (depois da última rolagem que chegou).
            hide.current = setTimeout(() => {
              delete el.dataset.visible;
              onTable.current = false;
              setTimeout(() => b.clearDice(), 400);
            }, 2600);
          });
        })
        .catch(() => {
          delete el.dataset.visible;
          onTable.current = false;
        });
    },
  }));

  useEffect(() => () => clearTimeout(hide.current), []);

  return (
    <div ref={container} id={id.current} className={styles.diceStage} aria-hidden="true">
      <DiceCrit kind={crit.kind} id={crit.id} />
    </div>
  );
});
