"use client";

import { cx } from "@fellowship/ui";
import { useId, useMemo, useRef, useState } from "react";
import { checkExpression, normKey, stripDice } from "@/lib/sheets/expr";
import type { ListInfo, VarInfo } from "@/lib/sheets/ficha/variables";
import styles from "./SheetEditor.module.sass";

const GROUP_NAMES: Record<VarInfo["grupo"], string> = { local: "Deste campo", ficha: "Da ficha", fora: "De fora da lista", moeda: "Moedas" };

/** A chave aberta antes do cursor ("{for" → "for"), ou null se não há chave aberta. */
function openBrace(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const i = before.lastIndexOf("{");
  if (i < 0 || before.lastIndexOf("}") > i) return null;
  return { start: i, query: before.slice(i + 1) };
}

/**
 * Fórmula com ajuda: ao abrir uma chave aparecem as variáveis que existem aqui (com de onde vêm), filtradas pelo
 * que se digita; setas e Enter escolhem. Embaixo, se a fórmula está bem escrita. `dice`: aceita dados (1d20).
 */
export function FormulaInput({
  label,
  value,
  onChange,
  vars,
  lists = [],
  placeholder,
  dice,
  condition,
  help,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  vars: VarInfo[];
  lists?: ListInfo[];
  placeholder?: string;
  dice?: boolean;
  /** É uma condição (vazia = sempre). */
  condition?: boolean;
  help?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const brace = caret !== null && !dismissed ? openBrace(value, caret) : null;

  const options = useMemo(() => {
    if (!brace) return [];
    const q = normKey(brace.query);
    const score = (v: VarInfo) => {
      const k = normKey(v.key);
      if (!q) return 1;
      if (k.startsWith(q)) return 3;
      if (k.includes(q)) return 2;
      if (normKey(v.de).includes(q)) return 1;
      return 0;
    };
    return vars
      .map((v) => ({ v, s: score(v) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 40)
      .map((x) => x.v);
  }, [brace, vars]);

  const status = useMemo(() => {
    const src = value.trim();
    if (!src) return null;
    const ok = checkExpression(dice ? stripDice(src) : src).ok;
    return ok ? "ok" : "erro";
  }, [value, dice]);

  const pick = (v: VarInfo) => {
    if (!brace || caret === null) return;
    const after = value.slice(caret);
    const close = after.startsWith("}") ? 1 : 0;
    const next = `${value.slice(0, brace.start)}{${v.key}}${after.slice(close)}`;
    const pos = brace.start + v.key.length + 2;
    onChange(next);
    setCaret(pos);
    setActive(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  };

  const insertBrace = () => {
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    const next = `${value.slice(0, at)}{${value.slice(at)}`;
    onChange(next);
    setDismissed(false);
    setCaret(at + 1);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + 1, at + 1);
    });
  };

  const open = !!brace && options.length > 0;
  const sync = () => setCaret(ref.current?.selectionStart ?? null);

  return (
    <div className={styles.formula}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.formulaBox}>
        <input
          ref={ref}
          className={cx(styles.input, styles.mono)}
          value={value}
          placeholder={placeholder}
          aria-label={label}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={300}
          onChange={(e) => {
            onChange(e.target.value);
            setCaret(e.target.selectionStart);
            setDismissed(false);
            setActive(0);
          }}
          onSelect={sync}
          onFocus={sync}
          onBlur={() => setTimeout(() => setCaret(null), 150)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % options.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + options.length) % options.length);
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(options[Math.min(active, options.length - 1)]!);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setDismissed(true);
            }
          }}
        />
        <button type="button" className={styles.braceButton} aria-label="Pôr uma variável" title="Pôr uma variável" onMouseDown={(e) => e.preventDefault()} onClick={insertBrace}>
          {"{ }"}
        </button>
        {open && (
          <ul className={styles.varList} id={listId} role="listbox" aria-label="Variáveis">
            {options.map((v, i) => {
              const head = i === 0 || options[i - 1]!.grupo !== v.grupo;
              return (
                <li
                  key={v.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  data-group={head ? GROUP_NAMES[v.grupo] : undefined}
                  className={styles.varOption}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(v)}
                >
                  <code>{`{${v.key}}`}</code>
                  <span>{v.de}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {status === "erro" ? (
        <span className={styles.formulaError}>Fórmula com erro: confira parênteses e chaves (variáveis vão entre chaves).</span>
      ) : help ? (
        <span className={styles.fieldHelp}>{help}</span>
      ) : condition && !value.trim() ? (
        <span className={styles.fieldHelp}>Vazio: sempre aparece.</span>
      ) : null}
      {lists.length > 0 && caret !== null && /\b(soma|contar|maior|menor|media)\($/.test(value.slice(0, caret)) && (
        <ul className={styles.listHints} aria-label="Listas">
          {lists.slice(0, 12).map((l) => (
            <li key={l.path}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const at = caret;
                  const next = `${value.slice(0, at)}${l.path})${value.slice(at)}`;
                  onChange(next);
                  requestAnimationFrame(() => {
                    ref.current?.focus();
                    const pos = at + l.path.length + 1;
                    ref.current?.setSelectionRange(pos, pos);
                  });
                }}
              >
                <code>{l.path}</code> {l.de}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
