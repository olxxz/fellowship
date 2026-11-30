import { Permission } from "@fellowship/core";
import type { CompendiumEntry, Pack } from "@fellowship/db";
import type { Metadata } from "next";
import { CompendiumView } from "@/components/compendium/CompendiumView";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { getSpaceCampaigns, getSpaceView, requireAccount } from "@/lib/app/queries";
import { ENTRY_COLUMNS, PACK_COLUMNS } from "@/lib/compendium";

export const metadata: Metadata = { title: "Compêndio" };

/** Compêndio do Cenário: criaturas, itens, armas, magias, locais, facções… com nº único. */
export default async function CompendiumPage({ params }: { params: Promise<{ space: string }> }) {
  const { space } = await params;
  const { supabase, profile } = await requireAccount(`/c/${space}/compendio`);
  const [view, campaigns, entries, packs] = await Promise.all([
    getSpaceView(supabase, space),
    getSpaceCampaigns(supabase, space, profile.id),
    supabase.from("compendium_entries").select(ENTRY_COLUMNS).eq("space_id", space).order("number"),
    supabase.from("packs").select(PACK_COLUMNS).order("name"),
  ]);
  const canEdit = (view.permissions & Permission.MANAGE_COMPENDIUM) !== 0 || campaigns.some((c) => c.myRole === "mestre");
  return (
    <>
      <ContentHeader icon="book" title="Compêndio" topic={view.space.name} />
      <CompendiumView
        title={`Compêndio de ${view.space.name}`}
        container={{ spaceId: space }}
        entries={(entries.data ?? []) as CompendiumEntry[]}
        canEdit={canEdit}
        uploadFolder={`${space}/personagens/${profile.id}`}
        packs={(packs.data ?? []) as Pack[]}
      />
    </>
  );
}
