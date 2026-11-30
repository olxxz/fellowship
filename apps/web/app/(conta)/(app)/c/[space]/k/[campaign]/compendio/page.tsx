import type { CompendiumEntry } from "@fellowship/db";
import type { Metadata } from "next";
import { CompendiumView } from "@/components/compendium/CompendiumView";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";
import { ENTRY_COLUMNS } from "@/lib/compendium";

export const metadata: Metadata = { title: "Compêndio da campanha" };

/** Compêndio da campanha: o recorte do compêndio do Cenário que esta campanha usa. */
export default async function CampaignCompendiumPage({ params }: { params: Promise<{ space: string; campaign: string }> }) {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/compendio`);
  const { data } = await c.supabase.from("compendium_entries").select(ENTRY_COLUMNS).eq("space_id", space).order("number");
  return (
    <>
      <ContentHeader icon="book" title="Compêndio" topic={c.campaign.name} />
      <CompendiumView
        title={`Compêndio de ${c.campaign.name}`}
        container={{ spaceId: space, campaignId: campaign }}
        entries={(data ?? []) as CompendiumEntry[]}
        canEdit={c.isMaster}
        uploadFolder={`${space}/personagens/${c.profile.id}`}
      />
    </>
  );
}
