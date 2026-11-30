import type { VoiceNote } from "@/components/sheet/VoiceNotes";

/** Uma nota da ficha: texto, imagem ou gravação de voz. A área de notas é uma lista delas, em qualquer ordem. */
export type NoteBlock =
  | { id: string; tipo: "texto"; titulo: string; texto: string }
  | { id: string; tipo: "imagem"; url: string; legenda: string }
  | { id: string; tipo: "voz"; titulo: string; url: string; segundos: number };

export const noteId = () => crypto.randomUUID().slice(0, 8);

/**
 * Notas da ficha a partir do que ela tem: as notas novas (`anotacoes`) ou, em fichas antigas, o texto das notas,
 * as anotações de kills/deaths e as gravações de voz, que viram notas da lista.
 */
export function notesOf(sheet: { anotacoes?: NoteBlock[]; notas?: string; vozes?: VoiceNote[]; kills?: string[]; deaths?: string[] }, legacyText: boolean): NoteBlock[] {
  if (Array.isArray(sheet.anotacoes)) return sheet.anotacoes;
  const out: NoteBlock[] = [];
  if (legacyText && sheet.notas?.trim()) out.push({ id: "notas", tipo: "texto", titulo: "", texto: sheet.notas });
  const kd = [sheet.kills?.length ? `Kills: ${sheet.kills.join(", ")}` : "", sheet.deaths?.length ? `Deaths: ${sheet.deaths.join(", ")}` : ""].filter(Boolean).join("\n");
  if (legacyText && kd) out.push({ id: "kd", tipo: "texto", titulo: "K/D", texto: kd });
  for (const v of sheet.vozes ?? []) out.push({ id: v.id, tipo: "voz", titulo: v.titulo, url: v.url, segundos: v.segundos });
  return out;
}
