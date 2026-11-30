"use client";

import { DiceError, roll, type RollResult } from "@fellowship/core";
import { Button, cx } from "@fellowship/ui";
import { useEffect, useState } from "react";
import styles from "./Help.module.sass";

/** Testador: escreve a fórmula, vê como o app entende e rola de mentira (aqui no navegador, sem gravar nada). */
export function FormulaTester({ initial = "2d20kh1 + 5" }: { initial?: string }) {
  const [formula, setFormula] = useState(initial);
  const [result, setResult] = useState<RollResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Os exemplos da página mandam a fórmula por um evento: troca e testa na hora.
  useEffect(() => {
    const on = (e: Event) => {
      const f = (e as CustomEvent<string>).detail;
      setFormula(f);
      run(f);
    };
    window.addEventListener("fellowship:formula", on);
    return () => window.removeEventListener("fellowship:formula", on);
  });

  function run(f = formula) {
    try {
      setResult(roll(f));
      setError(null);
    } catch (e) {
      setResult(null);
      setError(e instanceof DiceError ? e.message : "Não entendi a fórmula.");
    }
  }

  return (
    <div className={styles.tester} id="testar">
      <form
        className={styles.testerForm}
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <input className={styles.testerInput} value={formula} onChange={(e) => setFormula(e.target.value)} aria-label="Fórmula para testar" spellCheck={false} />
        <Button type="submit" variant="primary" icon="dice">
          Testar
        </Button>
      </form>
      {error && <p className={styles.testerError}>{error}</p>}
      {result && (
        <div className={styles.testerResult}>
          <span className={styles.total}>{result.total}</span>
          <span className={styles.testerFormula}>{result.formula}</span>
          <span className={styles.dice}>
            {result.dice.map((d, i) => (
              <span key={i} className={cx(styles.die, d.discarded && styles.dieOff)} title={d.discarded ? "Descartado" : "Somado"}>
                <small>d{d.sides}</small>
                {d.value}
              </span>
            ))}
            {result.modifier !== 0 && <span className={styles.mod}>{result.modifier > 0 ? `+${result.modifier}` : result.modifier}</span>}
          </span>
          {result.critical && <span className={styles.crit}>{result.critical.label}</span>}
        </div>
      )}
    </div>
  );
}

/** Exemplo clicável: põe a fórmula no testador e rola. */
export function Try({ f }: { f: string }) {
  return (
    <button
      type="button"
      className={styles.code}
      onClick={() => {
        window.dispatchEvent(new CustomEvent("fellowship:formula", { detail: f }));
        document.getElementById("testar")?.scrollIntoView({ block: "nearest" });
      }}
      title="Testar esta fórmula"
    >
      {f}
    </button>
  );
}
