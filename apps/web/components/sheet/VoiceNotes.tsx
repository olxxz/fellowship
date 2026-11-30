"use client";

import { Button, IconButton, toast } from "@fellowship/ui";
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

/**
 * Notas de voz da ficha: o mestre (ou o jogador) grava como o personagem fala, com um título ("Voz do Bento",
 * "Bordão"), e ouve de novo antes da sessão. Até 2 minutos cada.
 */
export function VoiceNotes({ notes, onChange, readOnly, folder }: { notes: VoiceNote[]; onChange: (n: VoiceNote[]) => void; readOnly?: boolean; folder: string }) {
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

  if (readOnly && !notes.length) return null;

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
      onChange([...notes, { id: crypto.randomUUID().slice(0, 8), titulo: title.trim() || "Voz", url, segundos: Math.round(draft.segundos) }]);
      setDraft(null);
      setTitle("Voz do personagem");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.voices}>
      <h3 className={styles.title}>Voz</h3>
      {notes.length === 0 && !readOnly && <p className={styles.help}>Grave como o personagem fala: o sotaque, o ritmo, um bordão. Assim dá para ouvir de novo antes de cada sessão.</p>}
      <ul className={styles.list}>
        {notes.map((n) => (
          <li key={n.id} className={styles.note}>
            <span className={styles.noteHead}>
              {readOnly ? (
                <strong>{n.titulo}</strong>
              ) : (
                <input
                  className={styles.noteTitle}
                  value={n.titulo}
                  maxLength={60}
                  aria-label="Título da gravação"
                  onChange={(e) => onChange(notes.map((x) => (x.id === n.id ? { ...x, titulo: e.target.value } : x)))}
                />
              )}
              <span className={styles.help}>{fmt(n.segundos)}</span>
              {!readOnly && <IconButton icon="trash" label="Apagar gravação" variant="ghost" onClick={() => onChange(notes.filter((x) => x.id !== n.id))} />}
            </span>
            <audio controls preload="none" src={n.url} className={styles.audio} />
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className={styles.recorder}>
          {draft ? (
            <>
              <input className={styles.noteTitle} value={title} maxLength={60} aria-label="Título da gravação" onChange={(e) => setTitle(e.target.value)} />
              <audio controls src={draft.url} className={styles.audio} />
              <div className={styles.actions}>
                <Button variant="primary" icon="check" loading={saving} loadingLabel="Salvando…" onClick={() => void save()}>
                  Guardar
                </Button>
                <Button icon="close" onClick={() => setDraft(null)}>
                  Descartar
                </Button>
              </div>
            </>
          ) : recording ? (
            <Button variant="danger" icon="micOff" onClick={() => rec.current?.stop()}>
              Parar · {fmt(elapsed)} / {fmt(MAX_SECONDS)}
            </Button>
          ) : (
            <Button icon="mic" onClick={() => void start()}>
              Gravar a voz
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
