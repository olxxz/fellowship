import type { Metadata } from "next";
import { HandoutView, type Handout } from "@/components/campaign/Handouts";
import { HANDOUT_COLUMNS } from "@/lib/handouts";
import styles from "@/components/campaign/Handouts.module.sass";
import page from "@/components/compendium/Compendium.module.sass";
import { LocalTime } from "@/components/common/LocalTime";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";

export const metadata: Metadata = { title: "Handouts" };

/** Handouts da campanha: o mestre vê todos; cada jogador, os que recebeu. */
export default async function HandoutsPage({ params }: { params: Promise<{ space: string; campaign: string }> }) {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/handouts`);
  const { data } = await c.supabase.from("handouts").select(HANDOUT_COLUMNS).eq("campaign_id", campaign).order("created_at", { ascending: false });
  const list = (data ?? []) as Handout[];
  return (
    <>
      <ContentHeader icon="eye" title="Handouts" topic={c.campaign.name} />
      <main className={page.page}>
        <div className={page.inner}>
          <h2 className={page.title}>Handouts</h2>
          <p className={page.help}>{c.isMaster ? "Tudo o que você mostrou. Para mostrar um novo, use o botão de handout na Mesa." : "O que o mestre mostrou para você."}</p>
          {list.length === 0 ? (
            <p className={page.empty}>Nenhum handout ainda.</p>
          ) : (
            <ul className={styles.list}>
              {list.map((h) => (
                <li key={h.id}>
                  <strong>{h.title}</strong>
                  <span className={page.help}>
                    <LocalTime iso={h.created_at} />
                    {c.isMaster && ` · ${h.recipients ? `${h.recipients.length} pessoa(s)` : "todos"}`}
                  </span>
                  <HandoutView handout={h} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
