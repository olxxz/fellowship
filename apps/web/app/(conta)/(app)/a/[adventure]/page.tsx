import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdventurePlayer } from "@/components/adventure/AdventurePlayer";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { Permission } from "@fellowship/core";
import { MestrarButton } from "@/components/adventure/MestrarButton";
import { adventureById } from "@/lib/adventures";
import { getMySpaces } from "@/lib/app/queries";
import { authEnabled } from "@/lib/supabase/config";
import { getUser } from "@/lib/supabase/server";

/** Cenários onde a conta pode criar campanha (para "Mestrar com o grupo"). Sem login: nenhum (o botão some). */
async function spacesForCampaign() {
  if (!authEnabled) return null;
  const { supabase, user } = await getUser();
  if (!user) return null;
  const spaces = await getMySpaces(supabase);
  const perms = await Promise.all(spaces.map((s) => supabase.rpc("space_permissions", { p_space: s.id })));
  return spaces.filter((s, i) => ((perms[i]!.data as number | null) ?? 0) & Permission.CREATE_CAMPAIGNS).map((s) => ({ id: s.id, name: s.name }));
}

type Params = Promise<{ adventure: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const a = adventureById((await params).adventure);
  return a ? { title: a.titulo } : {};
}

/** A história, dentro da casca do app (a aventura aparece na barra de Cenários). */
export default async function AppAdventurePage({ params }: { params: Params }) {
  const a = adventureById((await params).adventure);
  if (!a) notFound();
  const spaces = await spacesForCampaign();
  return (
    <>
      <ContentHeader icon="book" title="História" topic={a.titulo} actions={spaces && <MestrarButton adventureId={a.id} title={a.titulo} spaces={spaces} />} />
      <AdventurePlayer adventure={a} embedded treeHref={`/a/${a.id}/arvore`} />
    </>
  );
}
