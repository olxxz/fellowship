import type { CustomSheetTemplate } from "@fellowship/db";
import type { Metadata } from "next";
import { EmptyState } from "@/components/common/EmptyState";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { AccountSheetEditor } from "@/components/sheet-templates/AccountSheetEditor";
import { requireAccount } from "@/lib/app/queries";
import { presetById } from "@/lib/sheets/ficha/presets";
import { sheetModel } from "@/lib/sheets/template";
import { templatesHref } from "@/lib/routes";

export const metadata: Metadata = { title: "Editor de ficha" };

/**
 * Editor de um modelo da conta. "novo" cria um a partir de `?de=` (zero, simples, homebrew, dnd); um id seu edita; o
 * de outra pessoa (que você enxerga por uma campanha) abre como cópia sua.
 */
export default async function TemplateEditorPage({ params, searchParams }: { params: Promise<{ template: string }>; searchParams: Promise<{ de?: string }> }) {
  const { template } = await params;
  const { de } = await searchParams;
  const { supabase, profile } = await requireAccount(`${templatesHref}/${template}`);
  const { data } = await supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("owner_id", profile.id).order("updated_at", { ascending: false });
  const own = (data ?? []) as CustomSheetTemplate[];
  const mine = own.map((t) => ({ id: t.id, name: t.name, config: sheetModel(t.base, t).config }));

  let initial: { id: string | null; name: string; config: ReturnType<typeof sheetModel>["config"] } | null = null;
  if (template === "novo") {
    const preset = presetById(de ?? "zero") ?? presetById("zero")!;
    initial = { id: null, name: preset.id === "zero" ? "Meu sistema" : `${preset.nome} (meu)`, config: preset.make() };
  } else {
    const t = mine.find((m) => m.id === template);
    if (t) initial = { id: t.id, name: t.name, config: t.config };
    else if (/^[0-9a-f-]{36}$/i.test(template)) {
      const { data: other } = await supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("id", template).maybeSingle<CustomSheetTemplate>();
      if (other) initial = { id: null, name: `${other.name.slice(0, 54)} (meu)`, config: sheetModel(other.base, other).config };
    }
  }

  return (
    <>
      <ContentHeader icon="sheet" title="Editor de ficha" topic={initial?.name} />
      {initial ? <AccountSheetEditor meId={profile.id} initial={initial} mine={mine} /> : <EmptyState icon="sheet" title="Modelo não encontrado">Ele pode ter sido apagado, ou não é seu.</EmptyState>}
    </>
  );
}
