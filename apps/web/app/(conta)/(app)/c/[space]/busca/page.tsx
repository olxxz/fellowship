import { hideSpoilers } from "@fellowship/core";
import type { Channel, CompendiumEntry } from "@fellowship/db";
import type { Metadata } from "next";
import Link from "next/link";
import page from "@/components/compendium/Compendium.module.sass";
import { LocalTime } from "@/components/common/LocalTime";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { getSpaceView, requireAccount } from "@/lib/app/queries";
import { appSpaceHref, campaignAppHref, compendiumHref } from "@/lib/routes";

export const metadata: Metadata = { title: "Buscar" };

/** Busca no Cenário: mensagens dos canais que você vê (inclusive das campanhas) e o compêndio. */
export default async function SearchPage({ params, searchParams }: { params: Promise<{ space: string }>; searchParams: Promise<{ q?: string }> }) {
  const { space } = await params;
  const { q = "" } = await searchParams;
  const { supabase } = await requireAccount(`/c/${space}/busca`);
  const view = await getSpaceView(supabase, space);
  const term = q.trim().slice(0, 80);
  let messages: Array<{ id: string; content: string; created_at: string; author_id: string; channel_id: string }> = [];
  let entries: CompendiumEntry[] = [];
  let channels: Channel[] = [];
  if (term) {
    // % e _ viram literais: a busca é por texto, não por padrão. O banco só devolve o que você pode ver.
    const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const [m, e, ch] = await Promise.all([
      supabase.from("messages").select("id, content, created_at, author_id, channel_id").eq("space_id", space).eq("kind", "texto").ilike("content", like).order("created_at", { ascending: false }).limit(60),
      supabase.from("compendium_entries").select("id, number, kind, name, summary").eq("space_id", space).or(`name.ilike.${like},summary.ilike.${like}`).limit(20),
      supabase.from("channels").select("id, name, campaign_id").eq("space_id", space),
    ]);
    messages = m.data ?? [];
    entries = (e.data ?? []) as CompendiumEntry[];
    channels = (ch.data ?? []) as Channel[];
  }
  const byChannel = new Map(channels.map((c) => [c.id, c]));
  const names = new Map(view.members.map((m) => [m.user_id, m.profile.display_name]));
  return (
    <>
      <ContentHeader icon="map" title="Buscar" topic={view.space.name} />
      <main className={page.page}>
        <div className={page.inner}>
          <form className={page.filters} action="">
            <input className={page.search} name="q" defaultValue={term} autoFocus placeholder={`Buscar em ${view.space.name}`} aria-label="Buscar" />
          </form>
          {term && entries.length === 0 && messages.length === 0 && <p className={page.empty}>Nada encontrado para “{term}”.</p>}
          {entries.length > 0 && (
            <>
              <h3 className={page.help}>COMPÊNDIO</h3>
              <ul className={page.grid}>
                {entries.map((e) => (
                  <li key={e.id}>
                    <Link href={compendiumHref(space, e.number)} className={page.card}>
                      <span className={page.cardBody}>
                        <span className={page.number}>nº{e.number}</span>
                        <span className={page.cardName}>{e.name}</span>
                        <span className={page.cardSummary}>{e.summary}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {messages.length > 0 && (
            <>
              <h3 className={page.help}>MENSAGENS</h3>
              <ul className={page.packList}>
                {messages.map((m) => {
                  const ch = byChannel.get(m.channel_id);
                  const href = ch?.campaign_id ? campaignAppHref(space, ch.campaign_id, m.channel_id) : appSpaceHref(space, m.channel_id);
                  return (
                    <li key={m.id}>
                      <Link href={`${href}#msg-${m.id}`} className={page.card}>
                        <span className={page.cardBody}>
                          <span className={page.cardTop}>
                            <strong>{names.get(m.author_id) ?? "Alguém"}</strong>
                            <span className={page.kind}>
                              #{ch?.name ?? "canal"} · <LocalTime iso={m.created_at} />
                            </span>
                          </span>
                          <span className={page.cardSummary}>{hideSpoilers(m.content)}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </main>
    </>
  );
}
