/**
 * Spoiler no chat: o que fica entre `||` e `||` aparece tampado até alguém tocar.
 * Precisa de texto de verdade dentro (`|| ||` fica como está) e pode ocupar várias linhas.
 * A mesma regra existe no banco (`private.hide_spoilers`), para os avisos no celular.
 */
const SPOILER = /\|\|([\s\S]+?)\|\|/g;

/** O que aparece no lugar do spoiler em textos curtos (avisos, citações, buscas). */
export const SPOILER_MASK = "[spoiler]";

export interface TextPart {
  text: string;
  spoiler: boolean;
}

/** Divide o texto em trechos comuns e spoilers, na ordem. */
export function splitSpoilers(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(SPOILER)) {
    const inner = m[1]!;
    if (!inner.trim()) continue;
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: text.slice(last, i), spoiler: false });
    parts.push({ text: inner, spoiler: true });
    last = i + m[0].length;
  }
  if (last < text.length || parts.length === 0) parts.push({ text: text.slice(last), spoiler: false });
  return parts;
}

/** Troca cada spoiler por `[spoiler]` (para mostrar o texto sem estragar a surpresa). */
export function hideSpoilers(text: string): string {
  return splitSpoilers(text)
    .map((p) => (p.spoiler ? SPOILER_MASK : p.text))
    .join("");
}
