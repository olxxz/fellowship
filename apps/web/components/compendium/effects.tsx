"use client";

import { Button, Icon, IconButton } from "@fellowship/ui";
import styles from "./Compendium.module.sass";

/**
 * Efeitos de itens, armas, armaduras e magias:
 * - bonus: soma num atributo ou valor da ficha (ex.: +2 Força), valendo equipado ou sempre (só por ter na mochila);
 * - dano: dano extra junto do dano da arma (ex.: +1d4 fogo);
 * - gatilho: algo que acontece num momento (ex.: ao acertar, 50% de chance de queimar: 1d4 rodadas, 1d4 de dano);
 * - faixa: conforme o d20 do ataque (ex.: 15–17 soma +1d8 de dano; 18–20 é crítico, dados de dano em dobro).
 */
export type Effect =
  | { tipo: "bonus"; alvo: string; valor: number; quando: "equipado" | "sempre" }
  | { tipo: "dano"; formula: string; tipoDano?: string }
  | { tipo: "gatilho"; nome: string; quando: "acerto" | "ataque" | "turno"; chance?: number; formula?: string; duracao?: string }
  | { tipo: "faixa"; de: number; ate: number; resultado: "dano" | "critico"; formula?: string };

const WHEN: Record<string, string> = { equipado: "equipado", sempre: "sempre (na mochila)", acerto: "ao acertar", ataque: "ao atacar", turno: "a cada turno" };

export function describeEffect(e: Effect): string {
  if (e.tipo === "bonus") return `${e.valor >= 0 ? "+" : ""}${e.valor} ${e.alvo} (${WHEN[e.quando]})`;
  if (e.tipo === "dano") return `+${e.formula}${e.tipoDano ? ` ${e.tipoDano}` : ""} de dano`;
  if (e.tipo === "faixa") return `d20 ${e.de === e.ate ? e.de : `${e.de}–${e.ate}`}: ${e.resultado === "critico" ? "crítico (dados de dano em dobro)" : `+${e.formula || "1d4"} de dano`}`;
  return `${e.nome}: ${WHEN[e.quando]}${e.chance != null && e.chance < 100 ? `, ${e.chance}% de chance` : ""}${e.formula ? `, ${e.formula}` : ""}${e.duracao ? ` por ${e.duracao}` : ""}`;
}

export function EffectsList({ effects }: { effects: Effect[] }) {
  return (
    <ul className={styles.effects}>
      {effects.map((e, i) => (
        <li key={i}>
          <Icon name={e.tipo === "bonus" ? "plus" : e.tipo === "dano" || e.tipo === "faixa" ? "sword" : "flame"} size={14} />
          {describeEffect(e)}
        </li>
      ))}
    </ul>
  );
}

export function EffectsEditor({ value, onChange }: { value: Effect[]; onChange: (v: Effect[]) => void }) {
  const set = (i: number, e: Effect) => onChange(value.map((x, j) => (j === i ? e : x)));
  return (
    <fieldset className={styles.effectsEditor}>
      <legend>Efeitos</legend>
      {value.length === 0 && <p className={styles.help}>Bônus em atributos, dano extra ou algo que acontece ao acertar (como um brinco que põe fogo na arma).</p>}
      {value.map((e, i) => (
        <div key={i} className={styles.effectRow}>
          <select className={styles.input} value={e.tipo} aria-label="Tipo de efeito" onChange={(ev) => set(i, blank(ev.target.value as Effect["tipo"]))}>
            <option value="bonus">Bônus</option>
            <option value="dano">Dano extra</option>
            <option value="gatilho">Gatilho</option>
            <option value="faixa">Faixa no d20 do ataque</option>
          </select>
          {e.tipo === "bonus" && (
            <>
              <input className={styles.input} value={e.alvo} placeholder="Força, Defesa…" aria-label="Atributo" onChange={(ev) => set(i, { ...e, alvo: ev.target.value })} />
              <input className={styles.inputSm} type="number" value={e.valor} aria-label="Valor" onChange={(ev) => set(i, { ...e, valor: Number(ev.target.value) })} />
              <select className={styles.input} value={e.quando} aria-label="Quando vale" onChange={(ev) => set(i, { ...e, quando: ev.target.value as "equipado" | "sempre" })}>
                <option value="equipado">Equipado</option>
                <option value="sempre">Sempre (na mochila)</option>
              </select>
            </>
          )}
          {e.tipo === "dano" && (
            <>
              <input className={styles.input} value={e.formula} placeholder="1d4" aria-label="Fórmula" onChange={(ev) => set(i, { ...e, formula: ev.target.value })} />
              <input className={styles.input} value={e.tipoDano ?? ""} placeholder="fogo" aria-label="Tipo de dano" onChange={(ev) => set(i, { ...e, tipoDano: ev.target.value })} />
            </>
          )}
          {e.tipo === "gatilho" && (
            <>
              <input className={styles.input} value={e.nome} placeholder="Queimadura" aria-label="Nome" onChange={(ev) => set(i, { ...e, nome: ev.target.value })} />
              <select className={styles.input} value={e.quando} aria-label="Quando" onChange={(ev) => set(i, { ...e, quando: ev.target.value as "acerto" | "ataque" | "turno" })}>
                <option value="acerto">Ao acertar</option>
                <option value="ataque">Ao atacar</option>
                <option value="turno">A cada turno</option>
              </select>
              <input className={styles.inputSm} type="number" min={1} max={100} value={e.chance ?? 100} aria-label="Chance (%)" title="Chance (%)" onChange={(ev) => set(i, { ...e, chance: Number(ev.target.value) })} />
              <input className={styles.input} value={e.formula ?? ""} placeholder="1d4 dano" aria-label="Rolagem" onChange={(ev) => set(i, { ...e, formula: ev.target.value })} />
              <input className={styles.input} value={e.duracao ?? ""} placeholder="1d4 rodadas" aria-label="Duração" onChange={(ev) => set(i, { ...e, duracao: ev.target.value })} />
            </>
          )}
          {e.tipo === "faixa" && (
            <>
              <input className={styles.inputSm} type="number" min={1} max={20} value={e.de} aria-label="Do d20" title="De (d20)" onChange={(ev) => set(i, { ...e, de: Number(ev.target.value) })} />
              <input className={styles.inputSm} type="number" min={1} max={20} value={e.ate} aria-label="Até o d20" title="Até (d20)" onChange={(ev) => set(i, { ...e, ate: Number(ev.target.value) })} />
              <select className={styles.input} value={e.resultado} aria-label="O que acontece" onChange={(ev) => set(i, { ...e, resultado: ev.target.value as "dano" | "critico" })}>
                <option value="dano">Dano extra</option>
                <option value="critico">Crítico (dano em dobro)</option>
              </select>
              {e.resultado === "dano" && <input className={styles.input} value={e.formula ?? ""} placeholder="1d8" aria-label="Dano extra" onChange={(ev) => set(i, { ...e, formula: ev.target.value })} />}
            </>
          )}
          <IconButton type="button" icon="close" variant="ghost" label="Tirar efeito" onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <Button type="button" variant="ghost" icon="plus" onClick={() => onChange([...value, blank("bonus")])}>
        Adicionar efeito
      </Button>
    </fieldset>
  );
}

function blank(tipo: Effect["tipo"]): Effect {
  if (tipo === "bonus") return { tipo, alvo: "", valor: 1, quando: "equipado" };
  if (tipo === "dano") return { tipo, formula: "1d4" };
  if (tipo === "faixa") return { tipo, de: 15, ate: 17, resultado: "dano", formula: "1d8" };
  return { tipo, nome: "", quando: "acerto", chance: 100 };
}
