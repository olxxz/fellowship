"use client";

// O editor de volumes de uma peça: o "3D dentro do 2D". Duas vistas da mesma peça:
// - de cima: a imagem com as formas (retângulo, círculo, contorno) que ocupam espaço; arrasta para mover e pelas alças
//   para mudar o tamanho; a estrela é de onde sai a luz da peça;
// - de lado: cada forma vira uma barra entre a altura de baixo e a de cima (arrasta as bordas para mudar); a estrela
//   mostra a altura da luz.
// A regra da luz: uma luz entre o baixo e o cima de um volume é bloqueada por ele; acima ou abaixo, passa.
//
// Os ajustes valem para um estado da peça (a fogueira apagada pode ter outros volumes que a acesa). No laboratório
// ficam no navegador; "Copiar como código" dá o trecho para pôr no catálogo.

import { useEffect, useMemo, useRef, useState } from "react";
import { LIGHTS, pieceState, type AssetDef, type PieceEdit } from "@/lib/map/paint/catalog";
import { outlineFromAlpha, pieceHeight, type PieceLight, type Volume } from "@/lib/map/paint/pieces";
import { imageUrl } from "./images";
import styles from "./pintar.module.sass";

/** Altura máxima das vistas (metros). */
const MAX_H = 10;

type Drag =
  | { kind: "move"; index: number; start: [number, number]; orig: Volume }
  | { kind: "size"; index: number }
  | { kind: "vertex"; index: number; vertex: number }
  | { kind: "light" }
  | { kind: "height"; index: number; edge: "top" | "bottom" }
  | { kind: "lightHeight" };

const round = (v: number, step = 0.01) => Math.round(v / step) * step;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** A extensão de uma forma na largura (para a vista de lado). */
function spanX(v: Volume): [number, number] {
  const s = v.shape;
  if (s.type === "rect") return [s.x - s.w / 2, s.x + s.w / 2];
  if (s.type === "circle") return [s.x - s.r, s.x + s.r];
  const xs = s.points.filter((_, i) => i % 2 === 0);
  return [Math.min(...xs), Math.max(...xs)];
}

export function VolumeEditor({ def, stateId, onApply, onClose }: { def: AssetDef; stateId: string; onApply: (edit: PieceEdit | null) => void; onClose: () => void }) {
  const st = pieceState(def, stateId);
  const [volumes, setVolumes] = useState<Volume[]>(() => structuredClone(st.volumes));
  const [light, setLight] = useState<PieceLight | null>(() => (st.light ? { ...st.light } : null));
  const [sel, setSel] = useState<number | null>(volumes.length ? 0 : null);
  const [aspect, setAspect] = useState(1);
  const [copied, setCopied] = useState(false);
  const url = imageUrl(st.url);
  const top = useRef<SVGSVGElement>(null);
  const side = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  // A altura da peça (o topo mais alto), usada pela luz sem altura própria.
  const height = pieceHeight(volumes, st.height);
  const lightHeight = light?.height ?? height;
  // A vista de lado se ajusta à peça: um metro acima do mais alto (no mínimo 2 m).
  const range = Math.min(MAX_H, Math.max(2, Math.ceil(Math.max(height, lightHeight) + 1)));

  // A proporção da imagem (as formas usam frações da largura e da altura).
  useEffect(() => {
    const img = new Image();
    img.onload = () => setAspect(img.naturalHeight / img.naturalWidth || 1);
    img.src = url;
  }, [url]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  // Do ponteiro para as coordenadas de cada vista.
  const svgPoint = (svg: SVGSVGElement | null, e: React.PointerEvent): [number, number] => {
    const m = svg?.getScreenCTM();
    if (!svg || !m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  /** Na vista de cima: frações da imagem (y dividido pela proporção). */
  const topPoint = (e: React.PointerEvent): [number, number] => {
    const [x, y] = svgPoint(top.current, e);
    return [clamp(x, -0.5, 0.5), clamp(y / aspect, -0.5, 0.5)];
  };
  /** Na vista de lado: metros (a vista vai de 0, embaixo, até MAX_H). */
  const sideHeight = (e: React.PointerEvent) => clamp(round(-svgPoint(side.current, e)[1], 0.05), 0, MAX_H);

  const update = (i: number, v: Volume) => setVolumes((vs) => vs.map((x, j) => (j === i ? v : x)));
  const start = (d: Drag, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = d;
    if ("index" in d) setSel(d.index);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "height") {
      const v = volumes[d.index]!;
      const h = sideHeight(e);
      update(d.index, d.edge === "top" ? { ...v, top: Math.max(h, v.bottom + 0.05) } : { ...v, bottom: Math.min(h, v.top - 0.05) });
      return;
    }
    if (d.kind === "lightHeight") {
      if (light) setLight({ ...light, height: sideHeight(e) });
      return;
    }
    const [x, y] = topPoint(e);
    if (d.kind === "light") {
      if (light) setLight({ ...light, x: round(x), y: round(y) });
      return;
    }
    const v = volumes[d.index]!;
    const s = v.shape;
    if (d.kind === "move") {
      const dx = x - d.start[0];
      const dy = y - d.start[1];
      const o = d.orig.shape;
      const shape = o.type === "poly" ? { ...o, points: o.points.map((p, i) => round(p + (i % 2 === 0 ? dx : dy))) } : { ...o, x: round(o.x + dx), y: round(o.y + dy) };
      update(d.index, { ...v, shape });
    } else if (d.kind === "size") {
      if (s.type === "rect") update(d.index, { ...v, shape: { ...s, w: round(Math.max(0.02, Math.abs(x - s.x) * 2)), h: round(Math.max(0.02, Math.abs(y - s.y) * 2)) } });
      if (s.type === "circle") update(d.index, { ...v, shape: { ...s, r: round(Math.max(0.01, Math.hypot(x - s.x, (y - s.y) * aspect))) } });
    } else if (d.kind === "vertex" && s.type === "poly") {
      const points = [...s.points];
      points[d.vertex * 2] = round(x);
      points[d.vertex * 2 + 1] = round(y);
      update(d.index, { ...v, shape: { ...s, points } });
    }
  };
  const end = () => (drag.current = null);

  const add = (shape: Volume["shape"], label: string) => {
    setVolumes((vs) => [...vs, { shape, bottom: 0, top: Math.max(0.5, round(height, 0.05)), label }]);
    setSel(volumes.length);
  };
  // Contorno automático: o "elástico" em volta da parte visível da imagem.
  const autoOutline = () => {
    const img = new Image();
    img.onload = () => {
      const w = Math.min(256, img.naturalWidth);
      const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      add({ type: "poly", points: outlineFromAlpha(ctx.getImageData(0, 0, w, h).data, w, h) }, "contorno");
    };
    img.src = url;
  };
  const code = useMemo(() => JSON.stringify({ volumes, light }, null, 2), [volumes, light]);
  const sv = sel === null ? null : volumes[sel];

  // A vista de lado: barras na largura da forma, entre o baixo e o cima (y para cima é negativo no SVG).
  const sideView = (
    <svg ref={side} className={styles.sideView} viewBox={`-0.6 ${-range - range * 0.03} 1.2 ${range * 1.06}`} preserveAspectRatio="none" onPointerMove={move} onPointerUp={end} aria-label="Vista de lado: alturas">
      {Array.from({ length: range + 1 }, (_, m) => (
        <line key={m} x1={-0.6} x2={0.6} y1={-m} y2={-m} className={styles.sideGrid} />
      ))}
      <line x1={-0.6} x2={0.6} y1={0} y2={0} className={styles.sideGround} />

      {volumes.map((v, i) => {
        const [a, b] = spanX(v);
        return (
          <g key={i} data-selected={i === sel || undefined} className={styles.sideBar}>
            <rect x={a} width={b - a} y={-v.top} height={v.top - v.bottom} onPointerDown={() => setSel(i)} />
            <rect x={a} width={b - a} y={-v.top - range * 0.02} height={range * 0.04} className={styles.sideEdge} onPointerDown={(e) => start({ kind: "height", index: i, edge: "top" }, e)} />
            <rect x={a} width={b - a} y={-v.bottom - range * 0.02} height={range * 0.04} className={styles.sideEdge} onPointerDown={(e) => start({ kind: "height", index: i, edge: "bottom" }, e)} />
          </g>
        );
      })}
      {light && <circle cx={light.x ?? 0} cy={-lightHeight} r={0.05} className={styles.lightDot} onPointerDown={(e) => start({ kind: "lightHeight" }, e)} />}
    </svg>
  );

  return (
    <div className={styles.dialogBackdrop} onPointerDown={onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={`Volumes e luz: ${def.label} (${st.label})`} onPointerDown={(e) => e.stopPropagation()}>
        <header className={styles.dialogHead}>
          <h2>
            {def.label} <span className={styles.muted}>· {st.label}</span>
          </h2>
          <p className={styles.muted}>Cada forma ocupa espaço entre duas alturas. Uma luz nessa faixa é bloqueada por ela; acima ou abaixo, passa.</p>
        </header>
        <div className={styles.editorViews}>
          <figure>
            <figcaption>De cima</figcaption>
            <svg ref={top} className={styles.topView} style={{ aspectRatio: `1 / ${aspect}` }} viewBox={`-0.55 ${-0.55 * aspect} 1.1 ${1.1 * aspect}`} onPointerMove={move} onPointerUp={end} aria-label="Vista de cima: formas">
              <image href={url} x={-0.5} y={-0.5 * aspect} width={1} height={aspect} />
              {volumes.map((v, i) => {
                const s = v.shape;
                // Suspenso (começa acima do chão, como a caçamba): outra cor, para ver de cima o que a luz baixa atravessa.
                const p = { "data-selected": i === sel || undefined, "data-suspended": v.bottom > 0 || undefined, className: styles.shape };
                // O início do arraste guarda o ponto inicial (para mover sem pular).
                const grab = (e: React.PointerEvent) => {
                  drag.current = { kind: "move", index: i, start: topPoint(e), orig: structuredClone(v) };
                  (e.target as Element).setPointerCapture(e.pointerId);
                  setSel(i);
                  e.stopPropagation();
                };
                return (
                  <g key={i}>
                    {s.type === "rect" && <rect {...p} onPointerDown={grab} x={s.x - s.w / 2} y={(s.y - s.h / 2) * aspect} width={s.w} height={s.h * aspect} />}
                    {s.type === "circle" && <circle {...p} onPointerDown={grab} cx={s.x} cy={s.y * aspect} r={s.r} />}
                    {s.type === "poly" && <polygon {...p} onPointerDown={grab} points={s.points.map((v2, j) => (j % 2 ? v2 * aspect : v2)).join(" ")} />}
                    {i === sel && s.type === "rect" && <circle className={styles.handle} cx={s.x + s.w / 2} cy={(s.y + s.h / 2) * aspect} r={0.018} onPointerDown={(e) => start({ kind: "size", index: i }, e)} />}
                    {i === sel && s.type === "circle" && <circle className={styles.handle} cx={s.x + s.r} cy={s.y * aspect} r={0.018} onPointerDown={(e) => start({ kind: "size", index: i }, e)} />}
                    {i === sel &&
                      s.type === "poly" &&
                      Array.from({ length: s.points.length / 2 }, (_, k) => <circle key={k} className={styles.handle} cx={s.points[k * 2]} cy={s.points[k * 2 + 1]! * aspect} r={0.014} onPointerDown={(e) => start({ kind: "vertex", index: i, vertex: k }, e)} />)}
                  </g>
                );
              })}
              {light && <circle className={styles.lightDot} cx={light.x ?? 0} cy={(light.y ?? 0) * aspect} r={0.025} onPointerDown={(e) => start({ kind: "light" }, e)} />}
            </svg>
          </figure>
          <figure>
            <figcaption>De lado (arraste as bordas de cima e de baixo)</figcaption>
            <div className={styles.sideWrap}>
              {sideView}
              {/* As marcas de metro, em HTML (o desenho de lado estica, o texto não pode esticar junto). */}
              {Array.from({ length: range }, (_, m) => (
                <span key={m} className={styles.sideLabel} style={{ top: `${((range * 1.03 - m) / (range * 1.06)) * 100}%` }}>
                  {m} m
                </span>
              ))}
            </div>
          </figure>
        </div>

        <div className={styles.editorPanel}>
          <div className={styles.row}>
            <button type="button" className={styles.ghost} onClick={() => add({ type: "rect", x: 0, y: 0, w: 0.3, h: 0.3 }, "bloco")}>
              + Retângulo
            </button>
            <button type="button" className={styles.ghost} onClick={() => add({ type: "circle", x: 0, y: 0, r: 0.15 }, "redondo")}>
              + Círculo
            </button>
            <button type="button" className={styles.ghost} onClick={autoOutline}>
              Contorno automático
            </button>
          </div>
          {volumes.length > 0 && (
            <div className={styles.chips} role="radiogroup" aria-label="Volumes">
              {volumes.map((v, i) => (
                <button key={i} type="button" role="radio" aria-checked={i === sel} className={styles.chip} onClick={() => setSel(i)}>
                  {v.label || `volume ${i + 1}`} · {v.bottom.toLocaleString("pt-BR")}–{v.top.toLocaleString("pt-BR")} m
                </button>
              ))}
            </div>
          )}
          {sv && sel !== null && (
            <div className={styles.group}>
              <label className={styles.field}>
                <span>Nome</span>
                <input className={styles.input} value={sv.label ?? ""} onChange={(e) => update(sel, { ...sv, label: e.target.value })} />
              </label>
              <label className={styles.field}>
                <span>De baixo: {sv.bottom.toLocaleString("pt-BR")} m</span>
                <input type="range" min={0} max={MAX_H} step={0.05} value={sv.bottom} onChange={(e) => update(sel, { ...sv, bottom: Math.min(Number(e.target.value), sv.top - 0.05) })} />
              </label>
              <label className={styles.field}>
                <span>Até em cima: {sv.top.toLocaleString("pt-BR")} m</span>
                <input type="range" min={0.05} max={MAX_H} step={0.05} value={sv.top} onChange={(e) => update(sel, { ...sv, top: Math.max(Number(e.target.value), sv.bottom + 0.05) })} />
              </label>
              <button
                type="button"
                className={styles.danger}
                onClick={() => {
                  setVolumes((vs) => vs.filter((_, j) => j !== sel));
                  setSel(null);
                }}
              >
                Tirar este volume
              </button>
            </div>
          )}
          <div className={styles.group}>
            <label className={styles.field}>
              <span>Luz da peça</span>
              <select className={styles.input} value={light?.kind ?? ""} onChange={(e) => setLight(e.target.value ? { ...(light ?? {}), kind: e.target.value } : null)}>
                <option value="">Sem luz</option>
                {LIGHTS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            {light && (
              <label className={styles.field}>
                <span>Altura da luz: {lightHeight.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m</span>
                <input type="range" min={0} max={MAX_H} step={0.05} value={lightHeight} onChange={(e) => setLight({ ...light, height: Number(e.target.value) })} />
              </label>
            )}
          </div>
        </div>

        <footer className={styles.dialogFoot}>
          <button
            type="button"
            className={styles.ghost}
            onClick={() => {
              void navigator.clipboard?.writeText(code).then(() => setCopied(true));
            }}
          >
            {copied ? "Copiado" : "Copiar como código"}
          </button>
          <button
            type="button"
            className={styles.ghost}
            onClick={() => {
              onApply(null);
              onClose();
            }}
          >
            Voltar ao original
          </button>
          <span className={styles.spacer} />
          <button type="button" className={styles.ghost} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              onApply({ volumes, light });
              onClose();
            }}
          >
            Aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}
