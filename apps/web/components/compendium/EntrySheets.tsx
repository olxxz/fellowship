"use client";

import { Button, toast } from "@fellowship/ui";
import type { CompendiumEntry } from "@fellowship/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createSheetFromEntryAction } from "@/lib/app/compendium-link-actions";
import { characterHref } from "@/lib/routes";
import { getBrowserClient } from "@/lib/supabase/client";
import styles from "./Compendium.module.sass";

interface SheetRow {
  id: string;
  name: string;
  campaign_id: string;
  campaign: { name: string } | null;
}

/**
 * As fichas ligadas a este personagem ou criatura (uma por campanha). Na campanha, quem cuida do compêndio cria a
 * ficha daqui, já ligada: nome, imagem e cor passam a andar juntos nos dois lados.
 */
export function EntrySheets({ entry, campaignId, canEdit }: { entry: CompendiumEntry; campaignId?: string; canEdit: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<SheetRow[] | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let alive = true;
    void getBrowserClient()
      .from("characters")
      .select("id, name, campaign_id, campaign:campaigns(name)")
      .eq("entry_id", entry.id)
      .then(({ data, error }) => alive && setRows(error ? [] : ((data ?? []) as unknown as SheetRow[])));
    return () => {
      alive = false;
    };
  }, [entry.id]);
  if (rows === null || !entry.space_id) return null;
  const here = campaignId ? rows.find((r) => r.campaign_id === campaignId) : undefined;
  const canCreate = canEdit && !!campaignId && !here;
  if (!rows.length && !canCreate) return null;
  return (
    <section className={styles.members} aria-label="Fichas">
      <h3 className={styles.membersTitle}>Fichas {rows.length > 0 && <span>{rows.length}</span>}</h3>
      {rows.length > 0 && (
        <ul className={styles.memberList}>
          {rows.map((r) => (
            <li key={r.id} className={styles.member}>
              <span className={styles.memberText}>
                <Link className={styles.linkButton} href={characterHref(entry.space_id!, r.campaign_id, r.id)}>
                  {r.name}
                </Link>
                <span className={styles.help}>{r.campaign?.name ?? "Campanha"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {canCreate && (
        <Button
          icon="sheet"
          loading={pending}
          loadingLabel="Criando…"
          onClick={() =>
            start(async () => {
              const r = await createSheetFromEntryAction(entry.space_id!, campaignId!, entry.id);
              if (r.error !== undefined) return void toast.error(r.error);
              toast.success(`Ficha de ${entry.name} criada`, "Está em Fichas, escondida dos jogadores, e ligada a esta entrada.");
              router.push(characterHref(entry.space_id!, campaignId!, r.characterId));
            })
          }
        >
          Criar ficha nesta campanha
        </Button>
      )}
    </section>
  );
}
