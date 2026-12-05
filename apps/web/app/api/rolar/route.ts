// Rolagem de dados: o servidor sorteia (crypto) e grava a mensagem de rolagem com a chave de serviço.
// Quem rola precisa poder escrever no canal; rolar "como" um personagem exige ser o dono ou o mestre.
// Oculta: só o autor e o mestre do canal veem (a regra está no banco).
import { DiceError, pickBand, roll, sanitizeBands } from "@fellowship/core";
import type { RollPayload } from "@fellowship/db";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const COLUMNS = "id, author_id, content, created_at, kind, edited_at, reply_to, mentions, attachments";

export async function POST(request: Request) {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
  if (!authEnabled || !url) return Response.json({ error: "Rolagens precisam do app com login." }, { status: 503 });
  if (!service) return Response.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY no servidor para gravar rolagens." }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as {
    channelId?: string;
    formula?: string;
    label?: string;
    characterId?: string | null;
    hidden?: boolean;
    as?: { name?: string; color?: string };
    /** Faixas da ficha (limites já em números): o servidor diz em qual o total caiu. */
    faixas?: unknown;
  };
  if (!body.channelId || !UUID.test(body.channelId) || typeof body.formula !== "string") return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Entre na sua conta." }, { status: 401 });

  const [{ data: channel }, { data: perms }] = await Promise.all([
    supabase.from("channels").select("id, space_id, kind, campaign_id").eq("id", body.channelId).maybeSingle<{ id: string; space_id: string; kind: string; campaign_id: string | null }>(),
    supabase.rpc("channel_permissions", { p_channel: body.channelId }),
  ]);
  if (!channel || !["texto", "anuncios"].includes(channel.kind) || (((perms as number | null) ?? 0) & 2) === 0) {
    return Response.json({ error: "Você não pode rolar neste canal." }, { status: 403 });
  }

  let character: RollPayload["character"];
  if (body.characterId) {
    if (!UUID.test(body.characterId)) return Response.json({ error: "Personagem inválido." }, { status: 400 });
    const { data: c } = await supabase
      .from("characters")
      .select("id, name, color, portrait_url, owner_id, campaign_id")
      .eq("id", body.characterId)
      .maybeSingle<{ id: string; name: string; color: string; portrait_url: string | null; owner_id: string | null; campaign_id: string }>();
    if (!c) return Response.json({ error: "Personagem não encontrado." }, { status: 404 });
    let allowed = c.owner_id === user.id;
    if (!allowed) {
      const { data: role } = await supabase.from("campaign_members").select("role").eq("campaign_id", c.campaign_id).eq("user_id", user.id).maybeSingle<{ role: string }>();
      const { data: space } = await supabase.from("spaces").select("owner_id").eq("id", channel.space_id).maybeSingle<{ owner_id: string }>();
      allowed = role?.role === "mestre" || space?.owner_id === user.id;
    }
    if (!allowed) return Response.json({ error: "Só o dono ou o mestre rola por este personagem." }, { status: 403 });
    character = { id: c.id, name: c.name, color: c.color, portrait_url: c.portrait_url };
  }

  // Mestre rolando por algo sem ficha (o lobo na iniciativa): sai com o nome e a cor do token.
  if (!character && body.as && typeof body.as.name === "string" && body.as.name.trim() && channel.campaign_id) {
    const { data: role } = await supabase.from("campaign_members").select("role").eq("campaign_id", channel.campaign_id).eq("user_id", user.id).maybeSingle<{ role: string }>();
    if (role?.role === "mestre") {
      const color = typeof body.as.color === "string" && /^#[0-9a-f]{6}$/i.test(body.as.color) ? body.as.color : "#9b9ba5";
      character = { id: "", name: body.as.name.trim().slice(0, 40), color, portrait_url: null };
    }
  }

  // Dado principal da campanha (o crítico segue ele); fora de campanha, d20.
  let critSides = 20;
  if (channel.campaign_id) {
    const { data: camp } = await supabase.from("campaigns").select("default_die").eq("id", channel.campaign_id).maybeSingle<{ default_die: number }>();
    critSides = camp?.default_die ?? 20;
  }

  let result;
  try {
    result = roll(body.formula, (sides) => randomInt(1, sides + 1), { critSides });
  } catch (e) {
    return Response.json({ error: e instanceof DiceError ? e.message : "Fórmula inválida." }, { status: 400 });
  }
  const band = pickBand(result.total, sanitizeBands(body.faixas));
  const payload: RollPayload = {
    ...result,
    ...(label ? { label } : {}),
    ...(character ? { character } : {}),
    ...(band ? { faixa: { nome: band.nome, ...(band.cor ? { cor: band.cor } : {}) } } : {}),
  };

  const admin = createServiceClient(url, service, { auth: { persistSession: false } });
  const { data, error } = await admin
    .from("messages")
    .insert({
      space_id: channel.space_id,
      channel_id: channel.id,
      author_id: user.id,
      kind: "rolagem",
      content: JSON.stringify(payload),
      visibility: body.hidden ? "mestre" : "todos",
      // Quem rolou é o personagem (aparece com o nome e o retrato dele no chat da Mesa).
      ...(character?.id ? { character_id: character.id } : {}),
    })
    .select(COLUMNS)
    .single();
  if (error || !data) {
    console.error("Falha ao gravar rolagem", error);
    return Response.json({ error: "Não foi possível gravar a rolagem." }, { status: 500 });
  }
  return Response.json({ message: { ...data, visibility: body.hidden ? "mestre" : "todos" } });
}
