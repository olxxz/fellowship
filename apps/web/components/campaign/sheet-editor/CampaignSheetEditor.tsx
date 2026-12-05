"use client";

import { useState } from "react";
import { saveTemplateAction } from "@/lib/app/campaign-actions";
import type { SheetTemplate } from "@/lib/sheets/ficha/model";
import { SheetEditor, type EditorSource } from "./SheetEditor";

/**
 * O editor no modelo da campanha: salvar grava o modelo (novo, na primeira vez; o mesmo, depois) e já o põe na
 * campanha. As fichas dos personagens convertem ao abrir, guardando o original.
 */
export function CampaignSheetEditor({
  spaceId,
  campaignId,
  meId,
  initial,
  automation,
  backHref,
  mine,
}: {
  spaceId: string;
  campaignId: string;
  meId: string;
  initial: { id: string | null; name: string; config: SheetTemplate };
  automation: boolean;
  backHref: string;
  mine: Array<{ id: string; name: string; config: SheetTemplate }>;
}) {
  const [id, setId] = useState(initial.id);
  const sources: EditorSource[] = mine.map((m) => ({ id: m.id, nome: m.name, descricao: "Um modelo seu.", make: () => structuredClone(m.config) }));
  return (
    <SheetEditor
      initial={initial}
      meId={meId}
      backHref={backHref}
      backLabel="Ajustes"
      automation={automation}
      saveLabel={id ? "Salvar" : "Salvar e usar"}
      extraSources={sources}
      onSave={async (name, config) => {
        const r = await saveTemplateAction(spaceId, campaignId, { id, name, base: "blocos", config: config as unknown as Record<string, unknown> });
        if (r.id) setId(r.id);
        return r;
      }}
    />
  );
}
