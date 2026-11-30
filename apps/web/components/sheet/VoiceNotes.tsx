"use client";

import { Button, toast } from "@fellowship/ui";
import { useEffect, useRef, useState } from "react";
import { uploadPublic } from "@/lib/upload";
import styles from "./VoiceNotes.module.sass";

export interface VoiceNote {
  id: string;
  titulo: string;
  url: string;
  segundos: number;
}

const MAX_SECONDS = 120;
/** Formato que o navegador grava (Chrome/Firefox: WebM/Opus; Safari: MP4/AAC). */
const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Gravador de voz: grava (até 2 minutos), ouve antes, guarda com um título. `onSave` recebe o arquivo já enviado. */
export function VoiceRecorder({ folder, onSave, onCancel }: { folder: string; onSave: (n: VoiceNote) => void; onCancel?: () => void }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [draft, setDraft] = useState<{ blob: Blob; url: string; segundos: number } | null>(null);
  const [title, setTitle] = useState("Voz do personagem");
  const [saving, setSaving] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      const s = (Date.now() - started.current) / 1000;
      setElapsed(s);
      if (s >= MAX_SECONDS) rec.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(
    () => () => {
      if (draft) URL.revokeObjectURL(draft.url);
    },
    [draft],
  );

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = pickMime();
      const r = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: (r.mimeType || "audio/webm").split(";")[0] });
        setDraft({ blob, url: URL.createObjectURL(blob), segundos: (Date.now() - started.current) / 1000 });
        setRecording(false);
      };
      rec.current = r;
      started.current = Date.now();
      setElapsed(0);
      r.start();
      setRecording(true);
    } catch {
      toast.error("Sem acesso ao microfone", "Libere o microfone para este site e tente de novo.");
    }
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const url = await uploadPublic("cenarios", folder, "voz", draft.blob);
      onSave({ id: crypto.randomUUID().slice(0, 8), titulo: title.trim() || "Voz", url, segundos: Math.round(draft.segundos) });
      setDraft(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.recorder}>
      {draft ? (
        <>
          <input className={styles.noteTitle} value={title} maxLength={60} aria-label="Título da gravação" onChange={(e) => setTitle(e.target.value)} />
          <audio controls src={draft.url} className={styles.audio} />
          <div className={styles.actions}>
            <Button variant="primary" icon="check" loading={saving} loadingLabel="Salvando…" onClick={() => void save()}>
              Guardar
            </Button>
            <Button variant="ghost" icon="close" onClick={() => setDraft(null)}>
              Descartar
            </Button>
          </div>
        </>
      ) : recording ? (
        <Button variant="danger" icon="micOff" onClick={() => rec.current?.stop()}>
          Parar · {fmt(elapsed)} / {fmt(MAX_SECONDS)}
        </Button>
      ) : (
        <div className={styles.actions}>
          <Button icon="mic" onClick={() => void start()}>
            Começar a gravar
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export const formatSeconds = fmt;
