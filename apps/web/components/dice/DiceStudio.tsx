"use client";

import { Button, ColorPicker, cx } from "@fellowship/ui";
import { DEFAULT_DICE, DICE_FONTS, DICE_MATERIALS, DICE_PRESETS, DICE_SYMBOLS, DICE_TEXTURES, type DicePrefs, parseDicePrefs } from "@/lib/dice3d";
import { usePref } from "@/lib/prefs";
import { DicePreview } from "./DicePreview";
import styles from "./Dice.module.sass";

/** Cor de exemplo para "a cor de quem rolou" na prévia. */
const SAMPLE = "#3d6e8f";

/**
 * Área de dados: cada parte do estilo se escolhe separada (fonte, cor, material, textura, símbolo, críticos e som)
 * e a prévia rola de novo a cada mudança. Também há combinações prontas, como a da saga do Sino de Vel.
 */
export function DiceStudio() {
  const [raw, setRaw] = usePref<string>("dados", "");
  const prefs = parseDicePrefs(raw || null);
  const set = (patch: Partial<DicePrefs>) => setRaw(JSON.stringify({ ...prefs, ...patch }));

  const chip = (on: boolean) => cx(styles.chip, on && styles.chipOn);

  return (
    <div className={styles.studio}>
      <div className={styles.studioPreview}>
        <DicePreview prefs={prefs} color={SAMPLE} big tests />
        <p className={styles.help}>Na Mesa, os seus dados rolam assim para todo mundo. Com “cor de quem rolou”, cada personagem rola na própria cor.</p>
      </div>

      <div className={styles.studioControls}>
        <section className={styles.group}>
          <h2 className={styles.h2}>Combinações prontas</h2>
          <div className={styles.presets}>
            {DICE_PRESETS.map((p) => (
              <button key={p.id} type="button" className={styles.preset} onClick={() => set(p.prefs)}>
                <span className={styles.swatch} style={{ background: p.prefs.cor ?? SAMPLE, color: p.prefs.numeros ?? "#fff" }}>
                  {p.prefs.simbolo || "20"}
                </span>
                <span>
                  <strong>{p.nome}</strong>
                  {p.saga && <span className={styles.badge}>Saga</span>}
                  <span className={styles.help}>{p.descricao}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Fonte dos números</h2>
          <div className={styles.options}>
            {DICE_FONTS.map((f) => (
              <label key={f.id} className={cx(styles.option, prefs.fonte === f.id && styles.optionOn)}>
                <input type="radio" name="fonte" checked={prefs.fonte === f.id} onChange={() => set({ fonte: f.id })} />
                <span>
                  <strong className={f.id !== "classica" ? styles.terminal : undefined}>{f.nome}</strong>
                  <span className={styles.help}>{f.descricao}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Cor</h2>
          <div className={styles.chips}>
            <button type="button" className={chip(prefs.cor === null)} onClick={() => set({ cor: null })}>
              Cor de quem rolou
            </button>
            <button type="button" className={chip(prefs.cor !== null)} onClick={() => set({ cor: prefs.cor ?? "#7a1e2b" })}>
              Escolher uma cor
            </button>
          </div>
          {prefs.cor !== null && <ColorPicker label="Cor do dado" value={prefs.cor} onChange={(cor) => set({ cor })} />}
          <div className={styles.chips}>
            <button type="button" className={chip(prefs.numeros === null)} onClick={() => set({ numeros: null })}>
              Números automáticos
            </button>
            <button type="button" className={chip(prefs.numeros !== null)} onClick={() => set({ numeros: prefs.numeros ?? "#ffffff" })}>
              Escolher a cor dos números
            </button>
          </div>
          {prefs.numeros !== null && <ColorPicker label="Cor dos números" value={prefs.numeros} onChange={(numeros) => set({ numeros })} />}
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Material</h2>
          <div className={styles.chips}>
            {DICE_MATERIALS.map((m) => (
              <button key={m.id} type="button" className={chip(prefs.material === m.id)} onClick={() => set({ material: m.id })}>
                {m.nome}
              </button>
            ))}
          </div>
          <p className={styles.help}>Vidro e metal refletem um estúdio de luz (mapa de reflexo); o vidro também fica translúcido.</p>
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Textura</h2>
          <div className={styles.chips}>
            {DICE_TEXTURES.map((t) => (
              <button key={t.id} type="button" className={chip(prefs.textura === t.id)} onClick={() => set({ textura: t.id })}>
                {t.nome}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Símbolo no maior número</h2>
          <p className={styles.help}>O 20 do d20 (e o maior de cada dado) vira um símbolo seu.</p>
          <div className={styles.chips}>
            {DICE_SYMBOLS.map((s) => (
              <button key={s || "nenhum"} type="button" className={chip(prefs.simbolo === s)} onClick={() => set({ simbolo: s })}>
                {s || "Número"}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.group}>
          <h2 className={styles.h2}>Efeitos e som</h2>
          <label className={styles.switchRow}>
            <input type="checkbox" role="switch" checked={prefs.criticos} onChange={(e) => set({ criticos: e.target.checked })} />
            <span>
              Crítico e falha <span className={styles.help}>O dado acende no 20 natural e racha no 1 natural.</span>
            </span>
          </label>
          <label className={styles.switchRow}>
            <input type="checkbox" role="switch" checked={prefs.som} onChange={(e) => set({ som: e.target.checked })} />
            <span>
              Som <span className={styles.help}>Barulho dos dados na mesa.</span>
            </span>
          </label>
          {prefs.som && (
            <label className={styles.range}>
              Volume
              <input type="range" min={0} max={100} value={prefs.volume} onChange={(e) => set({ volume: Number(e.target.value) })} />
            </label>
          )}
        </section>

        <div>
          <Button icon="close" onClick={() => setRaw(JSON.stringify(DEFAULT_DICE))}>
            Voltar ao padrão
          </Button>
        </div>
      </div>
    </div>
  );
}
