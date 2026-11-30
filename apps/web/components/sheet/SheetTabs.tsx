"use client";

import type { Character } from "@fellowship/db";
import { Icon, IconButton, Menu } from "@fellowship/ui";
import styles from "./SheetTabs.module.sass";

/**
 * Fichas abertas como abas de navegador: retrato e nome, × fecha, + abre outra ficha (busca pela lista).
 * Some quando só existe uma ficha para ver.
 */
export function SheetTabs({ characters, open, active, onSelect, onClose, onOpen }: { characters: Character[]; open: string[]; active: string | null; onSelect: (id: string) => void; onClose: (id: string) => void; onOpen: (id: string) => void }) {
  const tabs = open.map((id) => characters.find((c) => c.id === id)).filter((c): c is Character => !!c);
  const rest = characters.filter((c) => !open.includes(c.id));
  if (characters.length < 2) return null;
  return (
    <div className={styles.bar} role="tablist" aria-label="Fichas abertas">
      {tabs.map((c) => (
        <div key={c.id} className={styles.tab} role="presentation" data-active={c.id === active ? "" : undefined} style={{ ["--tab" as string]: c.color }}>
          <button type="button" role="tab" aria-selected={c.id === active} className={styles.tabMain} onClick={() => onSelect(c.id)} title={c.name}>
            <span className={styles.face} style={c.portrait_url ? { backgroundImage: `url("${c.portrait_url}")` } : undefined}>
              {!c.portrait_url && c.name.charAt(0).toUpperCase()}
            </span>
            <span className={styles.name}>{c.name}</span>
          </button>
          {tabs.length > 1 && (
            <button type="button" className={styles.close} aria-label={`Fechar a ficha de ${c.name}`} onClick={() => onClose(c.id)}>
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
      ))}
      {rest.length > 0 && (
        <Menu.Root>
          <Menu.Trigger render={<IconButton icon="plus" variant="ghost" label="Abrir outra ficha" className={styles.add} />} />
          <Menu.Popup align="start">
            {rest.map((c) => (
              <Menu.Item key={c.id} icon={c.kind === "npc" ? "skull" : "person"} onClick={() => onOpen(c.id)}>
                {c.name}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
    </div>
  );
}
