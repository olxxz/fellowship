"use client";

import { toast } from "@fellowship/ui";
import type { CampaignSystem, CustomSheetTemplate } from "@fellowship/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import settings from "@/components/account/Settings.module.sass";
import { setCampaignAutomationAction, setCampaignTemplateAction } from "@/lib/app/campaign-actions";
import { campaignAppHref, templatesHref } from "@/lib/routes";
import { SYSTEM_NAMES, type SheetModel } from "@/lib/sheets/template";
import styles from "./Campaign.module.sass";

/**
 * Ficha da campanha (só o mestre): uma por campanha. Escolhe um modelo pronto ou um seu; "Editar ficha" abre o
 * editor em árvore (num modelo pronto, salvar cria uma cópia sua, e o original continua igual para todo mundo).
 */
export function SheetTemplateSettings({ spaceId, campaignId, model, mine, automation = true }: { spaceId: string; campaignId: string; model: SheetModel; mine: CustomSheetTemplate[]; automation?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const system: CampaignSystem = model.source.base === "arvore" ? "blocos" : model.source.base;
  const current = model.templateId ?? system;
  const own = !!model.templateId && mine.some((t) => t.id === model.templateId);
  const editor = `${campaignAppHref(spaceId, campaignId, "ajustes")}/ficha`;
  const options: Array<{ value: string; label: string }> = [
    { value: "homebrew", label: SYSTEM_NAMES.homebrew },
    { value: "dnd2024", label: SYSTEM_NAMES.dnd2024 },
    { value: "blocos", label: "Simples" },
    ...mine.map((t) => ({ value: t.id, label: `${t.name} (seu)` })),
  ];
  if (model.templateId && !own) options.push({ value: model.templateId, label: `${model.name} (de outro mestre)` });

  function choose(value: string) {
    const tpl = mine.find((t) => t.id === value);
    start(async () => {
      const r = tpl
        ? await setCampaignTemplateAction(spaceId, campaignId, tpl.base, tpl.id)
        : value === model.templateId
          ? await setCampaignTemplateAction(spaceId, campaignId, system, value)
          : await setCampaignTemplateAction(spaceId, campaignId, value as CampaignSystem, null);
      if (r.error) return void toast.error(r.error);
      toast.success("Ficha da campanha trocada", "As fichas dos personagens passam a usar este modelo; o que já foi preenchido fica guardado.");
      router.refresh();
    });
  }

  return (
    <section className={settings.section}>
      <h3 className={settings.sectionTitle}>Ficha da campanha</h3>
      <p className={settings.help}>
        Todos os personagens desta campanha usam a mesma ficha. Trocar não apaga nada: os valores continuam guardados. Os seus modelos ficam em{" "}
        <Link href={templatesHref}>Modelos de ficha</Link>.
      </p>
      <div className={settings.inlineForm}>
        <select className={settings.input} value={current} disabled={pending} aria-label="Modelo de ficha" onChange={(e) => choose(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Link className={styles.templateLink} href={editor}>
          <span aria-hidden="true">✎</span> {own ? "Editar ficha" : "Editar (cria uma cópia sua)"}
        </Link>
      </div>
      <div className={styles.templateCta}>
        <div>
          <strong>Um sistema seu</strong>
          <p className={settings.help}>Monte do zero: grupos dentro de grupos, recursos em barra, corações ou chamas, fórmulas com variáveis, listas repetíveis, perícias e moedas.</p>
        </div>
        <Link className={styles.templateLinkGhost} href={`${editor}?de=zero`}>
          Começar do zero
        </Link>
      </div>
      <label className={settings.switchRow}>
        <input
          type="checkbox"
          role="switch"
          checked={automation}
          disabled={pending}
          onChange={(e) =>
            start(async () => {
              const r = await setCampaignAutomationAction(spaceId, campaignId, e.target.checked);
              if (r.error) return void toast.error(r.error);
              router.refresh();
            })
          }
        />
        <span className={settings.field}>
          <span className={settings.label}>Ficha automática</span>
          <span className={settings.help}>Ligada: fórmulas calculam, itens somam bônus, XP sobe o nível e armas rolam o dano sozinhas. Desligada (anotação livre): os mesmos campos, tudo escrito à mão.</span>
        </span>
      </label>
    </section>
  );
}
