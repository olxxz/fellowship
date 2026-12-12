"use client";

// O catálogo de peças da Forja: tudo o que o editor de mapas sabe pôr, com os estados de cada peça (a fogueira acesa
// e apagada, o lobo parado e dormindo) e o editor de volumes e luz (o mesmo do editor de mapas). Os ajustes ficam no
// navegador, no mesmo lugar que o editor de mapas lê.

import { Icon } from "@fellowship/ui";
import { useEffect, useMemo, useState } from "react";
import { ASSETS, assetById, isSpacePiece, pieceState, registerPieces, unregisterPiece, type AssetDef, type AssetKind, type PieceEdit } from "@/lib/map/paint/catalog";
import { stateList } from "@/lib/map/paint/pieces";
import { getBrowserClient } from "@/lib/supabase/client";
import { NewPieceForm } from "./NewPieceForm";
import { loadSpacePieces, rowToDef, type PieceRow } from "./spacePieces";
import { imageUrl } from "@/components/lab/pintar/images";
import { applyStoredEdits, storeEdit } from "@/components/lab/pintar/pieceEdits";
import { VolumeEditor } from "@/components/lab/pintar/VolumeEditor";
import styles from "./PieceCatalog.module.sass";

const KINDS: Array<{ id: AssetKind | "todos" | "cenario"; label: string }> = [
  { id: "todos", label: "Todas" },
  { id: "cenario", label: "Do Cenário" },
  { id: "objeto", label: "Objetos" },
  { id: "arvore", label: "Árvores" },
  { id: "estrutura", label: "Construções" },
  { id: "detalhe", label: "Detalhes" },
];

export function PieceCatalog() {
  const [kind, setKind] = useState<AssetKind | "todos" | "cenario">("todos");
  // As peças do Cenário (do banco), os Cenários da pessoa e o formulário de peça nova.
  const [rows, setRows] = useState<PieceRow[]>([]);
  const [spaces, setSpaces] = useState<Array<{ id: string; name: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AssetDef>(ASSETS[0]!);
  const [stateId, setStateId] = useState(stateList(ASSETS[0]!)[0]!.id);
  const [editing, setEditing] = useState(false);
  // Os ajustes guardados entram no catálogo ao abrir; `version` redesenha depois de editar.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    applyStoredEdits();
    void loadSpacePieces().then((r) => {
      setRows(r);
      setVersion((v) => v + 1);
    });
    try {
      void getBrowserClient()
        .from("spaces")
        .select("id, name")
        .order("name")
        .then(({ data }) => setSpaces(data ?? []));
    } catch {
      // Sem as chaves do banco: só o catálogo do app.
    }
  }, []);

  /** Recarrega as peças do Cenário e escolhe uma (a recém-criada). */
  async function reload(select?: string) {
    const r = await loadSpacePieces();
    setRows(r);
    setVersion((v) => v + 1);
    const def = select ? assetById(select) : undefined;
    if (def) {
      setSelected(def);
      setStateId(stateList(def)[0]!.id);
    }
  }

  const rowOf = (def: AssetDef) => rows.find((r) => `p:${r.id}` === def.id);

  /** Os volumes e a luz de uma peça do Cenário vão para o banco (no estado escolhido; null volta a vazio). */
  async function saveSpaceEdit(def: AssetDef, state: string, edit: PieceEdit | null) {
    const row = rowOf(def);
    if (!row) return;
    const data = structuredClone(row.data);
    const target = data.states.length > 1 ? data.states.find((x) => x.id === state) : null;
    if (target) {
      target.volumes = edit?.volumes ?? [];
      target.light = edit?.light ?? null;
    } else {
      data.volumes = edit?.volumes ?? [];
      data.light = edit?.light ?? null;
    }
    const { error } = await getBrowserClient().rpc("save_map_piece", { p_id: row.id, p_space: row.space_id, p_name: row.name, p_kind: row.kind, p_size: row.size, p_data: data });
    if (error) return setMsg(error.message);
    const next = { ...row, data };
    setRows((rs) => rs.map((r) => (r.id === row.id ? next : r)));
    registerPieces([rowToDef(next)]);
    setSelected(rowToDef(next));
    setMsg("Volumes e luz salvos no Cenário.");
  }

  async function removeSpacePiece(def: AssetDef) {
    const row = rowOf(def);
    if (!row || !window.confirm(`Apagar a peça "${row.name}" do Cenário? Os mapas que a usam ficam sem ela.`)) return;
    const { error } = await getBrowserClient().rpc("delete_map_piece", { p_id: row.id });
    if (error) return setMsg(error.message);
    unregisterPiece(def.id);
    setRows((rs) => rs.filter((r) => r.id !== row.id));
    setSelected(ASSETS[0]!);
    setStateId(stateList(ASSETS[0]!)[0]!.id);
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ASSETS.filter((a) => (kind === "todos" || (kind === "cenario" ? isSpacePiece(a.id) : a.kind === kind)) && (!q || a.label.toLowerCase().includes(q)));
    // `version`: a lista muda quando as peças do Cenário chegam ou mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, query, version]);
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
          {spaces.length > 0 && (
            <button type="button" className={styles.primary} onClick={() => setCreating(true)}>
              <Icon name="plus" size={16} /> Nova peça
            </button>
          )}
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
                {isSpacePiece(a.id) ? "do Cenário · " : ""}
                {stateList(a).length > 1 ? `${stateList(a).length} estados` : ""}
                {pieceState(a).light ? (stateList(a).length > 1 ? " · luz" : "luz") : ""}
              </small>
            </button>
          ))}
          {shown.length === 0 && <p className={styles.muted}>Nenhuma peça com esse nome.</p>}
        </div>
      </div>

      {creating ? (
        <aside className={styles.detail} aria-label="Nova peça">
          <NewPieceForm
            spaces={spaces}
            onCancel={() => setCreating(false)}
            onCreated={(id) => {
              setCreating(false);
              setKind("cenario");
              void reload(`p:${id}`);
            }}
          />
        </aside>
      ) : (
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
        {isSpacePiece(selected.id) ? (
          <>
            <p className={styles.muted}>Peça do Cenário: os ajustes ficam no banco e valem para todo o grupo.</p>
            <button type="button" className={styles.chip} onClick={() => void removeSpacePiece(selected)}>
              Apagar a peça
            </button>
          </>
        ) : (
          <p className={styles.muted}>Os ajustes valem para este estado e ficam neste navegador (o editor de mapas usa os mesmos).</p>
        )}
        {msg && (
          <p className={styles.muted} role="status">
            {msg}
          </p>
        )}
      </aside>
      )}

      {editing && (
        <VolumeEditor
          def={selected}
          stateId={st.id}
          onClose={() => setEditing(false)}
          onApply={(edit) => {
            if (isSpacePiece(selected.id)) void saveSpaceEdit(selected, st.id, edit);
            else storeEdit(selected.id, st.id, edit);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
