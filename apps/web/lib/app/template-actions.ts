"use server";

import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/app/queries";
import { writeTemplate, type TemplateWrite } from "@/lib/app/sheet-templates";
import { templatesHref } from "@/lib/routes";

// Modelos de ficha da conta ("Meus modelos"): servem a qualquer campanha em que a pessoa seja mestre.

/** Salva um modelo seu fora de campanha (novo, ou o mesmo se o `id` for seu). */
export async function saveMyTemplateAction(input: { id: string | null; name: string; config: unknown }): Promise<TemplateWrite> {
  const { supabase, profile } = await requireAccount();
  const w = await writeTemplate(supabase, profile.id, input);
  if (w.id) revalidatePath(templatesHref, "layout");
  return w;
}

/** Cópia de um modelo que você enxerga (seu, ou de uma campanha sua): vira seu, com "(cópia)" no nome. */
export async function duplicateTemplateAction(id: string): Promise<TemplateWrite> {
  const { supabase, profile } = await requireAccount();
  const { data } = await supabase.from("sheet_templates").select("name, base, config").eq("id", id).maybeSingle<{ name: string; base: string; config: unknown }>();
  if (!data) return { error: "Modelo não encontrado." };
  if (data.base !== "blocos") return { error: "Abra este modelo no editor e salve uma vez antes de duplicar." };
  const w = await writeTemplate(supabase, profile.id, { id: null, name: `${data.name.slice(0, 52)} (cópia)`, config: data.config });
  if (w.id) revalidatePath(templatesHref, "layout");
  return w;
}

/**
 * Apaga um modelo seu. Se alguma campanha usa, não apaga (as fichas dela ficariam sem molde): diz quais são, para
 * trocar a ficha delas antes.
 */
export async function deleteTemplateAction(id: string): Promise<{ error?: string }> {
  const { supabase, profile } = await requireAccount();
  const { data: used } = await supabase.from("campaigns").select("name").eq("template_id", id).limit(4);
  if (used?.length) {
    const names = used.map((c: { name: string }) => c.name).join(", ");
    return { error: `Este modelo está em uso (${names}). Troque a ficha dessas campanhas antes de apagar.` };
  }
  const { error, count } = await supabase.from("sheet_templates").delete({ count: "exact" }).eq("id", id).eq("owner_id", profile.id);
  if (error || !count) {
    if (error) console.error("modelo: apagar", error);
    return { error: "Não foi possível apagar o modelo." };
  }
  revalidatePath(templatesHref, "layout");
  return {};
}

/** Seus modelos, do mais recente ao mais antigo (para escolher ao criar uma campanha). */
export async function listMyTemplatesAction(): Promise<Array<{ id: string; name: string }>> {
  const { supabase, profile } = await requireAccount();
  const { data } = await supabase.from("sheet_templates").select("id, name").eq("owner_id", profile.id).order("updated_at", { ascending: false }).limit(100);
  return (data ?? []) as Array<{ id: string; name: string }>;
}
