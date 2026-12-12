"use client";

// Nova peça do Cenário (Forja: seus arquivos): o nome, o tipo, a largura em quadrados e uma imagem por estado (a
// primeira é a peça como ela entra no mapa; as outras, os estados: o baú aberto, o lobo dormindo). As imagens sobem
// para a pasta do autor no Cenário; a peça vai para map_pieces. Volumes e luz se ajustam depois, no editor de volumes.

import { useState } from "react";
import type { AssetKind } from "@/lib/map/paint/catalog";
import { getBrowserClient } from "@/lib/supabase/client";
import { prepareObjectImage, uploadPublic } from "@/lib/upload";
import styles from "./PieceCatalog.module.sass";

const KINDS: Array<{ id: AssetKind; label: string }> = [
  { id: "objeto", label: "Objeto (fica junto das coisas: baú, carroça, criatura)" },
  { id: "detalhe", label: "Detalhe do chão (tapete, folhas, pedrinhas)" },
  { id: "estrutura", label: "Construção (tenda, cabana pronta)" },
  { id: "arvore", label: "Copa de árvore (por cima de tudo)" },
];

interface StateDraft {
  label: string;
  file: File | null;
}

/** Um id simples para o estado, a partir do nome ("Aberto" → "aberto"). */
const slug = (s: string, i: number) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || `estado-${i + 1}`;

export function NewPieceForm({ spaces, onCreated, onCancel }: { spaces: Array<{ id: string; name: string }>; onCreated: (id: string) => void; onCancel: () => void }) {
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AssetKind>("objeto");
  const [size, setSize] = useState(1);
  const [states, setStates] = useState<StateDraft[]>([{ label: "Padrão", file: null }]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function save() {
    if (!spaceId || !name.trim() || states.some((s) => !s.file)) {
      setMsg("Falta o nome ou a imagem de algum estado.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const db = getBrowserClient();
      const { data: user } = await db.auth.getUser();
      if (!user.user) throw new Error("Entre na sua conta.");
      const folder = `${spaceId}/personagens/${user.user.id}`;
      const uploaded = [];
      for (const [i, s] of states.entries()) {
        const url = await uploadPublic("cenarios", folder, "peca", await prepareObjectImage(s.file!));
        uploaded.push({ id: slug(s.label, i), label: s.label.trim() || `Estado ${i + 1}`, url });
      }
      const { data, error } = await db.rpc("save_map_piece", { p_id: null, p_space: spaceId, p_name: name.trim(), p_kind: kind, p_size: size, p_data: { states: uploaded, volumes: [] } });
      if (error) throw new Error(error.message);
      onCreated(data as string);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não deu para criar a peça.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <h3>Nova peça</h3>
      <label className={styles.field}>
        <span>Cenário</span>
        <select className={styles.search} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Nome</span>
        <input className={styles.search} value={name} maxLength={60} placeholder="Baú do pirata, Goblin arqueiro…" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>Tipo</span>
        <select className={styles.search} value={kind} onChange={(e) => setKind(e.target.value as AssetKind)}>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Largura da imagem: {size.toLocaleString("pt-BR")} quadrados (1 quadrado = 1,5 m)</span>
        <input type="range" min={0.25} max={10} step={0.25} value={size} onChange={(e) => setSize(Number(e.target.value))} />
      </label>
      <p className={styles.muted}>Imagens vistas de cima, com fundo transparente (PNG ou WebP). Uma por estado; a primeira é a que entra no mapa.</p>
      {states.map((s, i) => (
        <div key={i} className={styles.stateRow}>
          <input
            className={styles.search}
            value={s.label}
            maxLength={30}
            aria-label={`Nome do estado ${i + 1}`}
            onChange={(e) => setStates((st) => st.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
          />
          <input type="file" accept="image/png,image/webp" aria-label={`Imagem do estado ${i + 1}`} onChange={(e) => setStates((st) => st.map((x, j) => (j === i ? { ...x, file: e.target.files?.[0] ?? null } : x)))} />
          {i > 0 && (
            <button type="button" className={styles.chip} onClick={() => setStates((st) => st.filter((_, j) => j !== i))}>
              Tirar
            </button>
          )}
        </div>
      ))}
      {states.length < 12 && (
        <button type="button" className={styles.chip} onClick={() => setStates((st) => [...st, { label: "", file: null }])}>
          + Estado
        </button>
      )}
      {msg && (
        <p className={styles.muted} role="status">
          {msg}
        </p>
      )}
      <div className={styles.formActions}>
        <button type="button" className={styles.chip} onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
        <button type="button" className={styles.primary} onClick={() => void save()} disabled={busy || spaces.length === 0}>
          {busy ? "Enviando…" : "Criar peça"}
        </button>
      </div>
    </div>
  );
}
