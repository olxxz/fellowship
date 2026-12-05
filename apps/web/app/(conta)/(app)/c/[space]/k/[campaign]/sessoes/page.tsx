import type { CampaignSession } from "@fellowship/db";
import { CampaignSessions } from "@/components/campaign/CampaignSessions";
import { SessionPoll } from "@/components/campaign/SessionPoll";
import { SessionMarkers } from "@/components/campaign/SessionMarkers";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";
import styles from "@/components/campaign/Campaign.module.sass";

type Params = Promise<{ space: string; campaign: string }>;

/** Sessões da campanha e busca no que foi dito (em qual sessão aconteceu tal coisa). */
export default async function SessionsPage({ params, searchParams }: { params: Params; searchParams: Promise<{ q?: string }> }) {
  const { space, campaign } = await params;
  const { q = "" } = await searchParams;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/sessoes`);
  const texts = c.channels.filter((ch) => ch.kind === "texto");
  const { data: sessions } = await c.supabase.from("campaign_sessions").select("id, campaign_id, number, title, started_at, ended_at").eq("campaign_id", campaign).order("number", { ascending: false });
  const [{ data: markers }, { data: lines }, { data: recapRows }] = await Promise.all([
    c.supabase.from("session_markers").select("id, session_id, kind, note, at, created_by").eq("campaign_id", campaign).order("at"),
    c.supabase.from("session_transcripts").select("id, session_id, user_id, text, at").eq("campaign_id", campaign).order("at").limit(3000),
    // À parte: sem a coluna (migração ainda chegando), a página segue sem os resumos.
    c.supabase.from("campaign_sessions").select("id, recap").eq("campaign_id", campaign).not("recap", "is", null),
  ]);
  const recaps = Object.fromEntries(((recapRows ?? []) as Array<{ id: string; recap: string }>).map((r) => [r.id, r.recap]));
  const term = q.trim().slice(0, 80);
  let results: Array<{ id: string; content: string; created_at: string; author_id: string; channel_id: string; session_id: string | null }> = [];
  if (term && texts.length) {
    // % e _ viram literais: a busca é por texto, não por padrão.
    const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const { data } = await c.supabase
      .from("messages")
      .select("id, content, created_at, author_id, channel_id, session_id")
      .in("channel_id", texts.map((t) => t.id))
      .eq("kind", "texto")
      .ilike("content", like)
      .order("created_at", { ascending: false })
      .limit(60);
    results = data ?? [];
  }
  return (
    <>
      <ContentHeader icon="book" title="Sessões" topic={c.campaign.name} />
      <div className={styles.pollWrap}>
        <SessionPoll
          campaignId={campaign}
          meId={c.profile.id}
          isMaster={c.isMaster}
          // Quem joga (e mestra) responde; quem só assiste fica de fora da lista de quem falta.
          people={c.members
            .filter((m) => m.role !== "espectador")
            .map((m) => {
              const p = c.profiles[m.user_id];
              return { id: m.user_id, name: p?.display_name ?? "Alguém", avatarUrl: p?.avatar_url ?? null, color: p?.color ?? "#888" };
            })}
        />
      </div>
      <SessionMarkers
        sessions={((sessions ?? []) as CampaignSession[]).map((x) => ({ id: x.id, number: x.number, title: x.title }))}
        markers={(markers ?? []).map((m) => ({ ...m, who: c.profiles[m.created_by as string]?.display_name ?? "Alguém" }))}
        lines={(lines ?? []).map((l) => ({ ...l, who: c.profiles[l.user_id as string]?.display_name ?? "Alguém" }))}
      />
      <CampaignSessions
        spaceId={space}
        campaignId={campaign}
        sessions={(sessions ?? []) as CampaignSession[]}
        recaps={recaps}
        query={term}
        results={results.map((r) => ({
          ...r,
          author: c.profiles[r.author_id]?.display_name ?? "Alguém",
          channel: r.channel_id === texts[0]?.id ? "Ingame" : r.channel_id === texts[1]?.id ? "Outgame" : (texts.find((t) => t.id === r.channel_id)?.name ?? ""),
        }))}
      />
    </>
  );
}
