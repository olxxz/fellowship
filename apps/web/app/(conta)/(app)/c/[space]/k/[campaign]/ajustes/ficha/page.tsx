import type { CustomSheetTemplate } from "@fellowship/db";
import { EmptyState } from "@/components/common/EmptyState";
import { CampaignSheetEditor } from "@/components/campaign/sheet-editor/CampaignSheetEditor";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { loadCampaign } from "@/lib/app/campaign-context";
import { presetById } from "@/lib/sheets/ficha/presets";
import { sheetModel } from "@/lib/sheets/template";
import { campaignAppHref } from "@/lib/routes";

/**
 * Editor da ficha da campanha (só o mestre). `?de=` escolhe o ponto de partida (zero, simples, homebrew, dnd); sem
 * ele, edita o modelo atual (se for seu) ou uma cópia dele. Tudo é a mesma ficha em árvore.
 */
export default async function SheetEditorPage({ params, searchParams }: { params: Promise<{ space: string; campaign: string }>; searchParams: Promise<{ de?: string }> }) {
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
  const { data } = await c.supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("owner_id", c.profile.id).order("updated_at", { ascending: false });
  const mine = ((data ?? []) as CustomSheetTemplate[]).map((t) => ({ id: t.id, name: t.name, config: sheetModel(t.base, t).config }));
  const preset = de ? presetById(de) : undefined;
  const own = !!c.template && c.template.owner_id === c.profile.id;
  const initial = preset
    ? { id: null, name: preset.id === "zero" ? "Meu sistema" : `${preset.nome} (meu)`, config: preset.make() }
    : { id: own ? c.model.templateId : null, name: own ? c.model.name : `${c.model.name} (meu)`, config: c.model.config };
  return (
    <>
      {header}
      <CampaignSheetEditor spaceId={space} campaignId={campaign} meId={c.profile.id} initial={initial} automation={c.campaign.sheet_automation ?? true} backHref={campaignAppHref(space, campaign, "ajustes")} mine={mine} />
    </>
  );
}
