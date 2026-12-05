"use client";

import { Button } from "@fellowship/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createDiceBox, type DiceBoxLike, type DicePrefs, disposeDiceBox, loadDiceView, rollStyled, setDiceSize } from "@/lib/dice3d";
import { DiceCrit } from "./DiceCrit";
import styles from "./Dice.module.sass";

// Mesma rolagem em todas as prévias, para comparar: d20, d12, d10, d8, d6 e d4.
const NORMAL = "1d20+1d12+1d10+1d8+1d6+1d4@17,12,7,8,5,3";
const ROLLS = { normal: NORMAL, sucesso: "1d20+1d6@20,6", falha: "1d20+1d6@1,2" } as const;
// As prévias rolam uma de cada vez: fonte e rótulos ficam num cache global da biblioteca.
let queue: Promise<unknown> = Promise.resolve();

/** Mesinha de dados com o estilo. Rola quando aparece na tela e de novo quando o estilo muda. */
export function DicePreview({ prefs, color, big, tests }: { prefs: DicePrefs; color?: string; big?: boolean; tests?: boolean }) {
  const id = `previa-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const el = useRef<HTMLDivElement>(null);
  const box = useRef<Promise<DiceBoxLike> | null>(null);
  const visible = useRef(false);
  const [rolling, setRolling] = useState(false);
  const [crit, setCrit] = useState<{ kind: "sucesso" | "falha" | null; id: number }>({ kind: null, id: 0 });

  const roll = useCallback(
    (kind: keyof typeof ROLLS = "normal") => {
      setRolling(true);
      queue = queue
        .then(async () => {
          box.current ??= createDiceBox(`#${id}`, { scale: big ? 80 : 55 });
          const b = await box.current;
          b.clearDice();
          setDiceSize(b, loadDiceView().tamanho);
          const done = rollStyled(b, prefs, color, ROLLS[kind]);
          void done.finally(() => {
            setRolling(false);
            if (kind !== "normal" && prefs.criticos) setCrit((c) => ({ kind, id: c.id + 1 }));
          });
        })
        .catch((e: unknown) => {
          console.error("dados", e);
          setRolling(false);
        });
    },
    [prefs, color, big, id],
  );

  // Primeira rolagem quando aparece na tela; depois, a cada mudança de estilo.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (visible.current) {
      const t = setTimeout(() => roll(), 250);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        visible.current = true;
        roll();
      }
    });
    io.observe(node);
    return () => io.disconnect();
  }, [roll]);

  // Saindo da tela: fecha a mesinha (o navegador só aguenta poucos WebGL abertos ao mesmo tempo).
  useEffect(
    () => () => {
      const b = box.current;
      box.current = null;
      // Na fila: se uma rolagem ainda está abrindo esta mesinha, fecha depois dela.
      queue = queue.then(() => b?.then(disposeDiceBox)).catch(() => undefined);
    },
    [],
  );

  return (
    <div className={styles.preview}>
      <div className={styles.stageWrap} data-big={big ? "" : undefined}>
        <div ref={el} id={id} className={styles.stage} aria-hidden="true" />
        <DiceCrit kind={crit.kind} id={crit.id} />
      </div>
      <div className={styles.previewActions}>
        <Button icon="dice" onClick={() => roll()} loading={rolling} loadingLabel="Rolando…">
          Rolar de novo
        </Button>
        {tests && (
          <>
            <Button onClick={() => roll("sucesso")}>Testar 20 natural</Button>
            <Button onClick={() => roll("falha")}>Testar 1 natural</Button>
          </>
        )}
      </div>
    </div>
  );
}
