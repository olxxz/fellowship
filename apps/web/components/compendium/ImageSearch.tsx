"use client";

import { Button, Modal, toast } from "@fellowship/ui";
import { useEffect, useState } from "react";
import styles from "./Compendium.module.sass";

interface Result {
  id: string;
  title: string;
  thumb: string;
  credit: string;
}

/**
 * Busca de imagens livres (Openverse: Creative Commons e domínio público), sem sair do app.
 * A imagem usada guarda os créditos (título, autor e licença).
 */
export function ImageSearch({ initial, onPick, onClose }: { initial: string; onPick: (url: string, credit: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(initial);
  const [results, setResults] = useState<Result[] | null>(null);
  const [loading, setLoading] = useState(false);

  async function search(term: string) {
    if (!term.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/imagens?q=${encodeURIComponent(term)}`);
      const data = (await res.json()) as { results?: Result[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? String(res.status));
      setResults(data.results ?? []);
    } catch (err) {
      toast.error("Não foi possível buscar agora.", err instanceof Error ? err.message : "Tente de novo em instantes.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Busca inicial com o nome da entrada, ao abrir.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initial.trim()) void search(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Buscar imagem livre" description="Imagens de licença livre (Openverse). Os créditos ficam salvos na entrada.">
      <form
        className={styles.searchRow}
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
      >
        <input className={styles.input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="baú, espada, lobo… (em inglês acha mais)" aria-label="Buscar imagem" />
        <Button type="submit" variant="primary" loading={loading} loadingLabel="Buscando…">
          Buscar
        </Button>
      </form>
      {results && results.length === 0 && !loading && <p className={styles.help}>Nada encontrado. Tente em inglês (ex.: chest, sword, wolf).</p>}
      {results && results.length > 0 && (
        <ul className={styles.imageGrid}>
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                title={r.credit}
                onClick={() => onPick(r.thumb, r.credit)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.thumb} alt={r.title} loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
