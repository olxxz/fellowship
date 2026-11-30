"use client";

import { readableOn } from "@fellowship/ui";
import { useEffect, useRef } from "react";
import { asciiNumber, DICE_TEXTURES, type DicePrefs, drawLabel, labelAdjust, loadDiceFont } from "@/lib/dice3d";
import { terminalFont } from "@/lib/fonts";
import styles from "./Dice.module.sass";

const SIZE = 256;
const FACES = [
  { shape: "tri", label: "20", max: true },
  { shape: "tri", label: "17", max: false },
  { shape: "sq", label: "6", max: true },
  { shape: "sq", label: "3", max: false },
] as const;

/**
 * As faces de perto, desenhadas do mesmo jeito que a biblioteca desenha (tamanho e linha de base da Arial) e com o
 * mesmo reposicionamento. Muda na hora com a fonte e os ajustes; serve para acertar números colados na borda.
 */
export function FacePreview({ prefs, color }: { prefs: DicePrefs; color: string }) {
  const refs = useRef<Array<HTMLCanvasElement | null>>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const family = prefs.numerais === "ascii" ? terminalFont.style.fontFamily : await loadDiceFont(prefs.fonte);
      if (prefs.numerais === "ascii") await loadDiceFont("terminal");
      const file = DICE_TEXTURES.find((t) => t.id === prefs.textura)?.file;
      const tex = file ? await loadImage(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/dice/textures/${file}.webp`).catch(() => null) : null;
      if (!alive) return;
      const bg = prefs.cor ?? color;
      const fg = prefs.numeros ?? readableOn(bg);
      const adj = labelAdjust(prefs);
      FACES.forEach((f, i) => {
        const c = refs.current[i];
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        c.width = c.height = SIZE;
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.save();
        ctx.beginPath();
        if (f.shape === "tri") {
          ctx.moveTo(SIZE / 2, 14);
          ctx.lineTo(SIZE - 10, SIZE - 34);
          ctx.lineTo(10, SIZE - 34);
        } else ctx.rect(22, 22, SIZE - 44, SIZE - 44);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, SIZE, SIZE);
        if (tex) {
          ctx.globalCompositeOperation = "multiply";
          ctx.globalAlpha = 0.85;
          ctx.drawImage(tex, 0, 0, SIZE, SIZE);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
        }
        // Como a biblioteca: fonte com 1/3 da face, centro horizontal, linha de base um pouco abaixo do meio.
        let text: string = f.max && prefs.simbolo ? prefs.simbolo : f.label;
        if (prefs.numerais === "ascii") text = asciiNumber(text);
        let F = SIZE / 3;
        let P = SIZE / 2 + 10;
        const G = f.shape === "tri" ? (SIZE / 2) * 0.98 : SIZE / 2;
        const lines = text.split("\n");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = fg;
        ctx.font = `${F}pt ${family}`;
        if (lines.length > 1) {
          F /= lines.length;
          ctx.font = `${F}pt ${family}`;
          const z = ctx.measureText("M").width * 1.2;
          P -= (z * lines.length) / 2;
          for (const l of lines) {
            drawLabel(ctx, l, G, P, adj, (t, x, y) => ctx.fillText(t, x, y));
            P += z;
          }
        } else drawLabel(ctx, text, G, P, adj, (t, x, y) => ctx.fillText(t, x, y));
        ctx.restore();
        // Guias: o centro da face, para ver se o número está no meio.
        ctx.strokeStyle = "rgba(255,255,255,.18)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        const cy = f.shape === "tri" ? SIZE / 2 + 18 : SIZE / 2;
        ctx.moveTo(SIZE / 2, cy - 18);
        ctx.lineTo(SIZE / 2, cy + 18);
        ctx.moveTo(SIZE / 2 - 18, cy);
        ctx.lineTo(SIZE / 2 + 18, cy);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    })();
    return () => {
      alive = false;
    };
  }, [prefs, color]);

  return (
    <div className={styles.faces} aria-label="As faces de perto">
      {FACES.map((f, i) => (
        <canvas key={i} ref={(el) => void (refs.current[i] = el)} className={styles.face} width={SIZE} height={SIZE} />
      ))}
    </div>
  );
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
