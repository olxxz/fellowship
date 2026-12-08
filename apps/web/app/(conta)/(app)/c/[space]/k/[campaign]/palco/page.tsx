import type { Metadata } from "next";
import { PalcoRoom } from "@/components/palco/PalcoRoom";
import { loadCampaign } from "@/lib/app/campaign-context";
import { loadMesa } from "@/lib/app/mesa-loader";

type Params = Promise<{ space: string; campaign: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/palco`);
  return { title: `Palco · ${c.campaign.name}` };
}

/**
 * O Palco, a Mesa 1.0: a cena ocupa a tela inteira e o resto aparece só quando é preciso. Lê o mesmo que a Mesa
 * beta (loadMesa); as duas convivem até o Palco fazer tudo o que a beta faz.
 */
export default async function PalcoPage({ params }: { params: Params }) {
  const { space, campaign } = await params;
  const { props } = await loadMesa(space, campaign, `/c/${space}/k/${campaign}/palco`);
  return <PalcoRoom {...props} />;
}
