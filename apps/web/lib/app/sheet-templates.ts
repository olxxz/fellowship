import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeTemplate } from "@/lib/sheets/ficha/normalize";

/** Limite do banco é 64 KiB (pg_column_size); o JSON fica abaixo disso com folga. */
const MAX_JSON = 60_000;

export type TemplateWrite = { error?: string; id?: string };

/**
 * Grava um modelo de ficha da pessoa. Sem `id`, ou com o `id` de um modelo que não é dela, cria um novo; com o `id`
 * dela, atualiza. A árvore passa pela mesma normalização da tela, então o banco nunca guarda um modelo quebrado.
 */
export async function writeTemplate(supabase: SupabaseClient, meId: string, input: { id: string | null; name: string; config: unknown }): Promise<TemplateWrite> {
  const name = input.name.trim().slice(0, 60);
  if (!name) return { error: "Dê um nome ao modelo." };
  const config = normalizeTemplate(input.config);
  if (JSON.stringify(config).length > MAX_JSON) return { error: "O modelo ficou grande demais. Tire alguns campos ou listas." };
  let id = input.id;
  if (id) {
    const { data: own } = await supabase.from("sheet_templates").select("owner_id").eq("id", id).maybeSingle<{ owner_id: string }>();
    if (own?.owner_id !== meId) id = null;
  }
  if (id) {
    const { error } = await supabase.from("sheet_templates").update({ name, base: "blocos", config, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) {
      console.error("modelo: atualizar", error);
      return { error: "Não foi possível salvar o modelo." };
    }
    return { id };
  }
  const { data, error } = await supabase.from("sheet_templates").insert({ name, base: "blocos", config }).select("id").single<{ id: string }>();
  if (error || !data) {
    console.error("modelo: criar", error);
    return { error: "Não foi possível criar o modelo." };
  }
  return { id: data.id };
}
