"use server";

import { vitalsColumns } from "@/lib/sheets/ficha/vitals";
import type { CampaignRole, CampaignSystem, CustomSheetTemplate, SheetTemplate } from "@fellowship/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/app/queries";
import { writeTemplate } from "@/lib/app/sheet-templates";
import { campaignAppHref, characterHref, templatesHref } from "@/lib/routes";
import { loadValues } from "@/lib/sheets/ficha/load";
import { changeValue, grantableNodes, rawNumber } from "@/lib/sheets/ficha/values";
import { sheetModel } from "@/lib/sheets/template";

type Result = { error?: string };

function message(error: { code?: string; message: string } | null, fallback: string) {
  if (error && ["22023", "28000", "42501"].includes(error.code ?? "")) return error.message;
  if (error) console.error(fallback, error);
  return fallback;
}

/**
 * Cria a campanha já com a ficha escolhida: um sistema pronto, um modelo seu (`templateId`) ou do zero (`zero`, que
 * abre o editor da ficha em seguida; a campanha começa com a ficha Simples até o primeiro salvar).
 */
export async function createCampaignAction(input: {
  spaceId: string;
  name: string;
  description: string;
  color: string;
  system: CampaignSystem;
  templateId?: string | null;
  zero?: boolean;
}): Promise<Result> {
  const { supabase } = await requireAccount();
  const { data, error } = await supabase.rpc("create_campaign", {
    p_space: input.spaceId,
    p_name: input.name,
    p_description: input.description,
    p_color: input.color,
    p_system: input.templateId || input.zero ? "blocos" : input.system,
  });
  if (error || typeof data !== "string") return { error: message(error, "Não foi possível criar a campanha.") };
  if (input.templateId) {
    const { error: tplError } = await supabase.rpc("set_campaign_template", { p_campaign: data, p_system: "blocos", p_template: input.templateId });
    // A campanha existe; sem o modelo, fica com a ficha Simples e dá para escolher depois nos ajustes.
    if (tplError) console.error("campanha nova: modelo", tplError);
  }
  revalidatePath(`/c/${input.spaceId}`, "layout");
  redirect(input.zero ? `${campaignAppHref(input.spaceId, data, "ajustes")}/ficha?de=zero` : campaignAppHref(input.spaceId, data));
}

export async function updateCampaignAction(
  spaceId: string,
  campaignId: string,
  input: { name: string; description: string; color: string; system: CampaignSystem; open: boolean; bannerUrl: string },
): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("update_campaign", {
    p_campaign: campaignId,
    p_name: input.name,
    p_description: input.description,
    p_color: input.color,
    p_system: input.system,
    p_open: input.open,
    p_banner_url: input.bannerUrl,
  });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível salvar a campanha.") } : {};
}

export async function deleteCampaignAction(spaceId: string, campaignId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("delete_campaign", { p_campaign: campaignId });
  if (error) return { error: message(error, "Não foi possível apagar a campanha.") };
  revalidatePath(`/c/${spaceId}`, "layout");
  redirect(`/c/${spaceId}`);
}

export async function setCampaignMemberAction(spaceId: string, campaignId: string, userId: string, role: CampaignRole | null): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_campaign_member", { p_campaign: campaignId, p_user: userId, p_role: role });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível mudar o papel.") } : {};
}

export async function joinCampaignAction(spaceId: string, campaignId: string, role: "jogador" | "espectador"): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("join_campaign", { p_campaign: campaignId, p_role: role });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível entrar.") } : {};
}

export async function leaveCampaignAction(spaceId: string, campaignId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("leave_campaign", { p_campaign: campaignId });
  if (error) return { error: message(error, "Não foi possível sair.") };
  revalidatePath(`/c/${spaceId}`, "layout");
  redirect(`/c/${spaceId}`);
}

/** Cria personagem (jogador: o próprio; mestre: qualquer, inclusive NPC) e abre a ficha. */
export async function createCharacterAction(
  spaceId: string,
  campaignId: string,
  input: { name: string; template: SheetTemplate; kind: "pc" | "npc"; revealed: boolean; sheet: Record<string, unknown>; token?: boolean; ownerId?: string },
): Promise<Result> {
  const { supabase, user } = await requireAccount();
  const { data, error } = await supabase
    .from("characters")
    .insert({
      campaign_id: campaignId,
      // O mestre pode criar o personagem de um jogador (ownerId); o jogador, só o próprio.
      owner_id: input.kind === "pc" ? (input.ownerId ?? user.id) : null,
      kind: input.kind,
      name: input.name.trim(),
      template: input.template,
      revealed: input.kind === "pc" ? true : input.revealed,
      sheet: input.sheet,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return { error: error?.code === "42501" ? "Você não pode criar personagens nesta campanha." : "Não foi possível criar o personagem." };
  // Mestre: já põe o token na cena mostrada no mapa, perto das outras fichas (só o mestre pode).
  if (input.token) {
    const { data: camp } = await supabase.from("campaigns").select("map_scene_id").eq("id", campaignId).maybeSingle<{ map_scene_id: string | null }>();
    if (camp?.map_scene_id) {
      const { data: near } = await supabase.from("map_tokens").select("x, y").eq("scene_id", camp.map_scene_id).neq("kind", "mapa").limit(20);
      const pts = (near ?? []) as Array<{ x: number; y: number }>;
      const x = pts.length ? Math.round(pts.reduce((n, p) => n + p.x, 0) / pts.length) + 1.5 : 10.5;
      const y = pts.length ? Math.round(pts.reduce((n, p) => n + p.y, 0) / pts.length) + 0.5 : 6.5;
      await supabase.rpc("add_character_token", { p_scene: camp.map_scene_id, p_character: data.id, p_x: x, p_y: y });
    }
  }
  revalidatePath(campaignAppHref(spaceId, campaignId), "layout");
  redirect(characterHref(spaceId, campaignId, data.id));
}

export async function deleteCharacterAction(spaceId: string, campaignId: string, characterId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.from("characters").delete().eq("id", characterId);
  if (error) return { error: "Não foi possível apagar o personagem." };
  revalidatePath(campaignAppHref(spaceId, campaignId), "layout");
  redirect(campaignAppHref(spaceId, campaignId, "personagens"));
}

// ── Mesa: cena e sessões ──
export async function setSceneAction(spaceId: string, campaignId: string, name: string, url: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_campaign_scene", { p_campaign: campaignId, p_name: name, p_url: url });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível mudar a cena.") } : {};
}

export async function startSessionAction(spaceId: string, campaignId: string, title: string, recap = ""): Promise<Result & { number?: number; warning?: string }> {
  const { supabase } = await requireAccount();
  const { data, error } = await supabase.rpc("start_session", { p_campaign: campaignId, p_title: title });
  if (error) return { error: message(error, "Não foi possível abrir a sessão.") };
  // O "Anteriormente em…" vai na sessão que acabou de abrir. Se falhar, a sessão segue aberta (avisa).
  let warning: string | undefined;
  if (recap.trim()) {
    const r = await supabase.rpc("set_session_recap", { p_campaign: campaignId, p_recap: recap });
    if (r.error) warning = `Sessão ${data as number} aberta, mas o "Anteriormente em…" não foi salvo: ${message(r.error, "tente de novo.")}`;
  }
  revalidatePath(`/c/${spaceId}`, "layout");
  return { number: data as number, warning };
}

export async function endSessionAction(spaceId: string, campaignId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("end_session", { p_campaign: campaignId });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível encerrar a sessão.") } : {};
}

export async function reopenSessionAction(spaceId: string, campaignId: string): Promise<Result & { number?: number }> {
  const { supabase } = await requireAccount();
  const { data, error } = await supabase.rpc("reopen_session", { p_campaign: campaignId });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível reabrir a sessão.") } : { number: data as number };
}

export async function callSessionAction(spaceId: string, campaignId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("call_session", { p_campaign: campaignId });
  revalidatePath("/", "layout");
  return error ? { error: message(error, "Não foi possível chamar o grupo.") } : {};
}

export async function cancelCallAction(spaceId: string, campaignId: string): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("cancel_call", { p_campaign: campaignId });
  revalidatePath("/", "layout");
  return error ? { error: message(error, "Não foi possível cancelar a chamada.") } : {};
}

export async function setNextSessionAction(spaceId: string, campaignId: string, at: string | null): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_next_session", { p_campaign: campaignId, p_at: at });
  revalidatePath("/", "layout");
  return error ? { error: message(error, "Não foi possível marcar a sessão.") } : {};
}

export async function setMyCampaignRoleAction(spaceId: string, campaignId: string, role: CampaignRole): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_my_campaign_role", { p_campaign: campaignId, p_role: role });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível mudar o seu papel.") } : {};
}

// ── Ficha da campanha (modelos) ──
export async function setCampaignTemplateAction(spaceId: string, campaignId: string, system: CampaignSystem, templateId: string | null): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_campaign_template", { p_campaign: campaignId, p_system: system, p_template: templateId });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível trocar a ficha.") } : {};
}

/**
 * Salva o modelo do editor da campanha (novo na primeira vez; o mesmo depois, se for seu) e já o põe na campanha.
 */
export async function saveTemplateAction(spaceId: string, campaignId: string, input: { id: string | null; name: string; config: unknown }): Promise<Result & { id?: string }> {
  const { supabase, profile } = await requireAccount();
  const w = await writeTemplate(supabase, profile.id, input);
  if (!w.id) return { error: w.error };
  const { error } = await supabase.rpc("set_campaign_template", { p_campaign: campaignId, p_system: "blocos", p_template: w.id });
  revalidatePath(`/c/${spaceId}`, "layout");
  revalidatePath(templatesHref, "layout");
  return error ? { error: message(error, "O modelo foi salvo, mas não entrou na campanha.") } : { id: w.id };
}

/**
 * Leva uma aventura para uma campanha nova: cria a campanha no Cenário, importa personagens, itens e lugares para
 * o compêndio (com ou sem a arte em ASCII) e abre o roteiro do mestre.
 */
export async function mestrarAventuraAction(input: { adventureId: string; spaceId: string; name: string; arte: boolean }): Promise<Result> {
  const { adventureById } = await import("@/lib/adventures");
  const { adventureEntries } = await import("@/lib/adventures/campaign");
  const a = adventureById(input.adventureId);
  if (!a) return { error: "Aventura não encontrada." };
  const { supabase } = await requireAccount();
  const { data, error } = await supabase.rpc("create_campaign", {
    p_space: input.spaceId,
    p_name: input.name.trim() || a.titulo,
    p_description: a.resumo,
    p_color: a.cor.toLowerCase(),
    p_system: "homebrew",
  });
  if (error || typeof data !== "string") return { error: message(error, "Não foi possível criar a campanha.") };
  const imported = await supabase.rpc("import_adventure", { p_campaign: data, p_adventure: a.id, p_entries: adventureEntries(a, { arte: input.arte }) });
  if (imported.error) return { error: message(imported.error, "A campanha foi criada, mas não deu para importar a aventura.") };
  await insertAdventureNpcs(supabase, data, a.id);
  revalidatePath(`/c/${input.spaceId}`, "layout");
  redirect(campaignAppHref(input.spaceId, data, "roteiro"));
}

type Supa = Awaited<ReturnType<typeof requireAccount>>["supabase"];

/** Fichas de NPC (escondidas) para os personagens da aventura que a campanha ainda não tem (pelo nome). */
async function insertAdventureNpcs(supabase: Supa, campaignId: string, adventureId: string) {
  const { adventureById } = await import("@/lib/adventures");
  const { emptyHomebrew } = await import("@/lib/sheets/homebrew");
  const a = adventureById(adventureId);
  if (!a?.personagens) return 0;
  const { data: existing } = await supabase.from("characters").select("name").eq("campaign_id", campaignId).eq("kind", "npc");
  const have = new Set((existing ?? []).map((c: { name: string }) => c.name.toLowerCase()));
  const rows = Object.values(a.personagens)
    .filter((n) => !have.has(n.nome.toLowerCase()))
    .map((n) => ({
      campaign_id: campaignId,
      owner_id: null,
      kind: "npc",
      name: n.nome.slice(0, 80),
      color: a.cor.toLowerCase(),
      portrait_url: null,
      template: "homebrew",
      revealed: false,
      sheet: { ...emptyHomebrew(), notas: n.descricao },
    }));
  if (!rows.length) return 0;
  const { error } = await supabase.from("characters").insert(rows);
  if (error) console.error("fichas de NPC da aventura", error);
  return error ? 0 : rows.length;
}

/** Cria as fichas de NPC da aventura numa campanha que já veio dela (para quem importou antes desse recurso). */
export async function createAdventureNpcsAction(spaceId: string, campaignId: string): Promise<Result & { count?: number }> {
  const { supabase } = await requireAccount();
  const { data } = await supabase.from("campaigns").select("adventure_id").eq("id", campaignId).maybeSingle<{ adventure_id: string | null }>();
  if (!data?.adventure_id) return { error: "Esta campanha não veio de uma aventura." };
  const count = await insertAdventureNpcs(supabase, campaignId, data.adventure_id);
  revalidatePath(`/c/${spaceId}/k/${campaignId}`, "layout");
  return { count };
}

/** Importa de novo os assets da aventura (traz os novos e liga os da saga; não repete os que já estão lá). */
export async function reimportAdventureAction(spaceId: string, campaignId: string): Promise<Result & { count?: number }> {
  const { adventureById } = await import("@/lib/adventures");
  const { adventureEntries } = await import("@/lib/adventures/campaign");
  const { supabase } = await requireAccount();
  const { data } = await supabase.from("campaigns").select("adventure_id").eq("id", campaignId).maybeSingle<{ adventure_id: string | null }>();
  const a = data?.adventure_id ? adventureById(data.adventure_id) : undefined;
  if (!a) return { error: "Esta campanha não veio de uma aventura." };
  const r = await supabase.rpc("import_adventure", { p_campaign: campaignId, p_adventure: a.id, p_entries: adventureEntries(a, { arte: true }) });
  if (r.error) return { error: message(r.error, "Não deu para atualizar os assets.") };
  revalidatePath(`/c/${spaceId}/k/${campaignId}`, "layout");
  return { count: r.data as number };
}

/** Dado principal da campanha (crítico, rolagem rápida, iniciativa). */
export async function setCampaignDieAction(spaceId: string, campaignId: string, die: number): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_campaign_die", { p_campaign: campaignId, p_die: die });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível mudar o dado.") } : {};
}

/** Automação da ficha na campanha: automática (fórmulas, bônus, dano) ou anotação livre. */
export async function setCampaignAutomationAction(spaceId: string, campaignId: string, on: boolean): Promise<Result> {
  const { supabase } = await requireAccount();
  const { error } = await supabase.rpc("set_campaign_automation", { p_campaign: campaignId, p_on: on });
  revalidatePath(`/c/${spaceId}`, "layout");
  return error ? { error: message(error, "Não foi possível mudar a automação.") } : {};
}

// ── Mestre dá valores (XP, pontos, dinheiro escrito como número) ──

export interface GrantChange {
  id: string;
  name: string;
  /** O valor mudado, antes e depois (já nos limites e com as regras). */
  antes: number;
  depois: number;
  /** O que mudou por causa das regras (o nível que subiu…), fora o valor dado. */
  efeitos: Array<{ label: string; antes: number; depois: number }>;
}

/**
 * Soma `delta` (ou troca pelo valor, com `mode: "set"`) na variável `key` de cada personagem escolhido, com as regras
 * do modelo (XP no máximo sobe o nível e guarda a sobra; curar não passa da vida máxima). O mestre muda qualquer
 * ficha; o jogador, só as dele. Fichas sem a variável (ou de outra pessoa) ficam como estão e contam em `skipped`.
 */
export async function grantAction(
  spaceId: string,
  campaignId: string,
  input: { characterIds: string[]; key: string; delta: number; mode?: "add" | "set" },
): Promise<Result & { changed?: GrantChange[]; skipped?: number }> {
  const { supabase, profile } = await requireAccount();
  const mode = input.mode === "set" ? "set" : "add";
  const ids = [...new Set(input.characterIds)].slice(0, 100);
  if (!ids.length) return { error: "Escolha ao menos um personagem." };
  if (!Number.isFinite(input.delta) || (mode === "add" && input.delta === 0) || Math.abs(input.delta) > 1e9) return { error: "Escreva um valor diferente de zero." };
  const [{ data: role }, { data: camp }] = await Promise.all([
    supabase.from("campaign_members").select("role").eq("campaign_id", campaignId).eq("user_id", profile.id).maybeSingle<{ role: string }>(),
    supabase.from("campaigns").select("system, template_id, sheet_automation").eq("id", campaignId).maybeSingle<{ system: CampaignSystem; template_id: string | null; sheet_automation: boolean | null }>(),
  ]);
  if (!camp || !role || role.role === "espectador") return { error: "Só quem joga muda as fichas." };
  const isMaster = role.role === "mestre";
  const { data: tpl } = camp.template_id
    ? await supabase.from("sheet_templates").select("id, owner_id, name, base, config, updated_at").eq("id", camp.template_id).maybeSingle<CustomSheetTemplate>()
    : { data: null };
  const config = sheetModel(camp.system, tpl).config;
  const automation = camp.sheet_automation ?? true;
  const countables = grantableNodes(config);
  const target = countables.find((n) => n.key === input.key);
  if (!target) return { error: "Esta ficha não tem essa variável." };

  // Lê a ficha agora (não a que a tela tinha): quem mexeu antes não perde a mudança.
  const { data: chars } = await supabase.from("characters").select("id, name, owner_id, template, sheet").eq("campaign_id", campaignId).in("id", ids);
  const changed: GrantChange[] = [];
  let skipped = 0;
  for (const c of (chars ?? []) as Array<{ id: string; name: string; owner_id: string | null; template: CampaignSystem; sheet: unknown }>) {
    if (!isMaster && c.owner_id !== profile.id) {
      skipped++;
      continue;
    }
    const before = loadValues(config, c.sheet, c.template);
    const after = changeValue(config, before, input.key, { mode, amount: input.delta }, automation);
    if (!after) {
      skipped++;
      continue;
    }
    // A vida vai junto (o token no mapa mostra a partir dela).
    const { error } = await supabase.from("characters").update({ template: "blocos", sheet: after, ...vitalsColumns(config, after, automation) }).eq("id", c.id);
    if (error) {
      console.error("dar valores", error);
      skipped++;
      continue;
    }
    const efeitos = countables
      .filter((n) => n.key !== input.key)
      .map((n) => ({ label: n.label, antes: rawNumber(n, before.valores[n.id]), depois: rawNumber(n, after.valores[n.id]) }))
      .filter((e) => e.antes !== e.depois);
    changed.push({ id: c.id, name: c.name, antes: rawNumber(target, before.valores[target.id]), depois: rawNumber(target, after.valores[target.id]), efeitos });
  }
  revalidatePath(campaignAppHref(spaceId, campaignId, "personagens"));
  return { changed, skipped: skipped + (ids.length - (chars?.length ?? 0)) };
}
