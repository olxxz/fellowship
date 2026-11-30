import type { CompendiumEntry, Pack, Space } from "@fellowship/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompendiumView } from "@/components/compendium/CompendiumView";
import { PackToolbar } from "@/components/compendium/PackActions";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { getMySpaces, requireAccount } from "@/lib/app/queries";
import { ENTRY_COLUMNS, PACK_COLUMNS } from "@/lib/compendium";

export const metadata: Metadata = { title: "Pacote" };

export default async function PackPage({ params }: { params: Promise<{ pack: string }> }) {
  const { pack: id } = await params;
  const { supabase, profile } = await requireAccount(`/pacotes/${id}`);
  const [{ data: pack }, entries, spaces] = await Promise.all([
    supabase.from("packs").select(PACK_COLUMNS).eq("id", id).maybeSingle<Pack>(),
    supabase.from("compendium_entries").select(ENTRY_COLUMNS).eq("pack_id", id).order("number"),
    getMySpaces(supabase),
  ]);
  if (!pack) notFound();
  const mine = pack.owner_id === profile.id;
  return (
    <>
      <ContentHeader icon="box" title={pack.name} topic={pack.owner_id ? (mine ? "Seu pacote" : "Da comunidade") : "Oficial"} />
      <PackToolbar pack={pack} mine={mine} spaces={(spaces as Space[]).map((s) => ({ id: s.id, name: s.name }))} />
      <CompendiumView
        title={pack.name}
        container={{ packId: pack.id }}
        entries={(entries.data ?? []) as CompendiumEntry[]}
        canEdit={mine}
        uploadBucket="perfis"
        uploadFolder={`${profile.id}/pacotes`}
      />
    </>
  );
}
