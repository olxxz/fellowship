// Arquivo de modelo de ficha (exportar e importar): JSON com uma marca, o nome e a árvore. Aceita também a árvore
// solta, para quem montou o JSON à mão.
import type { SheetTemplate } from "./model";
import { normalizeTemplate } from "./normalize";

const MARK = "modelo-de-ficha";

export function templateFile(name: string, t: SheetTemplate): string {
  return JSON.stringify({ fellowship: MARK, nome: name, modelo: normalizeTemplate(t) }, null, 2);
}

/** O modelo do arquivo, ou null se não for um modelo (ou vier vazio). */
export function parseTemplateFile(text: string): { nome: string | null; modelo: SheetTemplate } | null {
  try {
    const data = JSON.parse(text) as { nome?: unknown; modelo?: unknown };
    if (!data || typeof data !== "object") return null;
    const modelo = normalizeTemplate(data.modelo ?? data);
    if (!modelo.raiz.length) return null;
    const nome = typeof data.nome === "string" && data.nome.trim() ? data.nome.trim().slice(0, 60) : null;
    return { nome, modelo };
  } catch {
    return null;
  }
}

/** Baixa o modelo como arquivo (no navegador). */
export function downloadTemplate(name: string, t: SheetTemplate) {
  const blob = new Blob([templateFile(name, t)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.trim() || "ficha"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
