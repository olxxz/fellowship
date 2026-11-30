"use client";

import { Icon, type IconName } from "@fellowship/ui";
import Link from "next/link";
import { DICE_FONTS, parseDicePrefs } from "@/lib/dice3d";
import { usePref } from "@/lib/prefs";
import { applyTheme, type ThemeChoice } from "@/lib/theme";
import styles from "./Settings.module.sass";

const OPTIONS: Array<[ThemeChoice, string, IconName]> = [
  ["dark", "Escuro", "moon"],
  ["light", "Claro", "sun"],
  ["system", "Seguir o sistema", "screen"],
];

/** Tema do app (salvo neste aparelho). Aplicar recarrega o app inteiro, para a barra do navegador acompanhar. */
export function AppearanceSettings() {
  const [theme, setTheme] = usePref<ThemeChoice>("tema", "system");
  const [diceRaw] = usePref<string>("dados", "");
  const dice = parseDicePrefs(diceRaw || null);
  return (
    <>
      <div className={styles.field} role="radiogroup" aria-label="Tema">
        {OPTIONS.map(([value, label, icon]) => (
          <label key={value} className={styles.switchRow}>
            <input
              type="radio"
              name="tema"
              checked={theme === value}
              onChange={() => {
                setTheme(value);
                applyTheme(value);
                setTimeout(() => window.location.reload(), 120);
              }}
            />
            <span className={styles.label} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Icon name={icon} size={18} /> {label}
            </span>
          </label>
        ))}
      </div>
      <div className={styles.field}>
        <span className={styles.label}>Dados</span>
        <span className={styles.help}>Fonte dos números ({DICE_FONTS.find((f) => f.id === dice.fonte)?.nome}), cor, material, textura, símbolo, críticos e som.</span>
        <Link href="/dados" className={styles.help}>
          Abrir a área de dados
        </Link>
      </div>
    </>
  );
}
