import { Avatar, ButtonLink, Icon, playerColorStyle, type IconName } from "@fellowship/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { NotificationsPrompt } from "@/components/account/NotificationsPrompt";
import { LocalTime } from "@/components/common/LocalTime";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { getFriendsView, getMySpaces, requireAccount } from "@/lib/app/queries";
import { appSpaceHref, campaignAppHref, createSpaceHref, dmHref, exploreHref, friendsHref } from "@/lib/routes";
import styles from "./page.module.sass";

export const metadata: Metadata = { title: "Início" };

interface MyCampaign {
  role: string;
  campaign: { id: string; space_id: string; name: string; color: string; banner_url: string | null; next_session_at: string | null; calling_at: string | null } | null;
}

/**
 * Início: primeiro o que está acontecendo (sessão ao vivo, o mestre chamando, próximas sessões), depois o que dá para
 * continuar (a última sessão jogada, o último mapa mexido), as novidades dos Cenários (os anúncios), os Cenários e os
 * amigos. As aventuras (histórias prontas) foram para o Laboratório.
 */
export default async function InicioPage() {
  const { supabase, profile } = await requireAccount();
  const [spaces, members, friendsView] = await Promise.all([
    getMySpaces(supabase),
    supabase.from("campaign_members").select("role, campaign:campaigns(id, space_id, name, color, banner_url, next_session_at, calling_at)").eq("user_id", profile.id),
    getFriendsView(supabase, profile.id),
  ]);
  const campaigns = ((members.data ?? []) as unknown as MyCampaign[]).filter((m) => m.campaign).map((m) => ({ ...m.campaign!, role: m.role }));
  const { data: open } = campaigns.length
    ? await supabase
        .from("campaign_sessions")
        .select("campaign_id, number")
        .is("ended_at", null)
        .in(
          "campaign_id",
          campaigns.map((c) => c.id),
        )
    : { data: [] };
  const liveBy = new Map(((open ?? []) as { campaign_id: string; number: number }[]).map((s) => [s.campaign_id, s.number]));
  // Enquetes de data abertas em que eu ainda não respondi nada (quem só assiste não entra). Sem a tabela, nada.
  const voters = campaigns.filter((c) => c.role !== "espectador");
  const { data: polls } = voters.length
    ? await supabase
        .from("session_polls")
        .select("id, campaign_id")
        .is("closed_at", null)
        .in(
          "campaign_id",
          voters.map((c) => c.id),
        )
    : { data: [] };
  const openPolls = (polls ?? []) as { id: string; campaign_id: string }[];
  const { data: myVotes } = openPolls.length
    ? await supabase
        .from("session_poll_votes")
        .select("campaign_id, option:session_poll_options!inner(poll_id)")
        .eq("user_id", profile.id)
        .in(
          "option.poll_id",
          openPolls.map((p) => p.id),
        )
    : { data: [] };
  const votedIn = new Set(((myVotes ?? []) as { campaign_id: string }[]).map((v) => v.campaign_id));
  const toVote = voters.filter((c) => openPolls.some((p) => p.campaign_id === c.id) && !votedIn.has(c.id));
  const spaceBy = new Map(spaces.map((s) => [s.id, s]));
  // Continuar de onde parou: a última sessão que terminou (nas minhas campanhas) e o último mapa que eu mexi.
  const [{ data: lastSession }, { data: lastMap }] = await Promise.all([
    campaigns.length
      ? supabase
          .from("campaign_sessions")
          .select("campaign_id, number, ended_at")
          .not("ended_at", "is", null)
          .in(
            "campaign_id",
            campaigns.map((c) => c.id),
          )
          .order("ended_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("compendium_entries").select("id, name, image_url, space_id, updated_at").eq("kind", "mapa").eq("created_by", profile.id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const last = lastSession as { campaign_id: string; number: number; ended_at: string } | null;
  const lastCampaign = last ? campaigns.find((c) => c.id === last.campaign_id && !liveBy.has(c.id)) : undefined;
  const map = lastMap as { id: string; name: string; image_url: string | null; space_id: string; updated_at: string } | null;
  // Novidades: as últimas mensagens dos canais de anúncios dos meus Cenários.
  const { data: newsChannels } = spaces.length
    ? await supabase
        .from("channels")
        .select("id, name, space_id")
        .eq("kind", "anuncios")
        .in(
          "space_id",
          spaces.map((s) => s.id),
        )
    : { data: [] };
  const channelBy = new Map(((newsChannels ?? []) as { id: string; name: string; space_id: string }[]).map((c) => [c.id, c]));
  const { data: newsRows } = channelBy.size
    ? await supabase
        .from("messages")
        .select("id, content, created_at, channel_id, author:profiles(display_name)")
        .eq("kind", "texto")
        .in("channel_id", [...channelBy.keys()])
        .order("created_at", { ascending: false })
        .limit(5)
    : { data: [] };
  const news = (newsRows ?? []) as unknown as Array<{ id: string; content: string; created_at: string; channel_id: string; author: { display_name: string } | null }>;
  // eslint-disable-next-line react-hooks/purity -- página do servidor, renderizada a cada pedido
  const now = Date.now();
  const live = campaigns.filter((c) => liveBy.has(c.id));
  const calling = campaigns.filter((c) => !liveBy.has(c.id) && c.calling_at && now - new Date(c.calling_at).getTime() < 3 * 3600_000);
  const upcoming = campaigns
    .filter((c) => !liveBy.has(c.id) && c.next_session_at && new Date(c.next_session_at).getTime() > now - 3600_000)
    .sort((a, b) => a.next_session_at!.localeCompare(b.next_session_at!));
  const firstName = profile.display_name.split(" ")[0];
  const friends = friendsView.friends.slice(0, 12);

  return (
    <>
      <ContentHeader icon="home" title="Início" />
      <main className={styles.page}>
        <h2 className={styles.title}>Olá, {firstName}</h2>
        <NotificationsPrompt />

        {(live.length > 0 || calling.length > 0) && (
          <section className={styles.section} aria-label="Agora">
            {live.map((c) => (
              <Link
                key={c.id}
                href={campaignAppHref(c.space_id, c.id)}
                className={styles.live}
                style={playerColorStyle(c.color, c.banner_url ? { ["--banner" as string]: `url("${c.banner_url}")` } : undefined)}
              >
                <span className={styles.liveBadge}>
                  <span className={styles.liveDot} aria-hidden="true" />
                  Ao vivo · Sessão {liveBy.get(c.id)}
                </span>
                <span className={styles.liveName}>{c.name}</span>
                <span className={styles.liveSpace}>{spaceBy.get(c.space_id)?.name}</span>
                <span className={styles.liveCta}>
                  Entrar na Mesa <Icon name="doorOpen" size={18} />
                </span>
              </Link>
            ))}
            {calling.map((c) => (
              <Link
                key={c.id}
                href={campaignAppHref(c.space_id, c.id)}
                className={styles.live}
                data-calling=""
                style={playerColorStyle(c.color, c.banner_url ? { ["--banner" as string]: `url("${c.banner_url}")` } : undefined)}
              >
                <span className={styles.liveBadge}>
                  <Icon name="bell" size={16} />
                  {c.role === "mestre" ? "Você chamou o grupo" : "O mestre está chamando"}
                </span>
                <span className={styles.liveName}>{c.name}</span>
                <span className={styles.liveSpace}>A sessão está começando. {spaceBy.get(c.space_id)?.name}</span>
                <span className={styles.liveCta}>
                  Ir para a Mesa <Icon name="doorOpen" size={18} />
                </span>
              </Link>
            ))}
          </section>
        )}

        {toVote.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.overline}>Quando é a próxima?</h3>
            <ul className={styles.upcoming}>
              {toVote.map((c) => (
                <li key={c.id}>
                  <Link href={campaignAppHref(c.space_id, c.id, "sessoes")} className={styles.upcomingItem} style={playerColorStyle(c.color)}>
                    <Icon name="calendar" size={20} className={styles.upcomingIcon} />
                    <span className={styles.upcomingText}>
                      <span className={styles.upcomingName}>{c.name}</span>
                      <span className={styles.spaceText}>{spaceBy.get(c.space_id)?.name}</span>
                    </span>
                    <span className={styles.upcomingWhen}>Responder a enquete</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {upcoming.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.overline}>Próximas sessões</h3>
            <ul className={styles.upcoming}>
              {upcoming.map((c) => (
                <li key={c.id}>
                  <Link href={campaignAppHref(c.space_id, c.id)} className={styles.upcomingItem} style={playerColorStyle(c.color)}>
                    <Icon name="calendar" size={20} className={styles.upcomingIcon} />
                    <span className={styles.upcomingText}>
                      <span className={styles.upcomingName}>{c.name}</span>
                      <span className={styles.spaceText}>{spaceBy.get(c.space_id)?.name}</span>
                    </span>
                    <span className={styles.upcomingWhen}>
                      <LocalTime iso={c.next_session_at!} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(lastCampaign || map) && (
          <section className={styles.section}>
            <h3 className={styles.overline}>Continuar de onde parou</h3>
            <ul className={styles.upcoming}>
              {lastCampaign && last && (
                <li>
                  <Link href={campaignAppHref(lastCampaign.space_id, lastCampaign.id)} className={styles.upcomingItem} style={playerColorStyle(lastCampaign.color)}>
                    <Icon name="dice" size={20} className={styles.upcomingIcon} />
                    <span className={styles.upcomingText}>
                      <span className={styles.upcomingName}>{lastCampaign.name}</span>
                      <span className={styles.spaceText}>
                        Sessão {last.number} · {spaceBy.get(lastCampaign.space_id)?.name}
                      </span>
                    </span>
                    <span className={styles.upcomingWhen}>
                      Jogada em <LocalTime iso={last.ended_at} />
                    </span>
                  </Link>
                </li>
              )}
              {map && (
                <li>
                  <Link href={`/forja/mapa?mapa=${map.id}`} className={styles.upcomingItem}>
                    <Icon name="map" size={20} className={styles.upcomingIcon} />
                    <span className={styles.upcomingText}>
                      <span className={styles.upcomingName}>{map.name}</span>
                      <span className={styles.spaceText}>Mapa na Forja · {spaceBy.get(map.space_id)?.name}</span>
                    </span>
                    <span className={styles.upcomingWhen}>Continuar pintando</span>
                  </Link>
                </li>
              )}
            </ul>
          </section>
        )}

        {news.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.overline}>Novidades dos seus Cenários</h3>
            <ul className={styles.upcoming}>
              {news.map((m) => {
                const ch = channelBy.get(m.channel_id)!;
                const sp = spaceBy.get(ch.space_id);
                return (
                  <li key={m.id}>
                    <Link href={appSpaceHref(ch.space_id, ch.id)} className={styles.upcomingItem} style={sp ? playerColorStyle(sp.color) : undefined}>
                      <Icon name="announcement" size={20} className={styles.upcomingIcon} />
                      <span className={styles.upcomingText}>
                        <span className={styles.upcomingName}>{m.content.length > 140 ? `${m.content.slice(0, 140)}…` : m.content}</span>
                        <span className={styles.spaceText}>
                          {sp?.name} · #{ch.name}
                          {m.author ? ` · ${m.author.display_name}` : ""}
                        </span>
                      </span>
                      <span className={styles.upcomingWhen}>
                        <LocalTime iso={m.created_at} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h3 className={styles.overline}>Seus Cenários</h3>
            <Link href={exploreHref} className={styles.more}>
              Explorar mais <Icon name="map" size={16} />
            </Link>
          </div>
          <div className={styles.grid}>
            {spaces.map((s) => (
              <Link key={s.id} href={appSpaceHref(s.id)} className={styles.space} style={playerColorStyle(s.color)}>
                <span className={styles.banner} style={s.banner_url ? { backgroundImage: `url("${s.banner_url}")` } : undefined} aria-hidden="true" />
                <span className={styles.spaceIcon} style={s.icon_url ? { backgroundImage: `url("${s.icon_url}")` } : undefined} aria-hidden="true">
                  {!s.icon_url && (s.icon_symbol ? <Icon name={s.icon_symbol as IconName} size={22} /> : s.short)}
                </span>
                <span className={styles.spaceBody}>
                  <span className={styles.spaceName}>{s.name}</span>
                  {s.description && <span className={styles.spaceText}>{s.description}</span>}
                  <span className={styles.spaceText}>
                    {s.owner_id === profile.id ? "Você é o dono" : "Membro"}
                    {campaigns.some((c) => c.space_id === s.id) && ` · ${campaigns.filter((c) => c.space_id === s.id).length} campanha(s) sua(s)`}
                  </span>
                </span>
              </Link>
            ))}
            <div className={styles.actions}>
              <Link href={createSpaceHref} className={styles.create}>
                <Icon name="plus" size={22} />
                Criar Cenário
              </Link>
              <Link href={exploreHref} className={styles.create}>
                <Icon name="map" size={22} />
                Explorar Cenários públicos
              </Link>
            </div>
          </div>
          {spaces.length === 0 && <p className={styles.spaceText}>Um Cenário é o universo do grupo: canais, compêndio e as campanhas que acontecem nesse mundo.</p>}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h3 className={styles.overline}>Amigos</h3>
            <Link href={friendsHref} className={styles.more}>
              {friends.length ? "Ver todos" : "Adicionar amigos"} <Icon name="users" size={16} />
            </Link>
          </div>
          {friends.length ? (
            <ul className={styles.friends}>
              {friends.map((f) => (
                <li key={f.id}>
                  <Link href={dmHref(f.username)} className={styles.friend} title={`Conversar com ${f.display_name}`}>
                    <Avatar name={f.display_name} src={f.avatar_url ?? undefined} color={f.color} size={48} />
                    <span className={styles.friendName}>{f.display_name.split(" ")[0]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.spaceText}>Chame seu grupo pelo link de amigo no seu perfil.</p>
          )}
        </section>

        {spaces.length === 0 && (
          <ButtonLink href={createSpaceHref} linkAs={Link} variant="primary" icon="plus">
            Criar meu primeiro Cenário
          </ButtonLink>
        )}
      </main>
    </>
  );
}
