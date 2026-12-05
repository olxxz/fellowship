"use client";

import { useState } from "react";
import { SheetEditor, type EditorSource } from "@/components/campaign/sheet-editor/SheetEditor";
import { saveMyTemplateAction } from "@/lib/app/template-actions";
import type { SheetTemplate } from "@/lib/sheets/ficha/model";
import { templateHref, templatesHref } from "@/lib/routes";

/** O editor num modelo da conta, fora de campanha. Na primeira gravação o endereço passa a ser o do modelo criado. */
export function AccountSheetEditor({
  meId,
  initial,
  mine,
}: {
  meId: string;
  initial: { id: string | null; name: string; config: SheetTemplate };
  mine: Array<{ id: string; name: string; config: SheetTemplate }>;
}) {
  const [id, setId] = useState(initial.id);
  const sources: EditorSource[] = mine.filter((m) => m.id !== id).map((m) => ({ id: m.id, nome: m.name, descricao: "Um modelo seu.", make: () => structuredClone(m.config) }));
  return (
    <SheetEditor
      initial={initial}
      meId={meId}
      backHref={templatesHref}
      backLabel="Modelos"
      saveLabel="Salvar"
      extraSources={sources}
      onSave={async (name, config) => {
        const r = await saveMyTemplateAction({ id, name, config });
        if (r.id && r.id !== id) {
          setId(r.id);
          // Sem remontar o editor: só troca o endereço (recarregar abre o modelo salvo).
          window.history.replaceState(null, "", templateHref(r.id));
        }
        return r;
      }}
    />
  );
}
