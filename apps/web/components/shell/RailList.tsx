"use client";

import { type AccentColor, Button, ContextMenu, cx, Menu, Modal, playerColorStyle } from "@fellowship/ui";
import { useState, type DragEvent, type ReactNode } from "react";
import { usePref } from "@/lib/prefs";
import styles from "./Rail.module.sass";

// Ordem e grupos da barra, salvos neste navegador. Arrastar um ícone muda a ordem; soltar um ícone no meio de
// outro junta os dois num grupo (como uma pasta). Clique no grupo abre e fecha; botão direito renomeia ou desfaz.

interface Group {
  name: string;
  items: string[];
  open: boolean;
}
interface Layout {
  order: string[];
  groups: Record<string, Group>;
}

const EMPTY: Layout = { order: [], groups: {} };
const parse = (raw: string): Layout => {
  try {
    const v = JSON.parse(raw) as Layout;
    return { order: Array.isArray(v.order) ? v.order : [], groups: v.groups && typeof v.groups === "object" ? v.groups : {} };
  } catch {
    return EMPTY;
  }
};

type Slot = { kind: "item"; id: string } | { kind: "group"; id: string; group: Group };

/** Monta a lista na ordem salva: grupos no lugar deles, itens novos no fim, itens sumidos fora. */
function slots(ids: string[], layout: Layout): Slot[] {
  const known = new Set(ids);
  const grouped = new Set<string>();
  const groups: Record<string, Group> = {};
  for (const [gid, g] of Object.entries(layout.groups)) {
    const items = g.items.filter((i) => known.has(i));
    if (items.length >= 2) {
      groups[gid] = { ...g, items };
      items.forEach((i) => grouped.add(i));
    }
  }
  const out: Slot[] = [];
  const placed = new Set<string>();
  for (const key of layout.order) {
    if (key.startsWith("g:")) {
      const g = groups[key.slice(2)];
      if (g && !placed.has(key)) {
        out.push({ kind: "group", id: key.slice(2), group: g });
        placed.add(key);
      }
    } else if (known.has(key) && !grouped.has(key) && !placed.has(key)) {
      out.push({ kind: "item", id: key });
      placed.add(key);
    }
  }
  for (const gid of Object.keys(groups)) if (!placed.has(`g:${gid}`)) out.push({ kind: "group", id: gid, group: groups[gid]! });
  for (const id of ids) if (!grouped.has(id) && !placed.has(id)) out.push({ kind: "item", id });
  return out;
}

export function RailList<T extends { id: string; color: AccentColor; name: string }>({
  prefKey,
  label,
  items,
  activeId,
  render,
}: {
  prefKey: string;
  label: string;
  items: T[];
  activeId?: string;
  render: (item: T, opts: { small?: boolean }) => ReactNode;
}) {
  const [raw, setRaw] = usePref<string>(prefKey, "");
  const layout = raw ? parse(raw) : EMPTY;
  const byId = new Map(items.map((i) => [i.id, i]));
  const list = slots(
    items.map((i) => i.id),
    layout,
  );
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ key: string; mode: "before" | "after" | "merge" } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const keyOf = (s: Slot) => (s.kind === "group" ? `g:${s.id}` : s.id);
  const save = (next: Layout) => setRaw(JSON.stringify(next));
  const current = (): Layout => ({ order: list.map(keyOf), groups: Object.fromEntries(list.filter((s) => s.kind === "group").map((s) => [s.id, (s as Extract<Slot, { kind: "group" }>).group])) });

  function removeFrom(l: Layout, id: string) {
    l.order = l.order.filter((k) => k !== id);
    for (const [gid, g] of Object.entries(l.groups)) {
      g.items = g.items.filter((i) => i !== id);
      if (g.items.length < 2) {
        // Grupo com um só: desfaz e deixa o que sobrou no lugar dele.
        const idx = l.order.indexOf(`g:${gid}`);
        if (idx >= 0) l.order.splice(idx, 1, ...g.items);
        delete l.groups[gid];
      }
    }
  }

  function drop(targetKey: string, mode: "before" | "after" | "merge", inGroup?: string) {
    if (!drag || drag === targetKey) return;
    const l = current();
    removeFrom(l, drag);
    if (inGroup && l.groups[inGroup]) {
      // Dentro de um grupo aberto: ordena entre os itens dele.
      const g = l.groups[inGroup]!;
      const at = g.items.indexOf(targetKey);
      g.items.splice(at < 0 ? g.items.length : mode === "after" ? at + 1 : at, 0, drag);
    } else if (mode === "merge") {
      if (targetKey.startsWith("g:")) l.groups[targetKey.slice(2)]?.items.push(drag);
      else if (!drag.startsWith("g:")) {
        const gid = `${Object.keys(l.groups).length + 1}-${targetKey.slice(0, 6)}`;
        const idx = l.order.indexOf(targetKey);
        removeFrom(l, targetKey);
        l.groups[gid] = { name: "Grupo", items: [targetKey, drag], open: true };
        l.order.splice(idx < 0 ? l.order.length : idx, 0, `g:${gid}`);
      }
    } else {
      const idx = l.order.indexOf(targetKey);
      l.order.splice(idx < 0 ? l.order.length : mode === "after" ? idx + 1 : idx, 0, drag);
    }
    save(l);
  }

  const dragProps = (key: string, inGroup?: string, canMerge = true) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
      setDrag(key);
    },
    onDragEnd: () => {
      setDrag(null);
      setOver(null);
    },
    onDragOver: (e: DragEvent) => {
      if (!drag || drag === key) return;
      e.preventDefault();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const y = (e.clientY - r.top) / r.height;
      const mode = canMerge && !inGroup && !drag.startsWith("g:") && y > 0.3 && y < 0.7 ? "merge" : y < 0.5 ? "before" : "after";
      if (over?.key !== key || over.mode !== mode) setOver({ key, mode });
    },
    onDragLeave: () => setOver((o) => (o?.key === key ? null : o)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (over?.key === key) drop(key, over.mode, inGroup);
      setDrag(null);
      setOver(null);
    },
  });
  const overClass = (key: string) => over?.key === key && (over.mode === "merge" ? styles.dropMerge : over.mode === "before" ? styles.dropBefore : styles.dropAfter);

  return (
    <>
      <ul className={styles.list} aria-label={label}>
        {list.map((s) => {
          if (s.kind === "item") {
            const item = byId.get(s.id)!;
            return (
              <li key={s.id} className={cx(styles.dragSlot, overClass(s.id), drag === s.id && styles.dragging)} {...dragProps(s.id)}>
                {render(item, {})}
              </li>
            );
          }
          const g = s.group;
          const members = g.items.map((i) => byId.get(i)!).filter(Boolean);
          const hasActive = members.some((m) => m.id === activeId);
          const toggle = () => save({ ...current(), groups: { ...current().groups, [s.id]: { ...g, open: !g.open } } });
          return (
            <li key={`g:${s.id}`} className={cx(styles.dragSlot, overClass(`g:${s.id}`), drag === `g:${s.id}` && styles.dragging)} {...dragProps(`g:${s.id}`)}>
              <div className={cx(styles.group, g.open && styles.groupOpen)}>
                <ContextMenu.Root>
                  <ContextMenu.Trigger
                    render={
                      <button type="button" className={cx(styles.item, hasActive && !g.open && styles.active)} onClick={toggle} aria-expanded={g.open} title={g.name} aria-label={`Grupo ${g.name}`}>
                        <span className={cx(styles.icon, styles.folder)}>
                          {members.slice(0, 4).map((m) => (
                            <span key={m.id} className={styles.folderDot} style={playerColorStyle(m.color)} />
                          ))}
                        </span>
                      </button>
                    }
                  />
                  <ContextMenu.Popup>
                    <Menu.Item icon="pencil" onClick={() => setRenaming({ id: s.id, name: g.name })}>
                      Renomear grupo
                    </Menu.Item>
                    <Menu.Item
                      icon="close"
                      onClick={() => {
                        const l = current();
                        const idx = l.order.indexOf(`g:${s.id}`);
                        l.order.splice(idx, 1, ...g.items);
                        delete l.groups[s.id];
                        save(l);
                      }}
                    >
                      Desfazer grupo
                    </Menu.Item>
                  </ContextMenu.Popup>
                </ContextMenu.Root>
                {g.open && (
                  <ul className={styles.list}>
                    {members.map((m) => (
                      <li
                        key={m.id}
                        className={cx(styles.dragSlot, overClass(m.id), drag === m.id && styles.dragging)}
                        {...dragProps(m.id, s.id, false)}
                        onDragStartCapture={(e) => e.stopPropagation()}
                      >
                        {render(m, { small: true })}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {renaming && (
        <Modal open onOpenChange={(o) => !o && setRenaming(null)} title="Renomear grupo">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const l = current();
              if (l.groups[renaming.id]) l.groups[renaming.id]!.name = renaming.name.trim().slice(0, 40) || "Grupo";
              save(l);
              setRenaming(null);
            }}
            style={{ display: "flex", gap: 8 }}
          >
            <input autoFocus value={renaming.name} maxLength={40} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} style={{ flex: 1 }} />
            <Button type="submit" variant="primary">
              Salvar
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
