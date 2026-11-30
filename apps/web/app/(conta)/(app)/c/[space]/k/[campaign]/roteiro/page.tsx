import type { Metadata } from "next";
import Link from "next/link";
import { Roteiro } from "@/components/adventure/Roteiro";
import { RoteiroActions } from "@/components/adventure/RoteiroActions";
import page from "@/components/compendium/Compendium.module.sass";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { adventureById } from "@/lib/adventures";
import { loadCampaign } from "@/lib/app/campaign-context";

export const metadata: Metadata = { title: "Roteiro" };

/** Roteiro do mestre de uma campanha que veio de uma aventura. Os jogadores não veem. */
export default async function RoteiroPage({ params }: { params: Promise<{ space: string; campaign: string }> }) {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/roteiro`);
  const a = c.campaign.adventure_id ? adventureById(c.campaign.adventure_id) : undefined;
  return (
    <>
      <ContentHeader icon="bookmark" title="Roteiro" topic={c.campaign.name} />
      <main className={page.page}>
        <div className={page.inner}>
          {!c.isMaster ? (
            <p className={page.empty}>Só o mestre vê o roteiro.</p>
          ) : !a ? (
            <p className={page.empty}>
              Esta campanha não veio de uma aventura. Escolha uma em <Link href="/a">Aventuras</Link> e use “Mestrar com o grupo”.
            </p>
          ) : (
            <>
              <RoteiroActions spaceId={space} campaignId={campaign} />
              <Roteiro adventure={a} />
            </>
          )}
        </div>
      </main>
    </>
  );
}
