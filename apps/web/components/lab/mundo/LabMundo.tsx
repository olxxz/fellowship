"use client";

import { Icon, type IconName } from "@fellowship/ui";
import { useEffect, useRef, useState } from "react";
import { cinzel, fell } from "@/lib/fonts";
import { TEXTURES, WorldMap, type WorldStyle, type WorldTool } from "./WorldMap";
import styles from "./mundo.module.sass";

// Laboratório do mapa-múndi: o mesmo mapa em dois estilos (colorido com texturas livres, e pergaminho), pintado à
// mão ou gerado por uma semente. Nada vai ao banco; "Baixar imagem" salva o PNG.

const TOOLS: Array<{ id: WorldTool; nome: string; icon: IconName }> = [
  { id: "mover", nome: "Mover a vista", icon: "move" },
  { id: "terra", nome: "Terra", icon: "mountain" },
  { id: "apagar", nome: "Mar (apagar terra)", icon: "wave" },
  { id: "grama", nome: "Campo", icon: "sun" },
  { id: "floresta", nome: "Floresta", icon: "tree" },
  { id: "deserto", nome: "Deserto", icon: "flame" },
  { id: "neve", nome: "Neve", icon: "drop" },
  { id: "rocha", nome: "Rocha", icon: "layers" },
  { id: "montanhas", nome: "Montanhas", icon: "mountain" },
  { id: "arvores", nome: "Árvores", icon: "tree" },
  { id: "rio", nome: "Rio", icon: "drop" },
  { id: "texto", nome: "Nome de lugar", icon: "pencil" },
];

const CREDITS: Record<keyof typeof TEXTURES, { nome: string; fonte: string }> = {
  praia: { nome: "Praia", fonte: "aerial_beach_01" },
  grama: { nome: "Campo", fonte: "leafy_grass" },
  floresta: { nome: "Floresta", fonte: "forest_leaves_02" },
  deserto: { nome: "Deserto", fonte: "aerial_sand" },
  neve: { nome: "Neve", fonte: "snow_field_aerial" },
  rocha: { nome: "Rocha", fonte: "aerial_rocks_02" },
};

export function LabMundo() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<WorldMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [style, setStyle] = useState<WorldStyle>("colorido");
  const [tool, setTool] = useState<WorldTool>("terra");
  const [brush, setBrush] = useState(40);
  const [seed, setSeed] = useState("Edoran");
  const [place, setPlace] = useState("Mar do Norte");
  const placeRef = useRef(place);
  useEffect(() => {
    placeRef.current = place;
  }, [place]);

  useEffect(() => {
    let alive = true;
    let made: WorldMap | null = null;
    if (host.current)
      WorldMap.create(host.current, {
        onText: (x, y) => map.current?.addLabel(placeRef.current, x, y),
        fonts: { colorido: cinzel.style.fontFamily, pergaminho: fell.style.fontFamily },
      }).then(
        (m) => {
          if (!alive) return m.destroy();
          made = m;
          map.current = m;
          setReady(true);
        },
        (e: unknown) => setFailed(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      alive = false;
      made?.destroy();
      map.current = null;
    };
  }, []);

  useEffect(() => map.current?.setStyle(style), [style, ready]);
  useEffect(() => map.current?.setTool(tool), [tool, ready]);
  useEffect(() => map.current?.setBrush(brush), [brush, ready]);

  async function download() {
    const blob = await map.current?.exportPng();
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mapa-${seed || "mundo"}-${style}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <main className={styles.page}>
      <aside className={styles.side}>
        <h1>Mapa-múndi</h1>
        <div className={styles.styles} role="radiogroup" aria-label="Estilo">
          {(["colorido", "pergaminho"] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={style === s} className={styles.styleBtn} onClick={() => setStyle(s)}>
              {s === "colorido" ? "Colorido" : "Pergaminho"}
            </button>
          ))}
        </div>

        <section className={styles.group}>
          <h2>Pincel</h2>
          <div className={styles.tools}>
            {TOOLS.map((t) => (
              <button key={t.id} type="button" className={styles.tool} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                <Icon name={t.icon} size={16} />
                {t.nome}
              </button>
            ))}
          </div>
          <label className={styles.field}>
            Tamanho do pincel: {brush}
            <input type="range" min={8} max={160} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
          </label>
          {tool === "texto" && (
            <label className={styles.field}>
              Nome (clique no mapa para pôr)
              <input className={styles.input} value={place} maxLength={40} onChange={(e) => setPlace(e.target.value)} />
            </label>
          )}
        </section>

        <section className={styles.group}>
          <h2>Começar</h2>
          <div className={styles.row}>
            <input className={styles.input} value={seed} maxLength={30} aria-label="Semente do continente" onChange={(e) => setSeed(e.target.value)} />
            <button type="button" className={styles.primary} onClick={() => map.current?.generate(seed || "Edoran")}>
              Gerar continente
            </button>
          </div>
          <div className={styles.row}>
            <button type="button" className={styles.ghost} onClick={() => map.current?.clear()}>
              Só mar
            </button>
            <button type="button" className={styles.ghost} onClick={() => void download()}>
              Baixar imagem
            </button>
          </div>
          <p className={styles.muted}>Mesma semente, mesmo continente. Roda do mouse dá zoom; o botão do meio (ou Mover) arrasta a vista.</p>
        </section>

        <section className={styles.group}>
          <h2>Texturas livres</h2>
          <p className={styles.muted}>
            Do <a href="https://polyhaven.com/textures" target="_blank" rel="noreferrer">Poly Haven</a>, licença CC0 (domínio público): dá para usar no app sem pedir nem creditar (creditamos mesmo assim).
          </p>
          <ul className={styles.textures}>
            {(Object.keys(TEXTURES) as Array<keyof typeof TEXTURES>).map((k) => (
              <li key={k}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={TEXTURES[k].url} alt="" width={64} height={64} />
                <span>
                  <strong>{CREDITS[k].nome}</strong>
                  <a href={`https://polyhaven.com/a/${CREDITS[k].fonte}`} target="_blank" rel="noreferrer">
                    {CREDITS[k].fonte}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </aside>
      <div ref={host} className={styles.canvas}>
        {!ready && !failed && <p className={styles.loading}>Abrindo o mapa…</p>}
        {failed && <p className={styles.loading}>Não abriu: {failed}</p>}
      </div>
    </main>
  );
}
