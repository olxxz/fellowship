"use client";

import { useEffect, useRef } from "react";
import type { SceneWeather as WeatherKind } from "@fellowship/db";

// Clima por cima da cena (chuva, neve, brasas subindo, névoa passando), num canvas 2D: leve, sem WebGL. Com
// "reduzir movimento" no sistema, menos partículas e mais devagar. Usado no Palco (Mesa 1.0) e no laboratório.
//
// Para um clima novo: ponha o nome em SceneWeather (packages/db) e na migração, a quantidade em COUNT, como nasce
// em spawn() e como se desenha em tick(). O resto (tamanho da tela, reduzir movimento) já vale para ele.

/** Os climas, na ordem do seletor do mestre, com o nome que aparece na tela. */
export const WEATHERS: Array<{ id: WeatherKind; label: string }> = [
  { id: "nenhum", label: "Sem clima" },
  { id: "chuva", label: "Chuva" },
  { id: "neve", label: "Neve" },
  { id: "brasas", label: "Brasas" },
  { id: "nevoa", label: "Névoa" },
];

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  s: number;
  a: number;
  t: number;
}

const COUNT: Record<Exclude<WeatherKind, "nenhum">, number> = { chuva: 260, neve: 140, brasas: 70, nevoa: 9 };

export function Weather({ kind }: { kind: WeatherKind }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || kind === "nenhum") return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let parts: P[] = [];
    const spawn = (anywhere: boolean): P => {
      const r = Math.random;
      switch (kind) {
        case "chuva":
          return { x: r() * (w + 200) - 100, y: anywhere ? r() * h : -20, vx: -2.2, vy: 14 + r() * 6, s: 10 + r() * 12, a: 0.18 + r() * 0.25, t: 0 };
        case "neve":
          return { x: r() * w, y: anywhere ? r() * h : -10, vx: 0, vy: 0.6 + r() * 1.1, s: 1.2 + r() * 2.6, a: 0.5 + r() * 0.5, t: r() * 100 };
        case "brasas":
          return { x: w * (0.3 + r() * 0.4), y: anywhere ? r() * h : h + 10, vx: (r() - 0.5) * 0.6, vy: -(0.6 + r() * 1.4), s: 1.2 + r() * 2.2, a: 0.6 + r() * 0.4, t: r() * 100 };
        default:
          return { x: r() * w, y: h * (0.35 + r() * 0.6), vx: 0.15 + r() * 0.25, vy: 0, s: 160 + r() * 260, a: 0.05 + r() * 0.07, t: 0 };
      }
    };
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(COUNT[kind] * (reduce ? 0.35 : 1) * Math.min(1.4, Math.max(0.5, (w * h) / (1280 * 800))));
      parts = Array.from({ length: n }, () => spawn(true));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    const speed = reduce ? 0.45 : 1;
    let frame = 0;
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]!;
        p.t += 0.02 * speed;
        p.x += (p.vx + (kind === "neve" ? Math.sin(p.t) * 0.6 : kind === "brasas" ? Math.sin(p.t * 2) * 0.4 : 0)) * speed;
        p.y += p.vy * speed;
        if (kind === "chuva") {
          ctx.strokeStyle = `rgba(200,215,240,${p.a})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.6, p.y + p.s);
          ctx.stroke();
        } else if (kind === "neve") {
          ctx.fillStyle = `rgba(240,244,250,${p.a})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "brasas") {
          const flick = 0.55 + 0.45 * Math.sin(p.t * 7);
          ctx.fillStyle = `rgba(255,${150 + Math.round(60 * flick)},70,${p.a * flick})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s);
          g.addColorStop(0, `rgba(190,200,215,${p.a})`);
          g.addColorStop(1, "rgba(190,200,215,0)");
          ctx.fillStyle = g;
          ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
        }
        const out = kind === "nevoa" ? p.x - p.s > w : kind === "brasas" ? p.y < -10 : p.y > h + 20;
        if (out) {
          parts[i] = spawn(false);
          if (kind === "nevoa") parts[i]!.x = -parts[i]!.s;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      ctx.clearRect(0, 0, el.width, el.height);
    };
  }, [kind]);

  if (kind === "nenhum") return null;
  // Estilo inline (e não um .sass): o clima é uma camada que cobre o pai inteiro, onde quer que ele esteja.
  return <canvas ref={canvas} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 2 }} />;
}
