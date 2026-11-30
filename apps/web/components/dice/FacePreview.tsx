"use client";

import { readableOn } from "@fellowship/ui";
import { useEffect, useMemo, useRef } from "react";
import { asciiNumber, DICE_TEXTURES, type DicePrefs, type DieType, drawLabel, faceImage, labelAdjust, loadDiceFont, outlineColor, patternImage } from "@/lib/dice3d";
import { terminalFont } from "@/lib/fonts";
import styles from "./Dice.module.sass";

const SIZE = 256;
const MAX: Record<DieType, string> = { d4: "4", d6: "6", d8: "8", d10: "0", d12: "12", d20: "20" };

/** Faces mostradas: com "todos", um pouco de cada; com um dado escolhido, o maior, o 1 e dois do meio dele. */
function facesFor(die: DieType | "todos"): Array<{ die: DieType; label: string; kind: "max" | "min" | "mid" }> {
  if (die === "todos")
    return [
      { die: "d20", label: "20", kind: "max" },
      { die: "d20", label: "1", kind: "min" },
      { die: "d6", label: "6", kind: "max" },
      { die: "d10", label: "7", kind: "mid" },
    ];
  const mids: Record<DieType, [string, string]> = { d4: ["2", "3"], d6: ["3", "5"], d8: ["5", "7"], d10: ["5", "9"], d12: ["7", "10"], d20: ["17", "11"] };
  return [
    { die, label: MAX[die], kind: "max" },
    { die, label: "1", kind: "min" },
    { die, label: mids[die][0], kind: "mid" },
    { die, label: mids[die][1], kind: "mid" },
  ];
}

function facePath(ctx: CanvasRenderingContext2D, die: DieType) {
  const S = SIZE;
  ctx.beginPath();
  if (die === "d6") ctx.rect(22, 22, S - 44, S - 44);
  else if (die === "d10") {
    ctx.moveTo(S / 2, 12);
    ctx.lineTo(S - 30, S * 0.58);
    ctx.lineTo(S / 2, S - 12);
    ctx.lineTo(30, S * 0.58);
  } else if (die === "d12") {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const x = S / 2 + Math.cos(a) * S * 0.46;
      const y = S / 2 + 10 + Math.sin(a) * S * 0.46;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  } else {
    ctx.moveTo(S / 2, 14);
    ctx.lineTo(S - 10, S - 34);
    ctx.lineTo(10, S - 34);
  }
  ctx.closePath();
}

/**
 * As faces de perto, desenhadas como a biblioteca desenha (fonte com 1/3 da face, linha de base "middle") e com o
 * mesmo reposicionamento. Muda na hora com a fonte, o dado e os ajustes.
 */
export function FacePreview({ prefs, color, die = "todos" }: { prefs: DicePrefs; color: string; die?: DieType | "todos" }) {
  const refs = useRef<Array<HTMLCanvasElement | null>>([]);
  const faces = useMemo(() => facesFor(die), [die]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const family = prefs.numerais === "ascii" ? terminalFont.style.fontFamily : await loadDiceFont(prefs.fonte);
      if (prefs.numerais === "ascii") await loadDiceFont("terminal");
      const file = DICE_TEXTURES.find((t) => t.id === prefs.textura)?.file;
      const tex = file ? await loadImage(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/dice/textures/${file}.webp`).catch(() => null) : null;
      const bg = prefs.cor ?? color;
      const fg = prefs.numeros ?? readableOn(bg);
      // Imagens do maior número e do 1 (montadas como no dado 3D).
      const imgs = await Promise.all(
        faces.map((f) => {
          const src = f.kind === "max" ? prefs.imagemMax : f.kind === "min" ? prefs.imagemMin : null;
          return src && f.die !== "d4" ? faceImage(src, f.die, prefs.imagemCor ? fg : null, labelAdjust(prefs, f.die)).catch(() => null) : Promise.resolve(null);
        }),
      );
      if (!alive) return;
      const outline = outlineColor(prefs, bg, fg);
      const pattern = await (patternImage(prefs.padrao, bg, prefs.cor2) ?? Promise.resolve(null)).catch(() => null);
      faces.forEach((f, i) => {
        const c = refs.current[i];
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        c.width = c.height = SIZE;
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.save();
        facePath(ctx, f.die);
        ctx.clip();
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, SIZE, SIZE);
        if (pattern) ctx.drawImage(pattern, 0, 0, SIZE, SIZE);
        if (tex) {
          ctx.globalCompositeOperation = "multiply";
          ctx.globalAlpha = 0.85;
          ctx.drawImage(tex, 0, 0, SIZE, SIZE);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
        }
        const img = imgs[i];
        if (img) {
          ctx.drawImage(img, 0, 0, SIZE, SIZE);
          ctx.restore();
          return;
        }
        let text: string = f.kind === "max" && prefs.simbolo ? prefs.simbolo : f.kind === "min" && prefs.simboloMin ? prefs.simboloMin : f.label;
        if (prefs.numerais === "ascii") text = asciiNumber(text);
        // Como a biblioteca: d10 com letra menor e mais baixa; d20 um pouco à esquerda.
        let F = SIZE / 3;
        let P = SIZE / 2 + 10;
        if (f.die === "d10") {
          F *= 0.75;
          P = P * 1.15 - 10;
        }
        if (f.die === "d4") F *= 0.55;
        const G = f.die === "d20" ? (SIZE / 2) * 0.98 : SIZE / 2;
        const adj = labelAdjust(prefs, f.die);
        const lines = text.split("\n");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `${F}pt ${family}`;
        if (lines.length > 1) {
          F /= lines.length;
          ctx.font = `${F}pt ${family}`;
          const z = ctx.measureText("M").width * 1.2;
          P -= (z * lines.length) / 2;
        }
        const zStep = lines.length > 1 ? ctx.measureText("M").width * 1.2 : 0;
        for (const l of lines) {
          if (outline !== bg) {
            ctx.strokeStyle = outline;
            ctx.lineWidth = 5;
            drawLabel(ctx, l, G, P, adj, (t, x, y) => ctx.strokeText(t, x, y), "stroke");
          }
          ctx.fillStyle = fg;
          drawLabel(ctx, l, G, P, adj, (t, x, y) => ctx.fillText(t, x, y));
          P += zStep;
        }
        ctx.restore();
        // A cruz marca o centro da face, para ver se o número está no meio.
        ctx.strokeStyle = "rgba(255,255,255,.2)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        const cy = f.die === "d10" ? SIZE / 2 + 18 : f.die === "d6" || f.die === "d12" ? SIZE / 2 + (f.die === "d12" ? 10 : 0) : SIZE / 2 + 18;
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
  }, [prefs, color, faces]);

  return (
    <div className={styles.faces} aria-label="As faces de perto">
      {faces.map((f, i) => (
        <figure key={`${die}-${i}`} className={styles.faceBox}>
          <canvas ref={(el) => void (refs.current[i] = el)} className={styles.face} width={SIZE} height={SIZE} />
          <figcaption>
            {f.die} · {f.kind === "max" ? "maior" : f.kind === "min" ? "1" : f.label}
          </figcaption>
        </figure>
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
