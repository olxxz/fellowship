"use client";

import { Avatar, Button, Modal, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { prepareMapImage, uploadPublic } from "@/lib/upload";
import styles from "./Handouts.module.sass";

export interface Handout {
  id: string;
  campaign_id: string;
  title: string;
  body: string;
  image_url: string | null;
  recipients: string[] | null;
  created_at: string;
}

export const HANDOUT_COLUMNS = "id, campaign_id, title, body, image_url, recipients, created_at";

/** Handouts novos chegando na Mesa: abre na tela de quem recebeu (o banco só manda os seus). */
export function useHandoutPopup(campaignId: string, enabled: boolean) {
  const [shown, setShown] = useState<Handout | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const supabase = getBrowserClient();
    let sub: RealtimeChannel | null = null;
    let disposed = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      sub = supabase
        .channel(`handouts:${campaignId}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "handouts", filter: `campaign_id=eq.${campaignId}` }, (p) => setShown(p.new as Handout))
        .subscribe();
    })();
    return () => {
      disposed = true;
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaignId, enabled]);
  return { shown, close: () => setShown(null) };
}

export function HandoutView({ handout }: { handout: Handout }) {
  return (
    <div className={styles.view}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {handout.image_url && <img src={handout.image_url} alt="" className={styles.image} />}
      {handout.body && <p className={styles.body}>{handout.body}</p>}
    </div>
  );
}

/** O mestre mostra um handout: título, imagem e/ou texto, para todos ou para quem escolher. */
export function HandoutComposer({
  campaignId,
  folder,
  people,
  open,
  onClose,
}: {
  campaignId: string;
  folder: string;
  people: Array<{ id: string; name: string; avatarUrl: string | null; color: string }>;
  open: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [to, setTo] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Mostrar handout" description="Uma imagem ou texto (carta, mapa, pista) que aparece na tela de quem você escolher.">
      <form
        className={styles.form}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim() || (!body.trim() && !image)) return void toast.error("Dê um título e ponha uma imagem ou um texto.");
          setBusy(true);
          const { error } = await getBrowserClient().rpc("share_handout", { p_campaign: campaignId, p_title: title, p_body: body, p_image: image, p_recipients: to.size ? [...to] : null });
          setBusy(false);
          if (error) return void toast.error(error.message);
          toast.success("Handout mostrado", to.size ? `Para ${to.size} pessoa(s).` : "Para todos.");
          setTitle("");
          setBody("");
          setImage(null);
          setTo(new Set());
          onClose();
        }}
      >
        <input className={styles.input} autoFocus value={title} maxLength={80} placeholder="Carta do capitão" aria-label="Título" onChange={(e) => setTitle(e.target.value)} />
        <input
          ref={file}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setUploading(true);
            try {
              setImage(await uploadPublic("cenarios", folder, "handout", await prepareMapImage(f)));
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Não foi possível enviar.");
            } finally {
              setUploading(false);
            }
          }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image && <img src={image} alt="" className={styles.image} />}
        <div className={styles.row}>
          <Button type="button" icon="gallery" loading={uploading} loadingLabel="Enviando…" onClick={() => file.current?.click()}>
            {image ? "Trocar imagem" : "Pôr imagem"}
          </Button>
          {image && (
            <Button type="button" variant="ghost" onClick={() => setImage(null)}>
              Tirar imagem
            </Button>
          )}
        </div>
        <textarea className={styles.input} rows={4} value={body} maxLength={4000} placeholder="Texto (opcional)" aria-label="Texto" onChange={(e) => setBody(e.target.value)} />
        <fieldset className={styles.people}>
          <legend>Para quem (ninguém marcado = todos)</legend>
          {people.map((p) => (
            <label key={p.id} className={styles.person}>
              <input type="checkbox" checked={to.has(p.id)} onChange={(e) => setTo((cur) => { const n = new Set(cur); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
              <Avatar name={p.name} src={p.avatarUrl ?? undefined} color={p.color} size={24} />
              {p.name}
            </label>
          ))}
        </fieldset>
        <Button type="submit" variant="primary" icon="eye" loading={busy} loadingLabel="Mostrando…">
          Mostrar
        </Button>
      </form>
    </Modal>
  );
}
