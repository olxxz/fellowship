import "server-only";
import { Permission } from "@fellowship/core";
import type { Channel, MapDrawing, MapFogOp, MapLight, MapScene, MapToken, MapTokenNotes, MapWall, Reaction, TokenPreset } from "@fellowship/db";
import { DRAWING_COLUMNS, FOG_COLUMNS, LIGHT_COLUMNS, PRESET_COLUMNS, SCENE_COLUMNS, TOKEN_COLUMNS, WALL_COLUMNS } from "@/components/campaign/mesa/map/columns";
import type { MapData } from "@/components/campaign/mesa/map/useMapData";
import { loadCampaign } from "@/lib/app/campaign-context";
import { getChannelMessages, getChannelPermissions, getReactions, getStickers } from "@/lib/app/queries";
import type { ChatMsg } from "@/lib/chat/source";

/** Um chat da Mesa (Ingame ou Outgame): o canal, as últimas mensagens e o que quem está vendo pode fazer nele. */
export interface MesaChat {
  channel: Channel;
  messages: ChatMsg[];
  reactions: Reaction[];
  canSend: boolean;
  canManage: boolean;
}

/**
 * Tudo o que a Mesa precisa ao abrir, lido no servidor de uma vez: a campanha (com membros, fichas e o modelo de
 * ficha), os dois chats (o 1º canal de texto é o Ingame; o 2º, o Outgame), as figurinhas e o mapa inteiro.
 * Usado pela Mesa beta (/k/[campanha]) e pelo Palco, a Mesa 1.0 (/k/[campanha]/palco): as duas leem o mesmo.
 */
export async function loadMesa(space: string, campaign: string, path: string) {
  const c = await loadCampaign(space, campaign, path);
  const texts = c.channels.filter((ch) => ch.kind === "texto");
  const voiceChannel = c.channels.find((ch) => ch.kind === "voz") ?? null;
  const chat = async (channel: (typeof texts)[number] | undefined): Promise<MesaChat | null> => {
    if (!channel) return null;
    const [messages, perms] = await Promise.all([getChannelMessages(c.supabase, channel.id), getChannelPermissions(c.supabase, channel.id)]);
    const reactions = await getReactions(c.supabase, "message_reactions", messages.map((m) => m.id));
    return { channel, messages, reactions, canSend: (perms & Permission.SEND_MESSAGES) !== 0, canManage: (perms & Permission.MANAGE_MESSAGES) !== 0 };
  };
  const none = Promise.resolve({ data: [] as never[] });
  const [ingame, outgame, stickers, scenes, tokens, notes, presets, drawings, fog, walls, lights, weather] = await Promise.all([
    chat(texts[0]),
    chat(texts[1]),
    getStickers(c.supabase, space),
    c.supabase.from("map_scenes").select(SCENE_COLUMNS).eq("campaign_id", campaign).order("position"),
    c.supabase.from("map_tokens").select(TOKEN_COLUMNS).eq("campaign_id", campaign),
    c.isMaster ? c.supabase.from("map_token_notes").select("token_id, campaign_id, notes, hp, hp_max").eq("campaign_id", campaign) : none,
    c.isMaster ? c.supabase.from("token_presets").select(PRESET_COLUMNS).eq("campaign_id", campaign).order("label") : none,
    c.supabase.from("map_drawings").select(DRAWING_COLUMNS).eq("campaign_id", campaign).order("created_at").limit(6000),
    c.supabase.from("map_fog").select(FOG_COLUMNS).eq("campaign_id", campaign).order("id").limit(20000),
    // Paredes, luzes e clima: colunas e tabelas novas. Se a migração ainda não chegou, vêm vazias e a Mesa abre igual.
    c.supabase.from("map_walls").select(WALL_COLUMNS).eq("campaign_id", campaign).limit(20000),
    c.supabase.from("map_lights").select(LIGHT_COLUMNS).eq("campaign_id", campaign).limit(5000),
    c.supabase.from("campaigns").select("scene_weather").eq("id", campaign).maybeSingle(),
  ]);
  const map: MapData = {
    activeId: c.campaign.map_scene_id,
    scenes: (scenes.data ?? []) as MapScene[],
    tokens: (tokens.data ?? []) as MapToken[],
    notes: Object.fromEntries(((notes.data ?? []) as MapTokenNotes[]).map((n) => [n.token_id, n])),
    presets: (presets.data ?? []) as TokenPreset[],
    drawings: (drawings.data ?? []) as MapDrawing[],
    fog: (fog.data ?? []) as MapFogOp[],
    walls: (walls.data ?? []) as MapWall[],
    lights: (lights.data ?? []) as MapLight[],
  };
  // Com quem cada um pode rolar no chat: o mestre, com qualquer ficha; o jogador, com as dele.
  const rollAs = c.characters.filter((ch) => c.isMaster || ch.owner_id === c.profile.id).map((ch) => ({ id: ch.id, name: ch.name }));
  const sceneWeather = (weather.data as { scene_weather?: string } | null)?.scene_weather;
  return {
    c,
    props: {
      spaceId: space,
      campaign: sceneWeather ? { ...c.campaign, scene_weather: sceneWeather as NonNullable<typeof c.campaign.scene_weather> } : c.campaign,
      session: c.session,
      me: c.profile,
      isMaster: c.isMaster,
      canPlay: c.myRole === "mestre" || c.myRole === "jogador",
      members: c.members,
      profiles: c.profiles,
      characters: c.characters,
      ingame,
      outgame,
      voiceChannel,
      stickers,
      rollAs,
      model: c.model,
      map,
    },
  };
}

/** As props da Mesa, como saem de loadMesa (a Mesa beta e o Palco recebem as mesmas). */
export type MesaProps = Awaited<ReturnType<typeof loadMesa>>["props"];
