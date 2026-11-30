"use client";

import { IconButton, Menu, toast } from "@fellowship/ui";
import { useRef, useState } from "react";
import { prepareObjectImage, uploadPublic } from "@/lib/upload";
import { noteId, type NoteBlock } from "@/lib/sheets/notes";
import { Section } from "./fields";
import { VoiceRecorder, formatSeconds } from "./VoiceNotes";
import styles from "./Notes.module.sass";

/**
 * Notas da ficha: uma lista de notas de texto, imagens e gravações de voz (o sotaque, um bordão). O + abre o que
 * acrescentar; cada nota tem o seu menu (subir, descer, apagar).
 */
export function NotesSection({ notes, onChange, readOnly, folder }: { notes: NoteBlock[]; onChange: (n: NoteBlock[]) => void; readOnly: boolean; folder: string }) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const upd = (id: string, p: Partial<NoteBlock>) => onChange(notes.map((n) => (n.id === id ? ({ ...n, ...p } as NoteBlock) : n)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= notes.length) return;
    const next = [...notes];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };

  async function addImage(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const url = await uploadPublic("cenarios", folder, "nota", await prepareObjectImage(f));
      onChange([...notes, { id: noteId(), tipo: "imagem", url, legenda: "" }]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  }

  if (readOnly && notes.length === 0) return null;

  return (
    <Section
      title="Notas"
      actions={
        !readOnly && (
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="plus" variant="ghost" label="Acrescentar nota" loading={uploading} />} />
            <Menu.Popup align="end">
              <Menu.Item icon="pencil" onClick={() => onChange([...notes, { id: noteId(), tipo: "texto", titulo: "", texto: "" }])}>
                Nota de texto
              </Menu.Item>
              <Menu.Item icon="gallery" onClick={() => file.current?.click()}>
                Imagem
              </Menu.Item>
              <Menu.Item icon="mic" onClick={() => setRecording(true)}>
                Gravação de voz
              </Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        )
      }
    >
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void addImage(e.target.files?.[0])} />
      {notes.length === 0 && !recording && (
        <p className={styles.empty}>Texto, imagens e gravações de voz (como o personagem fala, um bordão). Use o + para acrescentar.</p>
      )}
      <ul className={styles.list}>
        {notes.map((n, i) => (
          <li key={n.id} className={styles.note} data-kind={n.tipo}>
            {n.tipo === "texto" && (
              <>
                {(n.titulo || !readOnly) && (
                  <input className={styles.title} value={n.titulo} readOnly={readOnly} placeholder="Título (opcional)" maxLength={80} aria-label="Título da nota" onChange={(e) => upd(n.id, { titulo: e.target.value })} />
                )}
                <textarea
                  className={styles.text}
                  value={n.texto}
                  readOnly={readOnly}
                  placeholder="Escreva aqui…"
                  aria-label={n.titulo || "Nota"}
                  rows={Math.min(14, Math.max(3, n.texto.split("\n").length + 1))}
                  onChange={(e) => upd(n.id, { texto: e.target.value })}
                />
              </>
            )}
            {n.tipo === "imagem" && (
              <figure className={styles.figure}>
                <a href={n.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={n.url} alt={n.legenda || "Imagem da nota"} className={styles.image} />
                </a>
                {(n.legenda || !readOnly) && (
                  <input className={styles.caption} value={n.legenda} readOnly={readOnly} placeholder="Legenda (opcional)" maxLength={120} aria-label="Legenda" onChange={(e) => upd(n.id, { legenda: e.target.value })} />
                )}
              </figure>
            )}
            {n.tipo === "voz" && (
              <div className={styles.voice}>
                <span className={styles.voiceHead}>
                  <input className={styles.title} value={n.titulo} readOnly={readOnly} maxLength={60} aria-label="Título da gravação" onChange={(e) => upd(n.id, { titulo: e.target.value })} />
                  <span className={styles.duration}>{formatSeconds(n.segundos)}</span>
                </span>
                <audio controls preload="none" src={n.url} className={styles.audio} />
              </div>
            )}
            {!readOnly && (
              <Menu.Root>
                <Menu.Trigger render={<IconButton className={styles.more} icon="more" variant="ghost" label="Opções da nota" />} />
                <Menu.Popup align="end">
                  {i > 0 && (
                    <Menu.Item icon="chevronDown" className={styles.up} onClick={() => move(i, -1)}>
                      Subir
                    </Menu.Item>
                  )}
                  {i < notes.length - 1 && (
                    <Menu.Item icon="chevronDown" onClick={() => move(i, 1)}>
                      Descer
                    </Menu.Item>
                  )}
                  <Menu.Item icon="trash" tone="danger" onClick={() => onChange(notes.filter((x) => x.id !== n.id))}>
                    Apagar
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Root>
            )}
          </li>
        ))}
      </ul>
      {recording && (
        <div className={styles.note}>
          <VoiceRecorder
            folder={folder}
            onCancel={() => setRecording(false)}
            onSave={(v) => {
              onChange([...notes, { id: v.id, tipo: "voz", titulo: v.titulo, url: v.url, segundos: v.segundos }]);
              setRecording(false);
            }}
          />
        </div>
      )}
    </Section>
  );
}
