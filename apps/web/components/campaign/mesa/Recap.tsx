"use client";

import { Button, toast } from "@fellowship/ui";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";

const RECAP_MAX = 2000;

/** Chave do "já li": muda se o mestre reescrever o resumo (aí aparece de novo). */
const seenKey = (sessionId: string, recap: string) => {
  let h = 0;
  for (let i = 0; i < recap.length; i++) h = (Math.imul(31, h) + recap.charCodeAt(i)) | 0;
  return `fellowship:anteriormente:${sessionId}:${h}`;
};

function readSeen(key: string) {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/**
 * O "Anteriormente em…" da sessão aberta, lido à parte (a Mesa segue de pé se a coluna ainda não existir).
 * `version` muda quando as sessões mudam (o mestre reescreveu): lê de novo.
 */
export function useSessionRecap(sessionId: string | null, version: number) {
  const [recap, setRecap] = useState<{ sessionId: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    void getBrowserClient()
      .from("campaign_sessions")
      .select("recap")
      .eq("id", sessionId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive && !error) setRecap({ sessionId, text: (data as { recap: string | null } | null)?.recap ?? null });
      });
    return () => {
      alive = false;
    };
  }, [sessionId, version]);
  const text = recap && recap.sessionId === sessionId ? recap.text : null;
  return { text, set: (t: string | null) => sessionId && setRecap({ sessionId, text: t }) };
}

/** O card no palco: aparece para cada um até fechar; o mestre pode reescrever. */
export function RecapCard({ campaignId, campaignName, sessionId, text, isMaster, onSaved }: { campaignId: string; campaignName: string; sessionId: string; text: string; isMaster: boolean; onSaved: (t: string | null) => void }) {
  const key = seenKey(sessionId, text);
  const [closed, setClosed] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [saving, setSaving] = useState(false);
  // O card só aparece depois da leitura no navegador (nunca no HTML do servidor), então dá para ler o "já li" aqui.
  if (closed === key || readSeen(key)) return null;

  const close = () => {
    setClosed(key);
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Sem armazenamento (aba anônima): fecha só agora.
    }
  };

  const save = async () => {
    setSaving(true);
    const { error } = await getBrowserClient().rpc("set_session_recap", { p_campaign: campaignId, p_recap: draft });
    setSaving(false);
    if (error) return void toast.error(error.message && !/^(JWT|permission)/i.test(error.message) ? error.message : "Não foi possível salvar.");
    setEditing(false);
    onSaved(draft.trim() || null);
  };

  return (
    <section className={styles.recap} aria-labelledby="anteriormente-titulo">
      <h2 id="anteriormente-titulo" className={styles.recapTitle}>
        Anteriormente em {campaignName}…
      </h2>
      {editing ? (
        <textarea className={styles.recapInput} value={draft} maxLength={RECAP_MAX} rows={6} aria-label="Anteriormente em…" onChange={(e) => setDraft(e.target.value)} autoFocus />
      ) : (
        <p className={styles.recapText}>{text}</p>
      )}
      <div className={styles.recapActions}>
        {isMaster &&
          (editing ? (
            <>
              <Button variant="ghost" disabled={saving} onClick={() => (setEditing(false), setDraft(text))}>
                Cancelar
              </Button>
              <Button variant="primary" loading={saving} loadingLabel="Salvando…" onClick={() => void save()}>
                Salvar
              </Button>
            </>
          ) : (
            <Button variant="ghost" icon="pencil" onClick={() => (setDraft(text), setEditing(true))}>
              Reescrever
            </Button>
          ))}
        {!editing && (
          <Button variant="secondary" onClick={close}>
            Vamos jogar
          </Button>
        )}
      </div>
    </section>
  );
}

/** Campo do "Anteriormente em…" no formulário de abrir a sessão. */
export function RecapField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <textarea
      className={styles.recapInput}
      value={value}
      maxLength={RECAP_MAX}
      rows={4}
      placeholder="Anteriormente em… (opcional): o que aconteceu até aqui. Todos veem ao entrar na Mesa."
      aria-label="Anteriormente em… (opcional)"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
