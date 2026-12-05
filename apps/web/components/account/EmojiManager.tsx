"use client";

import { Button, IconButton, toast } from "@fellowship/ui";
import type { SpaceEmoji } from "@fellowship/db";
import { useRef, useState } from "react";
import { refreshSpaceEmojis } from "@/lib/chat/space-emojis";
import { getBrowserClient } from "@/lib/supabase/client";
import { prepareImage, uploadPublic, type CropRect } from "@/lib/upload";
import { CropDialog } from "./CropDialog";
import styles from "./Settings.module.sass";

const MAX = 100;
/** O nome a partir do arquivo ou do que foi digitado: minúsculo, sem acento, só letras, números e _. */
const slug = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);

/** Emojis do Cenário: quem gerencia o tema sobe uma imagem com nome; no chat, `:nome:` vira a imagem. */
export function EmojiManager({ spaceId, initial }: { spaceId: string; initial: SpaceEmoji[] }) {
  const [emojis, setEmojis] = useState(initial);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ file: File; url: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  function pick(f: File | undefined) {
    if (file.current) file.current.value = "";
    if (!f) return;
    if (f.type === "image/gif") return void add(f);
    setEditing({ file: f, url: URL.createObjectURL(f) });
  }

  async function add(f: File, crop?: CropRect) {
    const label = slug(name || f.name.replace(/\.[^.]+$/, ""));
    if (label.length < 2) return void toast.error("Dê um nome de pelo menos 2 letras (vira :nome:).");
    if (emojis.some((e) => e.name === label)) return void toast.error(`Já existe :${label}:.`);
    setBusy(true);
    try {
      const url = await uploadPublic("cenarios", `${spaceId}/emojis`, label, await prepareImage(f, "square", crop));
      const supabase = getBrowserClient();
      const { data: id, error } = await supabase.rpc("add_space_emoji", { p_space: spaceId, p_name: label, p_url: url });
      if (error || typeof id !== "string") {
        const path = url.split("/object/public/cenarios/")[1];
        if (path) void supabase.storage.from("cenarios").remove([decodeURIComponent(path)]);
        throw new Error(error?.message && !/^(JWT|permission)/i.test(error.message) ? error.message : "Não foi possível salvar o emoji.");
      }
      setEmojis((all) => [...all, { id, space_id: spaceId, name: label, url }].sort((a, b) => a.name.localeCompare(b.name)));
      setName("");
      refreshSpaceEmojis(spaceId);
      toast.success(`:${label}: adicionado`, "Escreva o nome entre dois-pontos no chat, ou escolha no seletor de emoji.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(e: SpaceEmoji) {
    setEmojis((all) => all.filter((x) => x.id !== e.id));
    const supabase = getBrowserClient();
    const { error } = await supabase.from("space_emojis").delete().eq("id", e.id);
    if (error) return setEmojis((all) => [...all, e].sort((a, b) => a.name.localeCompare(b.name)));
    const path = e.url.split("/object/public/cenarios/")[1];
    if (path) void supabase.storage.from("cenarios").remove([decodeURIComponent(path)]);
    refreshSpaceEmojis(spaceId);
  }

  return (
    <div className={styles.dialogSection}>
      {editing && (
        <CropDialog
          src={editing.url}
          shape="square"
          title="Ajustar emoji"
          onCancel={() => {
            URL.revokeObjectURL(editing.url);
            setEditing(null);
          }}
          onConfirm={(crop) => {
            const f = editing.file;
            URL.revokeObjectURL(editing.url);
            setEditing(null);
            void add(f, crop);
          }}
        />
      )}
      <div className={styles.inlineForm}>
        <input className={styles.input} value={name} maxLength={32} placeholder="Nome (ex.: dado_critico)" aria-label="Nome do emoji" onChange={(e) => setName(slug(e.target.value))} />
        <Button icon="plus" loading={busy} loadingLabel="Enviando…" disabled={emojis.length >= MAX} onClick={() => file.current?.click()}>
          Adicionar emoji
        </Button>
        <input ref={file} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      <p className={styles.help}>
        {emojis.length}/{MAX}. No chat, escreva <code>:nome:</code> ou escolha em “Do Cenário” no seletor de emoji. Imagem quadrada com fundo transparente fica melhor.
      </p>
      {emojis.length > 0 && (
        <ul className={styles.stickerList}>
          {emojis.map((e) => (
            <li key={e.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.url} alt="" />
              <span className={styles.help}>:{e.name}:</span>
              <IconButton icon="close" label={`Apagar :${e.name}:`} variant="ghost" onClick={() => void remove(e)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
