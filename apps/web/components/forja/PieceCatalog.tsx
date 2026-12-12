"use client";

// O catálogo de peças da Forja: tudo o que o editor de mapas sabe pôr, com os estados de cada peça (a fogueira acesa
// e apagada, o lobo parado e dormindo) e o editor de volumes e luz (o mesmo do editor de mapas). Os ajustes ficam no
// navegador, no mesmo lugar que o editor de mapas lê.

import { Icon } from "@fellowship/ui";
import { useEffect, useMemo, useState } from "react";
import { ASSETS, pieceState, type AssetDef, type AssetKind } from "@/lib/map/paint/catalog";
import { stateList } from "@/lib/map/paint/pieces";
import { imageUrl } from "@/components/lab/pintar/images";
import { applyStoredEdits, storeEdit } from "@/components/lab/pintar/pieceEdits";
import { VolumeEditor } from "@/components/lab/pintar/VolumeEditor";
import styles from "./PieceCatalog.module.sass";

const KINDS: Array<{ id: AssetKind | "todos"; label: string }> = [
  { id: "todos", label: "Todas" },
  { id: "objeto", label: "Objetos" },
  { id: "arvore", label: "Árvores" },
  { id: "estrutura", label: "Construções" },
  { id: "detalhe", label: "Detalhes" },
];

export function PieceCatalog() {
  const [kind, setKind] = useState<AssetKind | "todos">("todos");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AssetDef>(ASSETS[0]!);
  const [stateId, setStateId] = useState(stateList(ASSETS[0]!)[0]!.id);
  const [editing, setEditing] = useState(false);
  // Os ajustes guardados entram no catálogo ao abrir; `version` redesenha depois de editar.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    applyStoredEdits();
    queueMicrotask(() => setVersion((v) => v + 1));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ASSETS.filter((a) => (kind === "todos" || a.kind === kind) && (!q || a.label.toLowerCase().includes(q)));
  }, [kind, query]);
  const st = pieceState(selected, stateId);
  const states = stateList(selected);

  return (
    <div className={styles.wrap} data-version={version}>
      <div className={styles.list}>
        <div className={styles.filters}>
          <div className={styles.chips} role="radiogroup" aria-label="Tipo de peça">
            {KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={styles.chip} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <input className={styles.search} value={query} placeholder="Buscar peça" aria-label="Buscar peça" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className={styles.grid}>
          {shown.map((a) => (
            <button
              key={a.id}
              type="button"
              className={styles.piece}
              aria-pressed={a.id === selected.id}
              onClick={() => {
                setSelected(a);
                setStateId(stateList(a)[0]!.id);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(a.url)} alt="" />
              <span>{a.label}</span>
              <small>
                {stateList(a).length > 1 ? `${stateList(a).length} estados` : ""}
                {pieceState(a).light ? (stateList(a).length > 1 ? " · luz" : "luz") : ""}
              </small>
            </button>
          ))}
          {shown.length === 0 && <p className={styles.muted}>Nenhuma peça com esse nome.</p>}
        </div>
      </div>

      <aside className={styles.detail} aria-label={`Peça: ${selected.label}`}>
        <div className={styles.preview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl(st.url)} alt={`${selected.label} (${st.label})`} />
        </div>
        <h3>{selected.label}</h3>
        {states.length > 1 && (
          <div className={styles.chips} role="radiogroup" aria-label="Estado">
            {states.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s.id === st.id} className={styles.chip} onClick={() => setStateId(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        <dl className={styles.facts}>
          <dt>Tamanho</dt>
          <dd>{selected.size.toLocaleString("pt-BR")} quadrados de largura</dd>
          <dt>Altura</dt>
          <dd>{st.height.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m</dd>
          <dt>Volumes</dt>
          <dd>{st.volumes.length ? st.volumes.map((v) => `${v.label ?? "volume"} (${v.bottom}–${v.top} m)`).join(", ") : "nenhum (a luz passa)"}</dd>
          <dt>Luz</dt>
          <dd>{st.light ? `${st.light.kind}${st.light.height !== undefined ? ` a ${st.light.height} m` : ""}` : "não tem"}</dd>
          {selected.tint !== undefined && (
            <>
              <dt>Cor</dt>
              <dd>em cinza, para tingir com qualquer cor</dd>
            </>
          )}
        </dl>
        <button type="button" className={styles.primary} onClick={() => setEditing(true)}>
          <Icon name="layers" size={16} /> Volumes e luz…
        </button>
        <p className={styles.muted}>Os ajustes valem para este estado e ficam neste navegador (o editor de mapas usa os mesmos).</p>
      </aside>

      {editing && (
        <VolumeEditor
          def={selected}
          stateId={st.id}
          onClose={() => setEditing(false)}
          onApply={(edit) => {
            storeEdit(selected.id, st.id, edit);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
