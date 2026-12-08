import type { Metadata } from "next";
import { MesaRoom } from "@/components/campaign/mesa/MesaRoom";
import { loadCampaign } from "@/lib/app/campaign-context";
import { loadMesa } from "@/lib/app/mesa-loader";

type Params = Promise<{ space: string; campaign: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}`);
  return { title: `Mesa · ${c.campaign.name}` };
}

/** A Mesa (beta): o palco da campanha (voz com os personagens, cena, dados, ficha) com o chat Ingame/Outgame ao lado. */
export default async function MesaPage({ params }: { params: Params }) {
  const { space, campaign } = await params;
  const { props } = await loadMesa(space, campaign, `/c/${space}/k/${campaign}`);
  return <MesaRoom {...props} />;
}
