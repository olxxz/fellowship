import { Permission } from "@fellowship/core";
import type { MapDrawing, MapFogOp, MapLight, MapScene, MapToken, MapTokenNotes, MapWall, TokenPreset } from "@fellowship/db";
import type { Metadata } from "next";
import { MesaRoom } from "@/components/campaign/mesa/MesaRoom";
import { DRAWING_COLUMNS, FOG_COLUMNS, LIGHT_COLUMNS, PRESET_COLUMNS, SCENE_COLUMNS, TOKEN_COLUMNS, WALL_COLUMNS } from "@/components/campaign/mesa/map/columns";
import { loadCampaign } from "@/lib/app/campaign-context";
import { getChannelMessages, getChannelPermissions, getReactions, getStickers } from "@/lib/app/queries";

type Params = Promise<{ space: string; campaign: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}`);
  return { title: `Mesa · ${c.campaign.name}` };
}

/** A Mesa: o palco da campanha (voz com os personagens, cena, dados, ficha) com o chat Ingame/Outgame ao lado. */
export default async function MesaPage({ params }: { params: Params }) {
  const { space, campaign } = await params;
  const c = await loadCampaign(space, campaign, `/c/${space}/k/${campaign}`);
  const texts = c.channels.filter((ch) => ch.kind === "texto");
  const voiceChannel = c.channels.find((ch) => ch.kind === "voz") ?? null;
  const chat = async (channel: (typeof texts)[number] | undefined) => {
    if (!channel) return null;
    const [messages, perms] = await Promise.all([getChannelMessages(c.supabase, channel.id), getChannelPermissions(c.supabase, channel.id)]);
    const reactions = await getReactions(c.supabase, "message_reactions", messages.map((m) => m.id));
    return { channel, messages, reactions, canSend: (perms & Permission.SEND_MESSAGES) !== 0, canManage: (perms & Permission.MANAGE_MESSAGES) !== 0 };
  };
  const none = Promise.resolve({ data: [] as never[] });
  const [ingame, outgame, stickers, scenes, tokens, notes, presets, drawings, fog, walls, lights] = await Promise.all([
    chat(texts[0]),
    chat(texts[1]),
    getStickers(c.supabase, space),
    c.supabase.from("map_scenes").select(SCENE_COLUMNS).eq("campaign_id", campaign).order("position"),
    c.supabase.from("map_tokens").select(TOKEN_COLUMNS).eq("campaign_id", campaign),
    c.isMaster ? c.supabase.from("map_token_notes").select("token_id, campaign_id, notes, hp, hp_max").eq("campaign_id", campaign) : none,
    c.isMaster ? c.supabase.from("token_presets").select(PRESET_COLUMNS).eq("campaign_id", campaign).order("label") : none,
    c.supabase.from("map_drawings").select(DRAWING_COLUMNS).eq("campaign_id", campaign).order("created_at").limit(6000),
    c.supabase.from("map_fog").select(FOG_COLUMNS).eq("campaign_id", campaign).order("id").limit(20000),
    // Paredes e luzes: tabela nova; se a migração ainda não chegou, vêm vazias (a Mesa abre do mesmo jeito).
    c.supabase.from("map_walls").select(WALL_COLUMNS).eq("campaign_id", campaign).limit(20000),
    c.supabase.from("map_lights").select(LIGHT_COLUMNS).eq("campaign_id", campaign).limit(5000),
  ]);
  const rollAs = c.characters.filter((ch) => c.isMaster || ch.owner_id === c.profile.id).map((ch) => ({ id: ch.id, name: ch.name }));
  return (
    <MesaRoom
      spaceId={space}
      campaign={c.campaign}
      session={c.session}
      me={c.profile}
      isMaster={c.isMaster}
      canPlay={c.myRole === "mestre" || c.myRole === "jogador"}
      members={c.members}
      profiles={c.profiles}
      characters={c.characters}
      ingame={ingame}
      outgame={outgame}
      voiceChannel={voiceChannel}
      stickers={stickers}
      rollAs={rollAs}
      model={c.model}
      map={{
        activeId: c.campaign.map_scene_id,
        scenes: (scenes.data ?? []) as MapScene[],
        tokens: (tokens.data ?? []) as MapToken[],
        notes: Object.fromEntries(((notes.data ?? []) as MapTokenNotes[]).map((n) => [n.token_id, n])),
        presets: (presets.data ?? []) as TokenPreset[],
        drawings: (drawings.data ?? []) as MapDrawing[],
        fog: (fog.data ?? []) as MapFogOp[],
        walls: (walls.data ?? []) as MapWall[],
        lights: (lights.data ?? []) as MapLight[],
      }}
    />
  );
}
