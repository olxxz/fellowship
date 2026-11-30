"use client";

import { Button, toast } from "@fellowship/ui";
import { useTransition } from "react";
import { createAdventureNpcsAction, reimportAdventureAction } from "@/lib/app/campaign-actions";
import styles from "./Roteiro.module.sass";

/** Ações do mestre no roteiro: criar as fichas dos NPCs e trazer assets novos da aventura. */
export function RoteiroActions({ spaceId, campaignId }: { spaceId: string; campaignId: string }) {
  const [npcs, startNpcs] = useTransition();
  const [assets, startAssets] = useTransition();
  return (
    <div className={styles.actions}>
      <Button
        icon="sheet"
        loading={npcs}
        loadingLabel="Criando…"
        onClick={() =>
          startNpcs(async () => {
            const r = await createAdventureNpcsAction(spaceId, campaignId);
            if (r.error) toast.error(r.error);
            else toast.success(r.count ? `${r.count} ficha(s) de NPC criada(s)` : "Os NPCs já têm ficha");
          })
        }
      >
        Criar fichas dos NPCs
      </Button>
      <Button
        icon="book"
        loading={assets}
        loadingLabel="Atualizando…"
        onClick={() =>
          startAssets(async () => {
            const r = await reimportAdventureAction(spaceId, campaignId);
            if (r.error) toast.error(r.error);
            else toast.success(r.count ? `${r.count} asset(s) novo(s) no compêndio` : "O compêndio já tem tudo");
          })
        }
      >
        Atualizar assets do compêndio
      </Button>
    </div>
  );
}
