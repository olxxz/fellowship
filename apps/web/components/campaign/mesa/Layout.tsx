"use client";

import { IconButton, Popover } from "@fellowship/ui";
import { useSyncExternalStore } from "react";
import styles from "./Mesa.module.sass";

/**
 * Como cada um organiza a tela da Mesa (guardado neste aparelho). Arranjos prontos em vez de arrastar livre: as
 * peças nunca caem umas em cima das outras, em qualquer tamanho de tela.
 */
export interface MesaLayout {
  /** padrão: retratos no alto à esquerda, HUD embaixo à esquerda, chat à direita. espelhado: tudo do outro lado. */
  arranjo: "padrao" | "espelhado" | "chat-esquerda";
  retratos: boolean;
  hud: boolean;
  chat: boolean;
}

const DEFAULT: MesaLayout = { arranjo: "padrao", retratos: true, hud: true, chat: true };
const KEY = "fellowship:mesa:layout";
const EVENT = "fellowship:mesa-layout";

function read(raw: string | null): MesaLayout {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<MesaLayout>) : {};
    return {
      arranjo: p.arranjo === "espelhado" || p.arranjo === "chat-esquerda" ? p.arranjo : "padrao",
      retratos: p.retratos !== false,
      hud: p.hud !== false,
      chat: p.chat !== false,
    };
  } catch {
    return DEFAULT;
  }
}

export function useMesaLayout(): [MesaLayout, (l: MesaLayout) => void] {
  const raw = useSyncExternalStore(
    (fn) => {
      window.addEventListener("storage", fn);
      window.addEventListener(EVENT, fn);
      return () => {
        window.removeEventListener("storage", fn);
        window.removeEventListener(EVENT, fn);
      };
    },
    () => {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const save = (l: MesaLayout) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
    } catch {
      // Sem armazenamento (aba anônima): fica o padrão.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [read(raw), save];
}

/** Atributos para o palco: o CSS posiciona as peças a partir deles. */
export const layoutAttrs = (l: MesaLayout) => ({
  "data-arranjo": l.arranjo,
  "data-sem-retratos": l.retratos ? undefined : "",
  "data-sem-hud": l.hud ? undefined : "",
  "data-sem-chat": l.chat ? undefined : "",
});

const ARRANJOS: Array<{ id: MesaLayout["arranjo"]; nome: string; ajuda: string }> = [
  { id: "padrao", nome: "Padrão", ajuda: "Retratos no alto à esquerda, seu personagem embaixo à esquerda, chat à direita." },
  { id: "espelhado", nome: "Espelhado", ajuda: "Retratos à direita, personagem embaixo à direita, chat à esquerda." },
  { id: "chat-esquerda", nome: "Chat à esquerda", ajuda: "Retratos à esquerda, personagem embaixo à direita, chat à esquerda." },
];

export function LayoutButton({ layout, onChange }: { layout: MesaLayout; onChange: (l: MesaLayout) => void }) {
  const set = (p: Partial<MesaLayout>) => onChange({ ...layout, ...p });
  return (
    <Popover.Root>
      <Popover.Trigger render={<IconButton variant="ghost" icon="move" label="Organizar a tela" />} />
      <Popover.Popup side="bottom" align="end" title="Organizar a tela">
        <div className={styles.layoutPanel}>
          <div className={styles.layoutChoices} role="radiogroup" aria-label="Arranjo">
            {ARRANJOS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={layout.arranjo === a.id} className={styles.layoutChoice} onClick={() => set({ arranjo: a.id })}>
                <span className={styles.layoutPreview} data-arranjo={a.id} aria-hidden="true">
                  <i data-p="retratos" />
                  <i data-p="hud" />
                  <i data-p="chat" />
                  <i data-p="barra" />
                </span>
                <strong>{a.nome}</strong>
                <span>{a.ajuda}</span>
              </button>
            ))}
          </div>
          <fieldset className={styles.layoutToggles}>
            <legend>Mostrar</legend>
            {(
              [
                ["retratos", "Retratos e câmeras"],
                ["hud", "Seu personagem (vida, mana…)"],
                ["chat", "Chat flutuante"],
              ] as const
            ).map(([k, nome]) => (
              <label key={k}>
                <input type="checkbox" checked={layout[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                {nome}
              </label>
            ))}
          </fieldset>
          <button type="button" className={styles.layoutReset} onClick={() => onChange(DEFAULT)}>
            Voltar ao padrão
          </button>
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
