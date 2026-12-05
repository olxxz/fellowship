"use client";

import { Button, Modal, toast } from "@fellowship/ui";
import type { Character } from "@fellowship/db";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import settings from "@/components/account/Settings.module.sass";
import { grantAction } from "@/lib/app/campaign-actions";
import { grantableNodes } from "@/lib/sheets/ficha/values";
import type { SheetModel } from "@/lib/sheets/template";
import styles from "./Campaign.module.sass";

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * O mestre dá um valor a várias fichas de uma vez (350 de XP para o grupo). As regras do modelo valem: XP que
 * passa do máximo sobe o nível e guarda a sobra. Quem estiver com a ficha aberta vê mudar na hora.
 */
export function GrantDialog({ spaceId, campaignId, model, characters, onClose }: { spaceId: string; campaignId: string; model: SheetModel; characters: Character[]; onClose: () => void }) {
  const router = useRouter();
  const nodes = useMemo(() => grantableNodes(model.config), [model.config]);
  const [key, setKey] = useState(() => (nodes.find((n) => n.key === "xp") ?? nodes[0])?.key ?? "");
  const [amount, setAmount] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(characters.filter((c) => c.kind === "pc").map((c) => c.id)));
  const [pending, start] = useTransition();
  const label = nodes.find((n) => n.key === key)?.label ?? key;
  const delta = Number(amount.replace(",", "."));
  const toggle = (id: string) => setChosen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const pcs = characters.filter((c) => c.kind === "pc");
  const npcs = characters.filter((c) => c.kind === "npc");

  const group = (title: string, list: Character[]) =>
    list.length > 0 && (
      <fieldset className={styles.grantGroup}>
        <legend className={settings.label}>{title}</legend>
        {list.map((c) => (
          <label key={c.id} className={styles.grantRow}>
            <input type="checkbox" checked={chosen.has(c.id)} onChange={() => toggle(c.id)} />
            <span>{c.name}</span>
          </label>
        ))}
      </fieldset>
    );

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Dar valores" description="Some (ou tire, com número negativo) em várias fichas de uma vez.">
      <form
        className={settings.dialogSection}
        onSubmit={(e) => {
          e.preventDefault();
          if (!key) return;
          if (!Number.isFinite(delta) || delta === 0) return toast.error("Escreva quanto dar (diferente de zero).");
          if (!chosen.size) return toast.error("Escolha ao menos um personagem.");
          start(async () => {
            const r = await grantAction(spaceId, campaignId, { characterIds: [...chosen], key, delta });
            if (r.error || !r.changed) return void toast.error(r.error ?? "Não foi possível dar os valores.");
            const efeitos = r.changed.flatMap((c) => c.efeitos.map((e) => `${c.name}: ${e.label} ${fmt(e.antes)} → ${fmt(e.depois)}`));
            const who = r.changed.length === 1 ? r.changed[0]!.name : `${r.changed.length} personagens`;
            toast.success(`${delta > 0 ? "+" : ""}${fmt(delta)} ${label} para ${who}`, efeitos.length ? efeitos.slice(0, 4).join(" · ") : r.skipped ? `${r.skipped} ficha(s) ficaram como estavam.` : undefined);
            router.refresh();
            onClose();
          });
        }}
      >
        <div className={styles.grantTop}>
          <label className={settings.field}>
            <span className={settings.label}>O quê</span>
            <select className={settings.input} value={key} onChange={(e) => setKey(e.target.value)}>
              {nodes.map((n) => (
                <option key={n.key} value={n.key}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label className={settings.field}>
            <span className={settings.label}>Quanto</span>
            <input className={settings.input} inputMode="decimal" value={amount} placeholder="350" autoFocus onChange={(e) => setAmount(e.target.value.replace(/[^\d,.-]/g, "").slice(0, 12))} />
          </label>
        </div>
        <div className={styles.grantList}>
          {group("Personagens", pcs)}
          {group("NPCs", npcs)}
        </div>
        <div className={settings.actions}>
          <Button type="submit" variant="primary" icon="plusMinus" loading={pending} loadingLabel="Dando…">
            {chosen.size ? `Dar para ${chosen.size}` : "Dar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
