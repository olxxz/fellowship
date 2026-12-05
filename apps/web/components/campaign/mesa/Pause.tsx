"use client";

import { Button, IconButton, Popover, toast } from "@fellowship/ui";
import { useEffect, useState, useTransition } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Mesa.module.sass";
import type { MesaPause } from "./useCampaignLive";

const CHOICES = [5, 10, 15] as const;
/** Depois de acabar, o aviso "a pausa acabou" fica um tempo e some sozinho. */
const SHOW_AFTER_MS = 2 * 60_000;

/** O relógio da tela, de segundo em segundo, só enquanto precisa. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

async function savePause(campaignId: string, minutes: number | null, note?: string | null) {
  const { error } = await getBrowserClient().rpc("set_pause", { p_campaign: campaignId, p_minutes: minutes, p_note: note ?? null });
  if (error) toast.error(error.message && !/^(JWT|permission)/i.test(error.message) ? error.message : "Não foi possível mudar a pausa.");
  return !error;
}

/** Mestre: começa uma pausa (5, 10 ou 15 minutos, ou outro tempo), com um motivo opcional. */
export function PauseButton({ campaignId, pause, onChange, compact }: { campaignId: string; pause: MesaPause | null; onChange: (p: MesaPause | null) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const now = useNow(!!pause);
  const running = !!pause && new Date(pause.until).getTime() > now;

  const begin = (minutes: number) =>
    start(async () => {
      if (!(await savePause(campaignId, minutes, note))) return;
      onChange({ until: new Date(Date.now() + minutes * 60_000).toISOString(), note: note.trim() || null });
      setOpen(false);
      setNote("");
      setCustom("");
    });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          compact ? (
            <IconButton icon="clock" variant={running ? "primary" : "secondary"} label={running ? "Em pausa: mudar o tempo" : "Pausa com cronômetro"} aria-pressed={running} />
          ) : (
            <Button icon="clock" aria-pressed={running}>
              Pausa
            </Button>
          )
        }
      />
      <Popover.Popup side="bottom" title={running ? "Mudar a pausa" : "Pausa"}>
        <form
          className={styles.sceneForm}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Math.round(Number(custom));
            if (!Number.isFinite(n) || n < 1 || n > 120) return void toast.error("Escreva de 1 a 120 minutos.");
            begin(n);
          }}
        >
          <p className={styles.pauseHelp}>Todos na Mesa veem o tempo correr. {running ? "Escolher de novo recomeça a contagem." : ""}</p>
          <input className={styles.sceneInput} value={note} maxLength={60} placeholder="Motivo (opcional): pizza chegou" aria-label="Motivo da pausa (opcional)" onChange={(e) => setNote(e.target.value)} />
          <div className={styles.pauseChoices}>
            {CHOICES.map((m) => (
              <Button key={m} type="button" variant="secondary" disabled={pending} onClick={() => begin(m)}>
                {m} min
              </Button>
            ))}
          </div>
          <div className={styles.pauseCustom}>
            <input className={styles.sceneInput} type="number" min={1} max={120} inputMode="numeric" value={custom} placeholder="Outro" aria-label="Outro tempo, em minutos" onChange={(e) => setCustom(e.target.value)} />
            <Button type="submit" variant="primary" disabled={pending || !custom}>
              Pausar
            </Button>
          </div>
        </form>
      </Popover.Popup>
    </Popover.Root>
  );
}

/** O aviso da pausa no palco: o tempo que falta para todos; o mestre ainda pode dar mais 5 minutos ou voltar. */
export function PauseBanner({ campaignId, pause, isMaster, onChange }: { campaignId: string; pause: MesaPause | null; isMaster: boolean; onChange: (p: MesaPause | null) => void }) {
  const until = pause ? new Date(pause.until).getTime() : 0;
  const now = useNow(!!pause);
  const [pending, start] = useTransition();
  if (!pause || now - until > SHOW_AFTER_MS) return null;
  const left = until - now;
  const over = left <= 0;

  const extend = () =>
    start(async () => {
      // Mais 5 a partir do que falta (ou de agora, se já acabou).
      const minutes = Math.min(120, Math.max(0, Math.ceil(left / 60_000)) + 5);
      if (await savePause(campaignId, minutes, pause.note)) onChange({ until: new Date(Date.now() + minutes * 60_000).toISOString(), note: pause.note });
    });
  const finish = () =>
    start(async () => {
      if (await savePause(campaignId, null)) onChange(null);
    });

  return (
    <div className={styles.pause} role="status" aria-live="polite" data-over={over ? "" : undefined}>
      <span className={styles.pauseLabel}>{over ? "A pausa acabou" : "Pausa"}</span>
      {/* O número muda a cada segundo: o leitor de tela lê só o rótulo e o motivo. */}
      {!over && (
        <span className={styles.pauseTime} aria-hidden="true">
          {clock(left)}
        </span>
      )}
      {pause.note && <span className={styles.pauseNote}>{pause.note}</span>}
      {!over && <span className={styles.srOnly}>até {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(until)}</span>}
      {isMaster && (
        <span className={styles.pauseActions}>
          <Button variant="secondary" disabled={pending} onClick={extend}>
            +5 min
          </Button>
          <Button variant={over ? "primary" : "ghost"} disabled={pending} onClick={finish}>
            {over ? "Fechar" : "Voltar agora"}
          </Button>
        </span>
      )}
    </div>
  );
}
