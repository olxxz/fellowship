"use client";

import { Button } from "@fellowship/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createDiceBox, type DiceBoxLike, type DiceStyle, prepareStyle } from "@/lib/dice3d";
import styles from "./Dice.module.sass";

// Mesma rolagem em todas as prévias, para comparar: d20, d12, d10, d8, d6 e d4.
const NOTATION = "1d20+1d12+1d10+1d8+1d6+1d4@17,12,7,8,5,3";
// As prévias rolam uma de cada vez: a fonte fica num cache global da biblioteca e cada uma troca a sua antes de rolar.
let queue: Promise<unknown> = Promise.resolve();

/** Uma mesinha de dados com o estilo, que rola sozinha quando aparece na tela. */
export function DicePreview({ style, color }: { style: DiceStyle; color?: string }) {
  const id = `previa-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const el = useRef<HTMLDivElement>(null);
  const box = useRef<Promise<DiceBoxLike> | null>(null);
  const [rolling, setRolling] = useState(false);

  const roll = useCallback(() => {
    setRolling(true);
    queue = queue
      .then(async () => {
        box.current ??= createDiceBox(`#${id}`, { scale: 55 });
        const b = await box.current;
        const apply = await prepareStyle(b, style, color);
        b.clearDice();
        apply();
        const done = b.roll(NOTATION);
        // Espera os dados nascerem (a próxima prévia pode trocar a fonte depois disso).
        await new Promise((r) => setTimeout(r, 150));
        void done.finally(() => setRolling(false));
      })
      .catch((e: unknown) => {
        console.error("dados", e);
        setRolling(false);
      });
  }, [style, color, id]);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        roll();
      }
    });
    io.observe(node);
    return () => io.disconnect();
  }, [roll]);

  return (
    <div className={styles.preview}>
      <div ref={el} id={id} className={styles.stage} aria-hidden="true" />
      <Button icon="dice" onClick={roll} loading={rolling} loadingLabel="Rolando…">
        Rolar de novo
      </Button>
    </div>
  );
}
