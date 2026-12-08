"use client";

import type { Campaign, SceneWeather } from "@fellowship/db";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

export interface MesaPause {
  /** Quando a pausa acaba (ISO). Todas as telas contam até aqui. */
  until: string;
  note: string | null;
}

// Mudou um destes: a página recarrega do servidor (cena, chamada, sessão marcada, ficha…).
// O mapa e a pausa não entram: o mapa tem o canal dele, e a pausa vem direto do aviso.
const WATCHED: Array<keyof Campaign> = ["name", "color", "banner_url", "system", "template_id", "scene_name", "scene_url", "next_session_at", "calling_at", "default_die", "sheet_automation"];

/**
 * A campanha ao vivo na Mesa: a pausa (lida à parte, para a Mesa seguir de pé se a coluna ainda não existir) e o
 * resto da campanha e das sessões, que recarregam a página quando o mestre muda algo (abrir a sessão, trocar o fundo).
 */
export function useCampaignLive(campaign: Campaign) {
  const router = useRouter();
  const [pause, setPause] = useState<MesaPause | null>(null);
  // Clima da cena (Palco): vem com a página e muda na hora, pelo mesmo aviso de campaigns, sem recarregar nada.
  const [weather, setWeather] = useState<SceneWeather>(campaign.scene_weather ?? "nenhum");
  // Sobe a cada mudança nas sessões (quem lê algo da sessão à parte, como o "Anteriormente em…", lê de novo).
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const current = useRef(campaign);
  useEffect(() => {
    current.current = campaign;
  });

  useEffect(() => {
    const supabase = getBrowserClient();
    let disposed = false;
    let live = false;
    let sub: RealtimeChannel | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => router.refresh(), 250);
    };
    const readPause = (row: { pausa_ate?: string | null; pausa_nota?: string | null }) => {
      if (!("pausa_ate" in row)) return;
      setPause(row.pausa_ate ? { until: row.pausa_ate, note: row.pausa_nota ?? null } : null);
    };
    const load = async () => {
      const { data, error } = await supabase.from("campaigns").select("pausa_ate, pausa_nota").eq("id", campaign.id).maybeSingle();
      if (!disposed && !error && data) readPause(data as { pausa_ate: string | null; pausa_nota: string | null });
    };
    void load();

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (disposed) return;
      sub = supabase
        .channel(`campanha:${campaign.id}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "campaigns", filter: `id=eq.${campaign.id}` }, (p) => {
          const row = p.new as Partial<Campaign> & { pausa_ate?: string | null; pausa_nota?: string | null };
          readPause(row);
          if (row.scene_weather) setWeather(row.scene_weather);
          if (WATCHED.some((k) => k in row && row[k] !== current.current[k])) refresh();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "campaign_sessions", filter: `campaign_id=eq.${campaign.id}` }, () => {
          setSessionsVersion((v) => v + 1);
          refresh();
        })
        .subscribe((status) => {
          const was = live;
          live = status === "SUBSCRIBED";
          // Voltou a conexão: o que mudou enquanto estava fora.
          if (live && !was) void load();
        });
      if (disposed) void supabase.removeChannel(sub);
    })();
    // Sem tempo real, confere a pausa de vez em quando.
    const poll = setInterval(() => {
      if (!live && document.visibilityState === "visible") void load();
    }, 15000);
    return () => {
      disposed = true;
      clearInterval(poll);
      clearTimeout(refreshTimer);
      if (sub) void supabase.removeChannel(sub);
    };
  }, [campaign.id, router]);

  return { pause, setPause, sessionsVersion, weather, setWeather };
}
