import { EmptyState } from "@/components/common/EmptyState";
import { SheetBuilder } from "@/components/campaign/SheetBuilder";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";
import { PRESETS, type BlockConfig } from "@/lib/sheets/blocks";

/**
 * Editor da ficha em blocos (só o mestre): monta o modelo da campanha a partir de um modelo pronto ou do zero.
 * `?de=` escolhe o ponto de partida (zero, simples, homebrew, dnd); sem ele, edita o modelo em blocos atual ou
 * parte do sistema que a campanha usa hoje.
 */
export default async function SheetBuilderPage({ params, searchParams }: { params: Promise<{ space: string; campaign: string }>; searchParams: Promise<{ de?: string }> }) {
  const { space, campaign } = await params;
  const { de } = await searchParams;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}/ajustes/ficha`);
  const header = <ContentHeader icon="sheet" title="Editor de ficha" topic={c.campaign.name} />;
  if (!c.isMaster)
    return (
      <>
        {header}
        <EmptyState icon="lock" title="Só o mestre monta a ficha da campanha" />
      </>
    );
  const src = c.model.source;
  const own = src.base === "blocos" && !!c.template && c.template.owner_id === c.profile.id;
  const preset = de && PRESETS[de] ? de : null;
  let initial: { id: string | null; name: string; config: BlockConfig };
  if (!preset && src.base === "blocos") initial = { id: own ? c.model.templateId : null, name: own ? c.model.name : `${c.model.name} (cópia)`, config: src.config };
  else {
    const key = preset ?? (src.base === "dnd2024" ? "dnd" : src.base === "arvore" ? "simples" : "homebrew");
    initial = { id: null, name: key === "zero" ? "Meu sistema" : `${PRESETS[key]!.nome} (meu)`, config: PRESETS[key]!.make() };
  }
  return (
    <>
      {header}
      <SheetBuilder spaceId={space} campaignId={campaign} initial={initial} automation={c.campaign.sheet_automation ?? true} />
    </>
  );
}
