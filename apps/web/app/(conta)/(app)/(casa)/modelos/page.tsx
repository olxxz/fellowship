import type { CustomSheetTemplate } from "@fellowship/db";
import type { Metadata } from "next";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { TemplateLibrary, type TemplateCard } from "@/components/sheet-templates/TemplateLibrary";
import { requireAccount } from "@/lib/app/queries";
import { allNodes, hasTabs } from "@/lib/sheets/ficha/tree";
import { sheetModel } from "@/lib/sheets/template";
import { campaignAppHref, templatesHref } from "@/lib/routes";

export const metadata: Metadata = { title: "Modelos de ficha" };

/** Modelos de ficha da conta: criar (do zero ou de um pronto), editar, duplicar, exportar, importar e apagar. */
export default async function TemplatesPage() {
  const { supabase, profile } = await requireAccount(templatesHref);
  const { data } = await supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("owner_id", profile.id).order("updated_at", { ascending: false });
  const own = (data ?? []) as CustomSheetTemplate[];
  const { data: uses } = own.length
    ? await supabase
        .from("campaigns")
        .select("id, name, space_id, template_id")
        .in(
          "template_id",
          own.map((t) => t.id),
        )
    : { data: [] };
  const usedBy = new Map<string, Array<{ name: string; href: string }>>();
  for (const c of (uses ?? []) as Array<{ id: string; name: string; space_id: string; template_id: string }>) {
    usedBy.set(c.template_id, [...(usedBy.get(c.template_id) ?? []), { name: c.name, href: campaignAppHref(c.space_id, c.id, "ajustes") }]);
  }
  const cards: TemplateCard[] = own.map((t) => {
    const config = sheetModel(t.base, t).config;
    return {
      id: t.id,
      name: t.name,
      updatedAt: t.updated_at,
      fields: allNodes(config).filter((v) => v.node.tipo !== "aba" && v.node.tipo !== "grupo").length,
      tabs: hasTabs(config) ? config.raiz.length : 0,
      config,
      usedBy: usedBy.get(t.id) ?? [],
    };
  });
  return (
    <>
      <ContentHeader icon="sheet" title="Modelos de ficha" />
      <TemplateLibrary cards={cards} />
    </>
  );
}
