"use client";

import { roll as rollFormula } from "@fellowship/core";
import { useEffect, useId, useRef, useState } from "react";
import type { DieSides } from "@/lib/dice/geometry";
import { FellowshipDice, type SkinId, SKINS } from "./FellowshipDice";
import styles from "./dados.module.sass";

// Laboratório de dados: as duas tecnologias candidatas lado a lado, grandes, rolando a mesma coisa.
// - A nossa (three.js + cannon-es, FellowshipDice.ts): luz de ambiente, materiais físicos, quinas chanfradas.
// - Babylon.js (@3d-dice/dice-box 1.1, a biblioteca nova do mesmo autor), com os temas oficiais.
// A nossa para no resultado sorteado aqui; a Babylon rola os próprios números.
// (A de hoje, dice-box-threejs, continua na Mesa; saiu daqui para dar espaço.)

const PRESETS = [
  { id: "d20", nome: "1d20", formula: "1d20" },
  { id: "2d20", nome: "2d20", formula: "2d20" },
  { id: "4d6", nome: "4d6", formula: "4d6" },
  { id: "set", nome: "Um de cada (d4 ao d20)", formula: "1d4+1d6+1d8+1d10+1d12+1d20" },
] as const;

const SIDES = new Set([4, 6, 8, 10, 12, 20]);

/** Temas oficiais da Babylon (pacote @3d-dice/dice-themes, MIT), copiados em public/dice-box/themes. */
const BABYLON_THEMES = [
  { id: "default", nome: "Padrão (cor do material)" },
  { id: "gemstone", nome: "Pedra preciosa (cristal)" },
  { id: "gemstoneMarble", nome: "Mármore (cristal)" },
  { id: "smooth", nome: "Liso (arredondado)" },
  { id: "rock", nome: "Rocha (arredondado)" },
  { id: "wooden", nome: "Madeira (arredondado)" },
  { id: "blueGreenMetal", nome: "Metal azul e verde (arredondado)" },
  { id: "diceOfRolling", nome: "Dice of Rolling (arredondado)" },
  { id: "smooth-pip", nome: "d6 com pintas" },
  { id: "rust", nome: "Ferrugem" },
] as const;

export function LabDados() {
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["id"]>("set");
  const [skin, setSkin] = useState<SkinId>("marfim");
  const [last, setLast] = useState<string | null>(null);
  const [theme, setTheme] = useState<(typeof BABYLON_THEMES)[number]["id"]>("gemstone");
  const ours = useRef<FellowshipDice | null>(null);
  const oursHost = useRef<HTMLDivElement>(null);
  const babylon = useRef<{ roll: (n: string, color: string, theme: string) => void } | null>(null);
  const babylonId = `babylon-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [failed, setFailed] = useState<{ ours?: string; babylon?: string }>({});

  useEffect(() => {
    let alive = true;
    let made: FellowshipDice | null = null;
    if (oursHost.current)
      FellowshipDice.create(oursHost.current).then(
        (d) => {
          if (!alive) return d.destroy();
          made = d;
          ours.current = d;
        },
        (e: unknown) => setFailed((f) => ({ ...f, ours: String(e) })),
      );
    return () => {
      alive = false;
      made?.destroy();
      ours.current = null;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { default: DiceBox } = await import("@3d-dice/dice-box");
        if (!alive) return;
        // Um canvas só: tira o de uma montagem anterior (o React monta duas vezes em desenvolvimento).
        document.querySelectorAll(`#${babylonId} canvas`).forEach((c) => c.remove());
        // Tamanho dos dados: ?escala= na URL (para testar), senão 7.
        const scale = Number(new URLSearchParams(window.location.search).get("escala")) || 7;
        // Física: a padrão da biblioteca deixa os dados lentos, como se flutuassem (gravidade 1 e muito
        // amortecimento). Aqui mais pesada e rápida; ?fisica=original volta à padrão, para comparar.
        const physics =
          new URLSearchParams(window.location.search).get("fisica") === "original"
            ? {}
            : { gravity: 3, mass: 1, friction: 0.6, restitution: 0.25, linearDamping: 0.12, angularDamping: 0.15, throwForce: 7, spinForce: 5, startingHeight: 7, settleTimeout: 3000 };
        const box = new DiceBox({ container: `#${babylonId}`, assetPath: "/dice-box/", theme: "default", scale, offscreen: true, ...physics });
        await box.init();
        // A biblioteca só entende um grupo por notação ("1d4"); "1d4+1d6" vira uma lista.
        // O tema precisa estar carregado antes de rolar (a biblioteca não espera sozinha).
        if (alive)
          babylon.current = {
            roll: (n, color, t) => void box.loadTheme(t).then(() => box.roll(n.split("+"), { theme: t, themeColor: color })),
          };
      } catch (e) {
        if (alive) setFailed((f) => ({ ...f, babylon: String(e) }));
      }
    })();
    return () => {
      alive = false;
      babylon.current = null;
      document.querySelectorAll(`#${babylonId} canvas`).forEach((c) => c.remove());
    };
  }, [babylonId]);

  useEffect(() => {
    ours.current?.setSkin(skin);
  }, [skin]);

  function rollAll() {
    const formula = PRESETS.find((p) => p.id === preset)!.formula;
    const r = rollFormula(formula);
    setLast(`${r.dice.map((d) => `d${d.sides}: ${d.value}`).join(" · ")} = ${r.total}`);
    ours.current?.setSkin(skin);
    void ours.current?.roll(r.dice.filter((d) => SIDES.has(d.sides)).map((d) => ({ sides: d.sides as DieSides, value: d.value })));
    babylon.current?.roll(formula, SKINS[skin].corpo, theme);
  }

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1>Laboratório de dados</h1>
          <p className={styles.muted}>Os dois rolam ao mesmo tempo, grandes e na qualidade máxima. O nosso para no resultado sorteado; o Babylon rola os próprios números (só para comparar o visual).</p>
        </div>
        <div className={styles.controls}>
          <label>
            Dados
            <select value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)}>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Material
            <select value={skin} onChange={(e) => setSkin(e.target.value as SkinId)}>
              {(Object.keys(SKINS) as SkinId[]).map((id) => (
                <option key={id} value={id}>
                  {SKINS[id].nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tema do Babylon
            <select value={theme} onChange={(e) => setTheme(e.target.value as typeof theme)}>
              {BABYLON_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={styles.roll} onClick={rollAll}>
            Rolar nos dois
          </button>
        </div>
      </header>
      {last && <p className={styles.result}>Sorteado: {last}</p>}
      <div className={styles.grid}>
        <section className={styles.panel}>
          <h2>Nosso (three.js)</h2>
          <p className={styles.muted}>Luz de ambiente, materiais físicos (verniz, vidro, metal), quinas chanfradas, números gravados.</p>
          <div ref={oursHost} className={styles.stage}>
            {failed.ours && <p className={styles.error}>Não abriu: {failed.ours}</p>}
          </div>
        </section>
        <section className={styles.panel}>
          <h2>Babylon.js</h2>
          <p className={styles.muted}>@3d-dice/dice-box 1.1 com os temas oficiais (física em segundo plano). No tema padrão, o material ao lado muda a cor.</p>
          <div id={babylonId} className={styles.stage}>
            {failed.babylon && <p className={styles.error}>Não abriu: {failed.babylon}</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
