import { CharacterList } from "@/components/campaign/CharacterList";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";

export default async function CharactersPage({ params }: { params: Promise<{ space: string; campaign: string }> }) {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/personagens`);
  return (
    <>
    <ContentHeader icon="sheet" title="Fichas" topic={`${c.campaign.name} · ${c.model.name}`} />
    <CharacterList
      spaceId={space}
      campaign={c.campaign}
      characters={c.characters}
      owners={Object.fromEntries(Object.entries(c.profiles).map(([id, p]) => [id, p.display_name]))}
      isMaster={c.isMaster}
      canCreate={c.myRole === "mestre" || c.myRole === "jogador"}
      meId={c.profile.id}
      model={c.model}
      players={c.members.filter((m) => m.role === "jogador").map((m) => ({ id: m.user_id, name: c.profiles[m.user_id]?.display_name ?? "Jogador" }))}
    />
    </>
  );
}
