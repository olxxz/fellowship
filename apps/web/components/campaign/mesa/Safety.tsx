"use client";

import { Button, cx, Icon, IconButton, Modal, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";

/** Quanto tempo o aviso do cartão X fica na tela (cada um pode fechar antes). */
const X_CARD_MS = 30_000;

interface SafetyItem {
  id: string;
  kind: "linha" | "veu";
  body: string;
  author_name: string | null;
  mine: boolean;
}

const errorText = (e: { message?: string } | null, fallback: string) => (e?.message && !/^(JWT|permission)/i.test(e.message) ? e.message : fallback);

/**
 * Cartão X: quando alguém da campanha toca, todos veem o aviso (sem saber quem foi).
 * O banco guarda só que houve um toque; o aviso chega pelo tempo real, com uma consulta de reserva.
 */
export function useXCard(campaignId: string) {
  const [shownAt, setShownAt] = useState<number | null>(null);
  const lastSeen = useRef<number>(0);

  useEffect(() => {
    const supabase = getBrowserClient();
    let disposed = false;
    let live = false;
    let sub: RealtimeChannel | null = null;
    const since = new Date().toISOString();
    const show = (id: number) => {
      if (id <= lastSeen.current) return;
      lastSeen.current = id;
      setShownAt(Date.now());
    };
    const catchUp = async () => {
      const { data } = await supabase.from("x_card_taps").select("id").eq("campaign_id", campaignId).gt("created_at", since).order("id", { ascending: false }).limit(1);
      const id = (data as Array<{ id: number }> | null)?.[0]?.id;
      if (!disposed && id) show(id);
    };
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (disposed) return;
      sub = supabase
        .channel(`cartao-x:${campaignId}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "x_card_taps", filter: `campaign_id=eq.${campaignId}` }, (p) => show(Number((p.new as { id: number }).id)))
        .subscribe((status) => {
          live = status === "SUBSCRIBED";
        });
    })();
    const poll = setInterval(() => {
      if (!live && document.visibilityState === "visible") void catchUp();
    }, 5000);
    return () => {
      disposed = true;
      clearInterval(poll);
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaignId]);

  useEffect(() => {
    if (shownAt === null) return;
    const t = setTimeout(() => setShownAt(null), X_CARD_MS);
    return () => clearTimeout(t);
  }, [shownAt]);

  const tap = useCallback(async () => {
    const { error } = await getBrowserClient().rpc("tap_x_card", { p_campaign: campaignId });
    if (error) return void toast.error(errorText(error, "Não foi possível tocar o cartão X."));
    // Quem tocou também vê o aviso (o tempo real confirma para os outros).
    setShownAt(Date.now());
  }, [campaignId]);

  return { shown: shownAt !== null, tap, dismiss: () => setShownAt(null) };
}

/** O aviso do cartão X no palco: para todos, sem nome. */
export function XCardNotice({ onClose }: { onClose: () => void }) {
  return (
    <div className={styles.xCard} role="alert">
      <span className={styles.xCardMark} aria-hidden="true">
        <Icon name="close" size={28} />
      </span>
      <span className={styles.xCardText}>
        <strong>Cartão X</strong>
        <span>Alguém não está à vontade com o que está acontecendo. Pulem ou mudem a cena, sem perguntas.</span>
      </span>
      <Button variant="secondary" onClick={onClose}>
        Entendi
      </Button>
    </div>
  );
}

/** Botão de segurança da mesa: o cartão X e a lista de linhas e véus. */
export function SafetyButton({ campaignId, isMaster, onTapX }: { campaignId: string; isMaster: boolean; onTapX: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="shield" variant="secondary" label="Segurança da mesa: cartão X, linhas e véus" onClick={() => setOpen(true)} />
      <Modal open={open} onOpenChange={setOpen} title="Segurança da mesa" description="Para todo mundo jogar à vontade.">
        {open && <SafetyPanel campaignId={campaignId} isMaster={isMaster} onTapX={() => void onTapX().then(() => setOpen(false))} />}
      </Modal>
    </>
  );
}

function SafetyPanel({ campaignId, isMaster, onTapX }: { campaignId: string; isMaster: boolean; onTapX: () => void }) {
  const [items, setItems] = useState<SafetyItem[] | null>(null);
  const [kind, setKind] = useState<SafetyItem["kind"]>("linha");
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await getBrowserClient().rpc("safety_list", { p_campaign: campaignId });
    if (error) return void toast.error(errorText(error, "Não foi possível abrir a lista."));
    setItems((data ?? []) as SafetyItem[]);
  }, [campaignId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega ao abrir (a lista vem do banco)
    void load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    const { error } = await getBrowserClient().rpc("add_safety", { p_campaign: campaignId, p_kind: kind, p_body: body, p_anonymous: anonymous });
    setBusy(false);
    if (error) return void toast.error(errorText(error, "Não foi possível pôr na lista."));
    setBody("");
    void load();
  }

  async function remove(id: string) {
    const { error } = await getBrowserClient().rpc("remove_safety", { p_id: id });
    if (error) return void toast.error(errorText(error, "Não foi possível tirar."));
    setItems((all) => all?.filter((x) => x.id !== id) ?? null);
  }

  const group = (k: SafetyItem["kind"]) => items?.filter((x) => x.kind === k) ?? [];

  return (
    <div className={styles.safety}>
      <section className={styles.safetyX}>
        <Button variant="danger" icon="close" onClick={onTapX}>
          Tocar o cartão X
        </Button>
        <p className={styles.safetyHelp}>Todos veem um aviso para pular ou mudar a cena. Ninguém fica sabendo quem tocou, nem o mestre.</p>
      </section>

      {(["linha", "veu"] as const).map((k) => (
        <section key={k} className={styles.safetyGroup}>
          <h3 className={styles.safetyTitle}>{k === "linha" ? "Linhas" : "Véus"}</h3>
          <p className={styles.safetyHelp}>{k === "linha" ? "Não aparece no jogo." : "Pode acontecer, mas fora da cena (corta para depois)."}</p>
          {items === null ? (
            <p className={styles.safetyHelp}>Carregando…</p>
          ) : group(k).length === 0 ? (
            <p className={styles.safetyEmpty}>Nada ainda.</p>
          ) : (
            <ul className={styles.safetyList}>
              {group(k).map((x) => (
                <li key={x.id} className={styles.safetyItem}>
                  <span className={styles.safetyBody}>{x.body}</span>
                  <span className={styles.safetyWho}>{x.mine ? "você" : (x.author_name ?? "anônimo")}</span>
                  {(x.mine || isMaster) && <IconButton icon="close" variant="ghost" label={`Tirar "${x.body}"`} onClick={() => void remove(x.id)} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <form className={styles.safetyForm} onSubmit={add}>
        <div className={styles.safetyKinds} role="group" aria-label="Tipo">
          {(["linha", "veu"] as const).map((k) => (
            <button key={k} type="button" className={cx(styles.safetyKind)} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === "linha" ? "Linha" : "Véu"}
            </button>
          ))}
        </div>
        <input
          className={styles.sceneInput}
          value={body}
          maxLength={140}
          placeholder={kind === "linha" ? "Ex.: aranhas, violência com crianças" : "Ex.: tortura, romance explícito"}
          aria-label={kind === "linha" ? "Nova linha" : "Novo véu"}
          onChange={(e) => setBody(e.target.value)}
        />
        <label className={styles.safetyAnon}>
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
          Anônimo (ninguém vê que foi você)
        </label>
        <Button type="submit" variant="primary" icon="plus" disabled={!body.trim()} loading={busy} loadingLabel="Pondo…">
          Pôr na lista
        </Button>
      </form>
    </div>
  );
}
