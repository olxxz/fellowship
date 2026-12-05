"use client";

import { Avatar, Button, cx, IconButton, toast } from "@fellowship/ui";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import settings from "@/components/account/Settings.module.sass";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Campaign.module.sass";

type Answer = "sim" | "talvez" | "nao";
interface Poll {
  id: string;
  note: string | null;
  created_at: string;
}
interface Option {
  id: string;
  starts_at: string;
}
interface Vote {
  option_id: string;
  user_id: string;
  answer: Answer;
}
export interface PollPerson {
  id: string;
  name: string;
  avatarUrl: string | null;
  color: string;
}

const ANSWERS: Array<{ id: Answer; label: string }> = [
  { id: "sim", label: "Posso" },
  { id: "talvez", label: "Talvez" },
  { id: "nao", label: "Não posso" },
];
const MAX_OPTIONS = 8;

/** "Ter, 9 dez · 20:00" (no fuso de quem vê). */
function when(iso: string) {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", o).format(d).replace(".", "");
  const day = part({ weekday: "short" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${d.getDate()} ${part({ month: "short" })} · ${part({ hour: "2-digit", minute: "2-digit" })}`;
}
const errorText = (e: { message?: string } | null, fallback: string) => (e?.message && !/^(JWT|permission)/i.test(e.message) ? e.message : fallback);

/**
 * Enquete de data da próxima sessão. O mestre propõe horários; cada um responde em cada horário; o mestre escolhe
 * e o horário vira a próxima sessão. Lida à parte e ao vivo (sem a tabela, a página segue sem a enquete).
 */
export function SessionPoll({ campaignId, meId, isMaster, people }: { campaignId: string; meId: string; isMaster: boolean; people: PollPerson[] }) {
  const router = useRouter();
  const [state, setState] = useState<{ poll: Poll | null; options: Option[]; votes: Vote[] } | null>(null);

  const load = useCallback(async () => {
    const supabase = getBrowserClient();
    const { data: poll, error } = await supabase.from("session_polls").select("id, note, created_at").eq("campaign_id", campaignId).is("closed_at", null).maybeSingle<Poll>();
    if (error) return; // sem a tabela ainda: nada a mostrar
    if (!poll) return setState({ poll: null, options: [], votes: [] });
    const [{ data: options }, { data: votes }] = await Promise.all([
      supabase.from("session_poll_options").select("id, starts_at").eq("poll_id", poll.id).order("starts_at"),
      supabase.from("session_poll_votes").select("option_id, user_id, answer").eq("campaign_id", campaignId),
    ]);
    const ids = new Set((options ?? []).map((o) => o.id));
    setState({ poll, options: (options ?? []) as Option[], votes: ((votes ?? []) as Vote[]).filter((v) => ids.has(v.option_id)) });
  }, [campaignId]);

  useEffect(() => {
    const supabase = getBrowserClient();
    let disposed = false;
    let sub: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 150);
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primeira leitura (a enquete vem do banco)
    void load();
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (disposed) return;
      const filter = `campaign_id=eq.${campaignId}`;
      sub = supabase
        .channel(`enquete:${campaignId}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "session_polls", filter }, soon)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "session_poll_options", filter }, soon)
        .on("postgres_changes", { event: "*", schema: "public", table: "session_poll_votes", filter }, soon)
        .subscribe();
    })();
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaignId, load]);

  if (!state) return null;
  if (!state.poll) return isMaster ? <NewPoll campaignId={campaignId} onCreated={() => void load()} /> : null;

  const { poll, options, votes } = state;
  const byId = new Map(people.map((p) => [p.id, p]));
  const mine = new Map(votes.filter((v) => v.user_id === meId).map((v) => [v.option_id, v.answer]));
  const score = (o: Option) => votes.filter((v) => v.option_id === o.id).reduce((s, v) => s + (v.answer === "sim" ? 2 : v.answer === "talvez" ? 1 : 0), 0);
  const best = Math.max(0, ...options.map(score));
  const answered = new Set(votes.map((v) => v.user_id));
  const missing = people.filter((p) => !answered.has(p.id));

  async function vote(option: string, answer: Answer) {
    const next = mine.get(option) === answer ? null : answer;
    // Na hora; o tempo real confirma.
    setState((s) => s && { ...s, votes: [...s.votes.filter((v) => !(v.option_id === option && v.user_id === meId)), ...(next ? [{ option_id: option, user_id: meId, answer: next }] : [])] });
    const { error } = await getBrowserClient().rpc("vote_session_poll", { p_option: option, p_answer: next });
    if (error) {
      toast.error(errorText(error, "Não foi possível responder."));
      void load();
    }
  }

  async function close(option: string | null) {
    if (!option && !confirm("Fechar a enquete sem escolher um horário?")) return;
    const { error } = await getBrowserClient().rpc("close_session_poll", { p_poll: poll.id, p_option: option });
    if (error) return void toast.error(errorText(error, "Não foi possível fechar a enquete."));
    toast.success(option ? "Próxima sessão marcada" : "Enquete fechada", option ? when(options.find((o) => o.id === option)!.starts_at) : undefined);
    void load();
    router.refresh();
  }

  return (
    <section className={settings.section} aria-labelledby="enquete-titulo">
      <div className={styles.pollHead}>
        <h3 id="enquete-titulo" className={settings.sectionTitle}>
          Próxima sessão: quando?
        </h3>
        {isMaster && (
          <Button variant="ghost" onClick={() => void close(null)}>
            Fechar sem escolher
          </Button>
        )}
      </div>
      {poll.note && <p className={styles.pollNote}>{poll.note}</p>}
      <ol className={styles.pollList}>
        {options.map((o) => {
          const of = (a: Answer) => votes.filter((v) => v.option_id === o.id && v.answer === a);
          const yes = of("sim");
          const top = best > 0 && score(o) === best;
          return (
            <li key={o.id} className={cx(styles.pollItem, top && styles.pollTop)}>
              <span className={styles.pollWhen}>
                <strong>{when(o.starts_at)}</strong>
                <span className={settings.help}>
                  {yes.length} {yes.length === 1 ? "pode" : "podem"} · {of("talvez").length} talvez · {of("nao").length} não
                  {top && " · a melhor até agora"}
                </span>
                {yes.length > 0 && (
                  <span className={styles.pollFaces} aria-label={`Podem: ${yes.map((v) => byId.get(v.user_id)?.name ?? "alguém").join(", ")}`}>
                    {yes.map((v) => {
                      const p = byId.get(v.user_id);
                      return <Avatar key={v.user_id} name={p?.name ?? "?"} src={p?.avatarUrl ?? undefined} color={p?.color} size={22} />;
                    })}
                  </span>
                )}
              </span>
              <span className={styles.pollAnswers} role="group" aria-label={`Sua resposta para ${when(o.starts_at)}`}>
                {ANSWERS.map((a) => (
                  <button key={a.id} type="button" className={styles.pollAnswer} data-answer={a.id} aria-pressed={mine.get(o.id) === a.id} onClick={() => void vote(o.id, a.id)}>
                    {a.label}
                  </button>
                ))}
              </span>
              {isMaster && (
                <Button variant={top ? "primary" : "secondary"} onClick={() => void close(o.id)}>
                  Escolher
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {missing.length > 0 && <p className={settings.help}>Ainda não responderam: {missing.map((p) => p.name).join(", ")}.</p>}
    </section>
  );
}

/** Mestre: propor horários (até 8) e um recado. */
function NewPoll({ campaignId, onCreated }: { campaignId: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<string[]>(["", "", ""]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open)
    return (
      <section className={settings.section}>
        <div className={styles.pollHead}>
          <span className={settings.help}>Marcar a próxima sessão é difícil? Proponha alguns horários e o grupo responde.</span>
          <Button icon="calendar" onClick={() => setOpen(true)}>
            Enquete de data
          </Button>
        </div>
      </section>
    );

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const dates = slots.filter(Boolean).map((v) => new Date(v));
    if (!dates.length || dates.some((d) => Number.isNaN(d.getTime()))) return void toast.error("Escolha pelo menos um horário.");
    setBusy(true);
    const { error } = await getBrowserClient().rpc("create_session_poll", { p_campaign: campaignId, p_options: dates.map((d) => d.toISOString()), p_note: note });
    setBusy(false);
    if (error) return void toast.error(errorText(error, "Não foi possível abrir a enquete."));
    toast.success("Enquete aberta", "O grupo já pode responder aqui em Sessões.");
    setOpen(false);
    setSlots(["", "", ""]);
    setNote("");
    onCreated();
  }

  return (
    <section className={settings.section} aria-labelledby="nova-enquete">
      <h3 id="nova-enquete" className={settings.sectionTitle}>
        Enquete de data
      </h3>
      <form className={styles.pollForm} onSubmit={create}>
        {slots.map((v, i) => (
          <span key={i} className={styles.pollSlot}>
            <input
              className={settings.input}
              type="datetime-local"
              value={v}
              aria-label={`Horário ${i + 1}`}
              onChange={(e) => setSlots((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {slots.length > 1 && <IconButton icon="close" variant="ghost" label={`Tirar o horário ${i + 1}`} onClick={() => setSlots((all) => all.filter((_, j) => j !== i))} />}
          </span>
        ))}
        {slots.length < MAX_OPTIONS && (
          <Button variant="ghost" icon="plus" onClick={() => setSlots((all) => [...all, ""])}>
            Outro horário
          </Button>
        )}
        <input className={settings.input} value={note} maxLength={140} placeholder="Recado (opcional): sessão longa, com pizza" aria-label="Recado (opcional)" onChange={(e) => setNote(e.target.value)} />
        <div className={styles.pollFormActions}>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={busy} loadingLabel="Abrindo…">
            Abrir enquete
          </Button>
        </div>
      </form>
    </section>
  );
}
