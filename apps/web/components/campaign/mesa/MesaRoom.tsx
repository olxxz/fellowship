"use client";

import { Button, Icon, IconButton, Menu, Modal, Popover, Sheet, Tabs, cx, playerColorStyle, toast } from "@fellowship/ui";
import { hideSpoilers, roll as parseRoll } from "@fellowship/core";
import type { Campaign, CampaignMember, CampaignSession, Channel, Character, MapToken, Profile, Reaction, RollPayload, Sticker } from "@fellowship/db";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { ChatRoom } from "@/components/chat/room/ChatRoom";
import { DiceTray } from "@/components/mesa/DiceTray";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { SheetTabs } from "@/components/sheet/SheetTabs";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import type { SheetModel } from "@/lib/sheets/template";
import { loadValues } from "@/lib/sheets/ficha/load";
import { hpNode, vitalsColumns } from "@/lib/sheets/ficha/vitals";
import { callSessionAction, cancelCallAction, endSessionAction, reopenSessionAction, setNextSessionAction, setSceneAction, startSessionAction } from "@/lib/app/campaign-actions";
import type { ChatAuthor, ChatMsg } from "@/lib/chat/source";
import { useVoice } from "@/lib/livekit/VoiceProvider";
import { useFlag, usePref } from "@/lib/prefs";
import { MOBILE_QUERY } from "@/lib/useIsMobile";
import { getBrowserClient } from "@/lib/supabase/client";
import { appSpaceHref } from "@/lib/routes";
import { useSpaceVoicePresence } from "@/components/account/VoicePeople";
import { DiceStage, type DiceStageHandle } from "./DiceStage";
import { MesaCards, type MesaSeat, type SeatPresence } from "./MesaCards";
import { parseDiceView, VIEW_KEY } from "@/lib/dice3d";
import styles from "./Mesa.module.sass";
import { useMesaFeed } from "./useMesaFeed";
import { MapBoard, type GridSpec } from "./map/MapBoard";
import { MesaFeed, type FeedMsg } from "./MesaFeed";
import { InitiativeBar, ordered, useCombats } from "./Initiative";
import { HandoutComposer, HandoutView, useHandoutPopup } from "@/components/campaign/Handouts";
import { NotesModal, SceneSettingsPanel, ScenesPanel, TokenModal, TokensPanel } from "./map/MapPanels";
import { useMapData, type MapApi, type MapData } from "./map/useMapData";
import { useShell } from "@/components/shell/ShellContext";
import { useMesaPresence } from "@/lib/useMesaPresence";
import { setCurrentMesa } from "@/lib/currentMesa";
import { createNpc } from "@/lib/npc";
import { useTranscriber } from "@/lib/useTranscriber";
import { useHotkey } from "@/lib/hotkeys";
import { PauseBanner, PauseButton } from "./Pause";
import { SafetyButton, useXCard, XCardNotice } from "./Safety";
import { RecapCard, RecapField, useSessionRecap } from "./Recap";
import { ActorCard, type MesaActor } from "./ActorCard";
import { freeLayoutCss, LayoutButton, layoutAttrs, LayoutEditor, useMesaLayout } from "./Layout";
import { EmojiText } from "@/components/chat/room/EmojiGlyph";
import { COMMAND_HELP, parseCommand, resolveTargets, type MesaCommand } from "@/lib/mesa/commands";
import { useSpaceGroups } from "@/lib/mesa/groups";
import type { CardRoll } from "@/lib/mesa/actor";
import { findCountable, grantableNodes } from "@/lib/sheets/ficha/values";
import { grantAction } from "@/lib/app/campaign-actions";
import { useCampaignLive, type MesaPause } from "./useCampaignLive";

const MesaLiveCards = dynamic(() => import("./MesaLiveCards"), { ssr: false });

type P = Pick<Profile, "id" | "display_name" | "username" | "avatar_url" | "color" | "bio"> & { banner_url?: string | null };
type MobileTab = "mesa" | "chat" | "ficha";
type ChatData = {
  channel: Channel;
  messages: ChatMsg[];
  reactions: Reaction[];
  canSend: boolean;
  canManage: boolean;
};

interface Bubble {
  id: string;
  name: string;
  color: string;
  text: string;
  leaving?: boolean;
}

/**
 * A Mesa, como no protótipo: palco com os cards dos personagens (e a cena ao fundo), chat Ingame/Outgame
 * ao lado, bandeja de dados, ficha em gaveta e, para o mestre, sessão e cena. Com o chat fechado, as
 * falas do ingame aparecem em bolhas no palco e somem; as rolagens caem como dados 3D para todo mundo.
 */
export function MesaRoom(props: {
  spaceId: string;
  campaign: Campaign;
  session: CampaignSession | null;
  me: P;
  isMaster: boolean;
  canPlay: boolean;
  members: CampaignMember[];
  profiles: Record<string, P>;
  characters: Character[];
  ingame: ChatData | null;
  outgame: ChatData | null;
  voiceChannel: Channel | null;
  stickers: Sticker[];
  rollAs: Array<{ id: string; name: string }>;
  model: SheetModel;
  map: MapData;
}) {
  const { spaceId, campaign, session, me, isMaster, members, profiles, characters, ingame, outgame, voiceChannel, model } = props;
  const voice = useVoice();
  const router = useRouter();
  const [chatOpen, setChatOpen] = useFlag("mesa:chat", true);
  const [portraits, setPortraits] = useFlag("mesa:retratos", false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("mesa");
  // Celular em pé ou deitado com pouca altura: o chat sobre o mapa fica compacto (o histórico está na aba Chat).
  const compact = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(MOBILE_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
  const [chatTab, setChatTab] = useState<string>("ingame");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [diceOpen, setDiceOpen] = useState(false);
  const mesaRef = useRef<HTMLDivElement>(null);
  const dice = useRef<DiceStageHandle>(null);
  const [leaving, startLeaving] = useTransition();

  // Mapa: o mestre vê a cena que está preparando (viewId); os jogadores, a mostrada.
  const map = useMapData(campaign.id, props.map, isMaster);
  const [viewId, setViewId] = useState<string | null>(campaign.map_scene_id);
  const [lastActive, setLastActive] = useState(map.data.activeId);
  if (lastActive !== map.data.activeId) {
    setLastActive(map.data.activeId);
    // Se o mestre estava vendo a cena mostrada, acompanha a troca.
    if (viewId === lastActive) setViewId(map.data.activeId);
  }
  const shownId = isMaster ? viewId : map.data.activeId;
  const scene = map.data.scenes.find((s) => s.id === shownId) ?? null;
  const mapMode = !!scene;
  const [gridPreview, setGridPreview] = useState<GridSpec | null>(null);
  const [zoomHost, setZoomHost] = useState<HTMLElement | null>(null);
  // Combate: o da cena aberta (ou o conjunto, de várias cenas).
  const combat = useCombats(campaign.id);
  const { pause, setPause, sessionsVersion } = useCampaignLive(campaign);
  const recap = useSessionRecap(session?.id ?? null, sessionsVersion);
  const xCard = useXCard(campaign.id);
  const [layout, setLayout] = useMesaLayout();
  const groups = useSpaceGroups(spaceId);
  const [arranging, setArranging] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const activeCombat = combat.combats.find((c) => c.scene_id === (scene?.id ?? null)) ?? combat.combats.find((c) => c.scene_id === null) ?? null;
  const currentCombatant = activeCombat ? (ordered(combat.combatants.filter((c) => c.combat_id === activeCombat.id))[activeCombat.turn] ?? null) : null;
  const grid: GridSpec = gridPreview ?? { cell: scene?.grid_cell ?? null, x: 0, y: 0, show: scene?.grid_show ?? true };
  // Mestre com o painel "Ajustar cena" aberto: as imagens do mapa podem ser arrastadas.
  const [editTiles, setEditTiles] = useState(false);
  const [tokenModal, setTokenModal] = useState<{
    token: MapToken | null;
    at: { x: number; y: number } | null;
  } | null>(null);
  const [notesFor, setNotesFor] = useState<MapToken | null>(null);
  // Fichas fixadas na mesa (janelas que ficam abertas por cima do mapa), lembradas por campanha neste aparelho.
  const pinKey = `mesa:fixadas:${campaign.id}`;
  const [pinned, setPinnedState] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(pinKey) ?? "[]") as string[];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lido depois de montar: o servidor não conhece o localStorage
      if (Array.isArray(saved) && saved.length) setPinnedState(saved);
    } catch {
      // sem armazenamento: nada fixado
    }
  }, [pinKey]);
  function setPinned(ids: string[]) {
    setPinnedState(ids);
    try {
      localStorage.setItem(pinKey, JSON.stringify(ids));
    } catch {
      // sem armazenamento: vale só agora
    }
  }
  const uploadFolder = `${spaceId}/personagens/${me.id}`;

  // Mesa atual no painel da conta (acima do perfil), enquanto a sessão está aberta.
  useEffect(() => {
    if (session) {
      setCurrentMesa({ spaceId, campaignId: campaign.id, name: campaign.name, session: session.number, color: campaign.color, voiceChannelId: voiceChannel?.id ?? null });
    } else {
      // Sessão encerrada: tira do painel se era esta.
      try {
        const cur = JSON.parse(sessionStorage.getItem("fellowship:mesa-atual") ?? "null") as { campaignId?: string } | null;
        if (cur?.campaignId === campaign.id) setCurrentMesa(null);
      } catch {
        // sem armazenamento
      }
    }
  }, [session, spaceId, campaign.id, campaign.name, campaign.color, voiceChannel?.id]);

  // Modo imersivo: esconde as barras do app (encostar no topo mostra a barra para sair).
  const shell = useShell();
  const search = useSearchParams();
  const [immersive, setImmersive] = useState(() => search.has("imersivo"));
  useEffect(() => {
    shell.setImmersive(immersive);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [immersive]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => shell.setImmersive(false), []);
  // Tela cheia só onde o navegador deixa (no iPhone não existe para páginas: lá o modo imersivo faz esse papel).
  const canFullscreen = useSyncExternalStore(
    () => () => {},
    () => !!document.fullscreenEnabled,
    () => false,
  );

  // Fichas salvas antes de a vida ir para o banco (sem vida_max): quem pode editar (mestre ou dono) calcula pelo modelo
  // e grava uma vez, para o token já mostrar a vida. Ficha sem vida no modelo fica como está.
  const vitalsDone = useRef(false);
  useEffect(() => {
    if (vitalsDone.current) return;
    vitalsDone.current = true;
    if (!hpNode(model.config)) return;
    const automation = campaign.sheet_automation ?? true;
    const todo = characters.filter((c) => c.vida_max === null && (isMaster || c.owner_id === me.id)).slice(0, 50);
    if (!todo.length) return;
    const client = getBrowserClient();
    void (async () => {
      for (const c of todo) {
        const v = vitalsColumns(model.config, loadValues(model.config, c.sheet, c.template), automation);
        if (v.vida_max !== null) await client.from("characters").update(v).eq("id", c.id);
      }
    })();
  }, [characters, model, campaign.sheet_automation, isMaster, me.id]);

  const authors = useMemo(() => profiles as Record<string, ChatAuthor>, [profiles]);
  const myCharacters = characters.filter((c) => c.kind === "pc" && c.owner_id === me.id);
  const [sheetId, setSheetId] = useState<string | null>(() => (isMaster ? (characters[0]?.id ?? null) : (myCharacters[0]?.id ?? null)));
  const sheetCharacter = characters.find((c) => c.id === sheetId) ?? null;
  // Fichas abertas em abas (como num navegador): abrir uma ficha põe a aba; o × tira.
  const [sheetTabs, setSheetTabs] = useState<string[]>(() => (sheetId ? [sheetId] : []));
  const showSheet = (id: string) => {
    setSheetId(id);
    setSheetTabs((t) => (t.includes(id) ? t : [...t, id]));
  };
  const myCharacter = myCharacters[0] ?? null;

  // Quem age na Mesa (o cartão do HUD, as rolagens rápidas, a bandeja de dados, /r e /add sem alvo). O jogador age
  // como o personagem dele; o mestre, como a ficha que selecionou no mapa, até selecionar outra (ou voltar a narrar).
  const [actor, setActor] = useState<MesaActor>(() => (!isMaster && myCharacter ? { type: "character", id: myCharacter.id } : null));
  const actorCharacter = actor?.type === "character" ? (characters.find((c) => c.id === actor.id) ?? null) : null;
  const actorToken = actor?.type === "token" ? (map.data.tokens.find((t) => t.id === actor.id) ?? null) : null;
  const onSelectToken = useCallback(
    (t: MapToken | null) => {
      // Desmarcar não troca quem age: o mestre segue com a última ficha até escolher outra.
      if (!t || t.kind !== "ficha") return;
      if (t.character_id) {
        const c = characters.find((x) => x.id === t.character_id);
        if (c && (isMaster || c.owner_id === me.id)) setActor({ type: "character", id: c.id });
      } else if (isMaster) setActor({ type: "token", id: t.id });
    },
    [characters, isMaster, me.id],
  );

  // Lugares na Mesa: o Narrador (mestre) e cada jogador com o primeiro personagem dele.
  const seats = useMemo<MesaSeat[]>(() => {
    const list: MesaSeat[] = [];
    const sorted = [...members].filter((m) => m.role !== "espectador").sort((a, b) => (a.role === "mestre" ? -1 : b.role === "mestre" ? 1 : 0));
    for (const m of sorted) {
      const p = profiles[m.user_id];
      const pc = characters.find((c) => c.kind === "pc" && c.owner_id === m.user_id);
      list.push({
        userId: m.user_id,
        characterName: m.role === "mestre" ? "Narrador" : (pc?.name ?? p?.display_name ?? "Jogador"),
        playerName: p?.display_name ?? "Alguém",
        color: m.role === "mestre" ? campaign.color : (pc?.color ?? p?.color ?? "#9b9ba5"),
        portraitUrl: m.role === "mestre" ? undefined : (pc?.portrait_url ?? undefined),
        playerAvatarUrl: p?.avatar_url ?? undefined,
      });
    }
    return list;
  }, [members, profiles, characters, campaign.color]);

  const inThisVoice = !!voiceChannel && voice.current?.id === voiceChannel.id;
  const live = inThisVoice && voice.status === "on" && voice.room;
  const roomPresence = useSpaceVoicePresence(spaceId, voice.enabled && !live);
  // Quem está com a Mesa aberta (mesmo fora da voz): aparece nos cards; entrar na voz não muda nada.
  const mesaPeople = useMesaPresence(campaign.id, { userId: me.id, name: me.display_name, avatarUrl: me.avatar_url ?? null, color: me.color });
  const inMesa = useMemo(() => new Set(mesaPeople.map((p) => p.userId)), [mesaPeople]);
  const presence = useMemo(() => {
    const map: Record<string, SeatPresence> = {};
    const people = voiceChannel ? (roomPresence[voiceChannel.id] ?? []) : [];
    for (const s of seats) {
      const p = people.find((x) => x.userId === s.userId);
      map[s.userId] = p ? { muted: p.muted, speaking: p.speaking } : inMesa.has(s.userId) ? {} : { offline: true };
    }
    return map;
  }, [seats, roomPresence, voiceChannel, inMesa]);

  function bubble(b: Bubble) {
    setBubbles((all) => [...all.filter((x) => x.id !== b.id), b].slice(-4));
    setTimeout(() => setBubbles((all) => all.map((x) => (x.id === b.id ? { ...x, leaving: true } : x))), 6000);
    setTimeout(() => setBubbles((all) => all.filter((x) => x.id !== b.id)), 6400);
  }

  // Chat sobre o mapa: ingame e outgame juntos (só as mensagens). Começa com o que já veio do servidor.
  const [feed, setFeed] = useState<FeedMsg[]>(() =>
    [...(ingame?.messages ?? []).map((m) => ({ ...m, scope: "ingame" as const, arrived: 0 })), ...(outgame?.messages ?? []).map((m) => ({ ...m, scope: "outgame" as const, arrived: 0 }))].sort(
      (a, b) => a.created_at.localeCompare(b.created_at),
    ),
  );
  const pushFeed = (m: ChatMsg, scope: "ingame" | "outgame") =>
    setFeed((all) => (all.some((x) => x.id === m.id) ? all : [...all, { ...m, scope, character_id: m.character_id ?? null, arrived: Date.now() }].slice(-200)));
  useMesaFeed(outgame?.channel.id, (m) => pushFeed(m, "outgame"));
  const [speakAs, setSpeakAs] = useState<{ id: string; name: string } | null>(null);
  const masterIds = useMemo(() => new Set(members.filter((m) => m.role === "mestre").map((m) => m.user_id)), [members]);

  // Falas e rolagens novas do ingame: dados 3D para todos; bolhas quando o chat não está à vista.
  const chatVisible = useRef(false);
  useEffect(() => {
    // No mapa as falas aparecem no chat flutuante (MesaFeed), não em bolhas.
    chatVisible.current = (chatOpen && chatTab === "ingame") || mobileTab === "chat" || mapMode;
  }, [chatOpen, chatTab, mobileTab, mapMode]);
  useMesaFeed(ingame?.channel.id, (m) => {
    const author = profiles[m.author_id];
    if (m.kind !== "rolagem") pushFeed(m, "ingame");
    if (m.kind === "rolagem") {
      try {
        const roll = JSON.parse(m.content) as RollPayload;
        // O valor só aparece no chat quando os dados param (antes ele estragava a surpresa).
        const landed = dice.current?.show(roll, roll.character?.color ?? author?.color, roll.character?.name ?? author?.display_name, m.author_id);
        const reveal = () => {
          pushFeed(m, "ingame");
          if (chatVisible.current) return;
          bubble({
            id: m.id,
            name: roll.character?.name ?? author?.display_name ?? "Alguém",
            color: roll.character?.color ?? author?.color ?? campaign.color,
            text: `${roll.label ?? roll.formula}: ${roll.total}`,
          });
        };
        if (landed) void landed.then(reveal);
        else reveal();
      } catch {
        // rolagem oculta para quem não pode ver: o servidor nem manda o conteúdo
        pushFeed(m, "ingame");
      }
      return;
    }
    if (chatVisible.current || m.kind !== "texto" || !m.content) return;
    const text = hideSpoilers(m.content);
    bubble({
      id: m.id,
      name: author?.display_name ?? "Alguém",
      color: author?.color ?? campaign.color,
      text: text.length > 180 ? `${text.slice(0, 180)}…` : text,
    });
  });

  /** Rola na mesa e devolve o total (para iniciativa). */
  async function rollTotal(formula: string, label: string, characterId: string | null, hidden: boolean, as?: { name: string; color: string }): Promise<number | null> {
    if (!ingame) return null;
    const res = await fetch("/api/rolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: ingame.channel.id, formula, label, hidden, characterId, ...(as && !characterId ? { as } : {}) }),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: { content: string }; error?: string };
    if (!res.ok || !data.message) {
      toast.error(data.error ?? "Não foi possível rolar.");
      return null;
    }
    return (JSON.parse(data.message.content) as { total: number }).total;
  }

  /** Rola na mesa. Sem `characterId`, como quem age (o personagem do cartão, ou o token avulso do mestre). */
  async function postRoll(formula: string, hidden: boolean, label?: string, characterId?: string | null, faixas?: CardRoll["faixas"]) {
    if (!ingame) return;
    const who =
      characterId !== undefined
        ? { characterId }
        : actorCharacter
          ? { characterId: actorCharacter.id }
          : actorToken
            ? { as: { name: actorToken.label, color: actorToken.color } }
            : { characterId: isMaster ? undefined : myCharacter?.id };
    const res = await fetch("/api/rolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: ingame.channel.id, formula, label, hidden, ...who, ...(faixas?.length ? { faixas } : {}) }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) toast.error(data.error ?? "Não foi possível rolar.");
  }

  /** Comandos do campo de escrever (/r, /add, /ajuda). Devolve true se o comando foi feito (o campo limpa). */
  async function runCommand(cmd: MesaCommand): Promise<boolean> {
    const fail = (message: string, description?: string) => {
      toast.error(message, description);
      return false;
    };
    if (cmd.kind === "error") return fail(cmd.message);
    if (cmd.kind === "help") {
      toast.info("Comandos da Mesa", COMMAND_HELP.map(([c, d]) => `${c}: ${d}`).join(" · "));
      return false;
    }
    if (cmd.kind === "roll") {
      if (!props.canPlay || !ingame) return fail("Você não pode rolar nesta Mesa.");
      await postRoll(cmd.formula, false, cmd.label);
      return true;
    }
    // /add: o recurso pelo nome; os alvos pelos nomes, ou quem age.
    const node = findCountable(model.config, cmd.resource);
    // Token avulso (mestre) só tem vida, nas notas.
    if (!cmd.targets && actorToken) {
      const note = map.data.notes[actorToken.id];
      if (!/^(vida|pv|hp)/i.test(cmd.resource) || !note?.hp_max) return fail(`${actorToken.label} não tem ficha: só a vida, em Notas e vida.`);
      const hp = cmd.mode === "set" ? cmd.amount : (note.hp ?? note.hp_max) + cmd.amount;
      const { error } = await getBrowserClient().rpc("set_token_hp", { p_token: actorToken.id, p_hp: Math.round(hp) });
      if (error) return fail("Não foi possível mudar a vida.");
      toast.success(`${actorToken.label}: vida ${note.hp ?? note.hp_max} → ${Math.round(hp)}`);
      return true;
    }
    if (!node) return fail(`A ficha não tem "${cmd.resource}".`, `Tem: ${grantableNodes(model.config).map((n) => n.key).join(", ") || "nenhuma"}.`);
    let ids: string[];
    if (cmd.targets) {
      const r = resolveTargets(cmd.targets, characters, groups);
      if (r.unknown.length) return fail(`Não achei: ${r.unknown.join(", ")}.`);
      if (r.ambiguous.length) return fail(`Mais de um personagem começa com: ${r.ambiguous.join(", ")}. Escreva mais do nome.`);
      ids = r.ids;
    } else if (actorCharacter) ids = [actorCharacter.id];
    else return fail(isMaster ? "Selecione uma ficha no mapa ou escreva os alvos (&Nome, &grupo)." : "Você não tem personagem nesta campanha.");
    if (!isMaster && ids.some((id) => characters.find((c) => c.id === id)?.owner_id !== me.id)) return fail("Você só muda as suas fichas.");
    const r = await grantAction(spaceId, campaign.id, { characterIds: ids, key: node.key, delta: cmd.amount, mode: cmd.mode });
    if (r.error) return fail(r.error);
    if (!r.changed?.length) return fail("Nenhuma ficha mudou.");
    toast.success(
      r.changed.map((c) => `${c.name}: ${node.label} ${c.antes} → ${c.depois}`).join(" · "),
      [r.changed.flatMap((c) => c.efeitos.map((e) => `${c.name}: ${e.label} ${e.antes} → ${e.depois}`)).join(" · "), r.skipped ? `${r.skipped} sem mudança` : ""].filter(Boolean).join(" · ") || undefined,
    );
    return true;
  }


  // Atalhos da Mesa: D dados, F ficha, C chat.
  useHotkey("d", () => props.canPlay && ingame && setDiceOpen(true));
  useHotkey("f", () => openSheet());
  useHotkey("c", () => setChatOpen(!chatOpen));
  useHotkey("i", () => setImmersive((v) => !v));
  // Ctrl/⌘ D: rolagem rápida (fórmula); Ctrl/⌘ Shift D: oculta (só o mestre vê). O D sozinho abre a bandeja.
  const [quickRoll, setQuickRoll] = useState<{ hidden: boolean; character?: { id: string; name: string } } | null>(null);
  useHotkey("mod+d", () => props.canPlay && ingame && setQuickRoll({ hidden: false }));
  useHotkey("mod+shift+d", () => props.canPlay && ingame && setQuickRoll({ hidden: isMaster }));
  // Marcadores: Ctrl/⌘ B marca o momento; Ctrl/⌘ Shift B pede tipo e texto; Ctrl/⌘ Alt B (mestre) marca o início e,
  // da vez seguinte, o fim "de verdade" da sessão.
  const [markerModal, setMarkerModal] = useState(false);
  const transcriber = useTranscriber(campaign.id);
  const [handoutOpen, setHandoutOpen] = useState(false);
  const handoutPopup = useHandoutPopup(campaign.id, !isMaster);
  const realStarted = useRef(false);
  async function addMarker(kind: string, note = "") {
    if (!session) return void toast.info("Abra a sessão para marcar.");
    const { error } = await getBrowserClient().rpc("add_marker", { p_campaign: campaign.id, p_kind: kind, p_note: note });
    if (error) return void toast.error(error.message);
    toast.success(MARKER_LABEL[kind] ?? "Marcador", note || "Fica na linha do tempo da sessão.");
  }
  useHotkey("mod+b", () => void addMarker("rapido"));
  useHotkey("mod+shift+b", () => setMarkerModal(true));
  useHotkey("mod+alt+b", () => {
    if (!isMaster) return;
    const kind = realStarted.current ? "fim" : "inicio";
    realStarted.current = !realStarted.current;
    void addMarker(kind);
  });
  useHotkey("escape", () => immersive && setImmersive(false), immersive);

  function openSheetFor(characterId: string) {
    showSheet(characterId);
    openSheet();
  }

  function openSheet() {
    if (window.matchMedia(MOBILE_QUERY).matches) setMobileTab("ficha");
    else setSheetOpen(true);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    // A página inteira (não só a Mesa): menus, fichas e avisos continuam aparecendo, e a barra lateral segue acessível.
    else void document.documentElement.requestFullscreen?.();
  }

  const topic = [campaign.name, session ? `Sessão ${session.number}${session.title ? `: ${session.title}` : ""}` : null, scene?.name ?? campaign.scene_name].filter(Boolean).join(" · ");

  const characterSheet = (c: Character) => (
    <CharacterSheet
      key={c.id}
      character={c}
      spaceId={spaceId}
      campaignId={campaign.id}
      meId={me.id}
      canEdit={isMaster || c.owner_id === me.id}
      isMaster={isMaster}
      ownerName={c.owner_id ? (profiles[c.owner_id]?.display_name ?? null) : null}
      mesaChannelId={ingame?.channel.id ?? null}
      model={model}
      automation={campaign.sheet_automation ?? true}
      compact
    />
  );

  const sheet = sheetCharacter ? (
    <>
      <SheetTabs
        characters={characters.filter((c) => !c.sheetHidden)}
        open={sheetTabs}
        active={sheetId}
        onSelect={setSheetId}
        onOpen={showSheet}
        onClose={(id) => {
          const rest = sheetTabs.filter((x) => x !== id);
          setSheetTabs(rest);
          if (id === sheetId) setSheetId(rest[Math.max(0, sheetTabs.indexOf(id) - 1)] ?? null);
        }}
      />
      {characterSheet(sheetCharacter)}
    </>
  ) : (
    <p className={styles.emptyStage}>{isMaster ? "Nenhum personagem na campanha ainda." : "Você ainda não tem personagem. Crie o seu em Fichas."}</p>
  );

  // O chat ao lado entende os mesmos comandos da barra de baixo (as rolagens vão para o Ingame, como quem age).
  const chatCommand = (text: string) => {
    const cmd = parseCommand(text);
    return cmd ? runCommand(cmd) : Promise.resolve(null);
  };

  const chatRoom = (data: ChatData, mode: "ingame" | "outgame") => (
    <ChatRoom
      key={data.channel.id}
      source={{
        type: "channel",
        id: data.channel.id,
        spaceId,
        name: mode === "ingame" ? "Ingame" : "Outgame",
        topic: data.channel.topic,
      }}
      me={me}
      authors={authors}
      initialMessages={data.messages}
      initialReactions={data.reactions}
      stickers={props.stickers}
      canSend={data.canSend}
      canManage={data.canManage}
      readOnlyReason="Quem está assistindo não escreve na mesa."
      intro={{
        title: mode === "ingame" ? "Ingame" : "Outgame",
        text: mode === "ingame" ? "Aqui falam os personagens. As rolagens da Mesa e das fichas aparecem aqui." : "Conversa entre jogadores, fora do personagem.",
      }}
      rollAs={mode === "ingame" ? props.rollAs : undefined}
      onCommand={chatCommand}
    />
  );

  const appActions = (
    <span className={styles.dim}>
      {mapMode && <LayoutButton layout={layout} onChange={setLayout} onEdit={() => setArranging(true)} />}
      <IconButton variant="ghost" icon="grid" label={portraits ? "Mostrar cards completos" : "Mostrar só os retratos"} aria-pressed={portraits} onClick={() => setPortraits(!portraits)} />
      <IconButton
        className={styles.hideMobile}
        variant="ghost"
        icon="chat"
        label={chatOpen ? "Esconder o chat (C)" : "Mostrar o chat (C)"}
        aria-pressed={chatOpen}
        onClick={() => setChatOpen(!chatOpen)}
      />
      <IconButton
        className={styles.hideMobile}
        variant="ghost"
        icon="immersive"
        label={immersive ? "Sair do modo imersivo (I)" : "Modo imersivo: esconder as barras (I)"}
        aria-pressed={immersive}
        onClick={() => setImmersive(!immersive)}
      />
      <IconButton className={styles.hideMobile} variant="ghost" icon="fullscreen" label="Tela cheia" onClick={toggleFullscreen} />
    </span>
  );

  const joinVoice = () => voiceChannel && voice.requestJoin({ id: voiceChannel.id, name: voiceChannel.name, spaceId });
  // Ações do app (voz, sessão, sair) e do jogo (dados, falar, ficha). No mapa ficam em lugares diferentes.
  const voiceControls = (
    <>
      {voice.enabled && voiceChannel && !inThisVoice ? (
        <Button
          variant="secondary"
          icon="mic"
          className={styles.joinVoice}
          onClick={joinVoice}
        >
          Entrar na voz
        </Button>
      ) : voice.enabled && voiceChannel ? (
        <>
          <IconButton
            icon={voice.muted ? "micOff" : "mic"}
            label={voice.muted ? "Ativar microfone" : "Mutar microfone"}
            aria-pressed={voice.muted}
            variant="secondary"
            className={voice.muted ? styles.mutedIcon : undefined}
            onClick={() => voice.setMuted(!voice.muted)}
          />
          <IconButton
            icon={voice.cameraOn ? "camera" : "cameraOff"}
            label={voice.cameraOn ? "Desligar câmera" : "Ligar câmera"}
            aria-pressed={voice.cameraOn}
            disabled={!live}
            onClick={() => void voice.toggleCamera()}
          />
          <IconButton icon="settings" label="Voz e vídeo (microfone, saída de som, volume)" onClick={() => voice.setSettingsOpen(true)} />
        </>
      ) : null}
    </>
  );
  // Na voz: sair só da voz (continua na Mesa) e sair da sessão (sai de tudo).
  // Sair só da voz (continua na Mesa) e sair da sessão (sai de tudo): botões diferentes, em grupos diferentes.
  const leaveVoice = live ? <IconButton icon="leave" label="Sair da voz (continua na Mesa)" variant="secondary" className={styles.dangerHover} onClick={voice.leave} /> : null;
  const leaveSession = (
    <IconButton
      className={cx(styles.leave, styles.dangerHover)}
      icon="doorOpen"
      label="Sair da Mesa"
      variant="secondary"
      loading={leaving}
      onClick={() => {
        setCurrentMesa(null);
        if (live) voice.leave();
        startLeaving(() => router.push(appSpaceHref(spaceId)));
      }}
    />
  );
  const leaveControl = (
    <>
      {leaveVoice}
      {leaveSession}
    </>
  );
  const tableControls = (
    <>
      {props.canPlay && ingame && (
        <Popover.Root open={diceOpen} onOpenChange={setDiceOpen}>
          <Popover.Trigger
            render={
              <Button variant="mesa" icon="dice" aria-label="Rolar dados">
                <span className={styles.diceLabel}>Rolar dados</span>
              </Button>
            }
          />
          <Popover.Popup title="Bandeja de dados">
            <DiceTray
              master={isMaster}
              note={
                actorCharacter || actorToken
                  ? `Rola como ${actorCharacter?.name ?? actorToken!.label}.`
                  : isMaster
                    ? "O servidor sorteia; todos veem os dados caírem na mesa."
                    : myCharacter
                      ? `Rola como ${myCharacter.name}.`
                      : null
              }
              onRoll={(f, hidden) => {
                setDiceOpen(false);
                void postRoll(f, hidden);
              }}
            />
          </Popover.Popup>
        </Popover.Root>
      )}
      {(mapMode || !chatOpen) && (ingame?.canSend || outgame?.canSend) && (
        <MesaComposer
          ingameId={ingame?.canSend ? ingame.channel.id : null}
          outgameId={outgame?.canSend ? outgame.channel.id : null}
          spaceId={spaceId}
          meId={me.id}
          speakAs={speakAs}
          onClearSpeakAs={() => setSpeakAs(null)}
          defaultCharacterId={isMaster ? null : (myCharacter?.id ?? null)}
          people={members
            .filter((m) => m.user_id !== me.id)
            .map((m) => {
              const p = profiles[m.user_id];
              const chars = characters.filter((c) => c.owner_id === m.user_id).map((c) => c.name);
              return { id: m.user_id, label: p?.display_name ?? "Alguém", names: [p?.display_name ?? "", p?.username ?? "", ...chars].filter(Boolean) };
            })}
          compact={!mapMode}
          onCommand={runCommand}
          targetNames={[...characters.filter((c) => !c.sheetHidden).map((c) => c.name), ...groups.map((g) => g.name)]}
        />
      )}
      <Button className={styles.hideMobile} icon="sheet" aria-label="Ficha" onClick={openSheet}>
        <span className={styles.narrowLabel}>Ficha</span>
      </Button>
      <SafetyButton campaignId={campaign.id} isMaster={isMaster} onTapX={xCard.tap} />
    </>
  );
  // No mapa, voz, sessão e sair ficam na barra de cima (cabeçalho, ou a barra que aparece no modo imersivo).
  const mapAppControls = mapMode ? (
    <span className={styles.headerApp}>
      <span className={styles.headerGroup} role="group" aria-label="Voz">
        {voiceControls}
        {session && (
          <IconButton
            icon="quote"
            variant={transcriber.on ? "primary" : "secondary"}
            aria-pressed={transcriber.on}
            label={transcriber.on ? `Transcrevendo (teste)${transcriber.last ? `: “${transcriber.last}”` : ""}. Clique para parar.` : "Transcrever a minha voz (teste, sem custo)"}
            onClick={() => (transcriber.on ? transcriber.stop() : transcriber.start())}
          />
        )}
        {leaveVoice}
      </span>
      {isMaster && (
        <span className={styles.headerGroup} role="group" aria-label="Sessão">
          <PauseButton campaignId={campaign.id} pause={pause} onChange={setPause} compact />
          <SessionButton spaceId={spaceId} campaign={campaign} session={session} compact side="bottom" />
        </span>
      )}
      <span className={styles.headerGroup} role="group" aria-label="Sair">
        {leaveSession}
      </span>
    </span>
  ) : null;

  // Celular: o cabeçalho tem pouco espaço. Ficam à vista a voz, a sessão (mestre) e o modo imersivo; o resto vai
  // para o menu "Mais" (tela cheia, retratos, câmera, transcrição, sair).
  const compactActions = (
    <span className={styles.headerApp}>
      {mapMode && voice.enabled && voiceChannel && !inThisVoice && <IconButton icon="mic" variant="secondary" label="Entrar na voz" onClick={joinVoice} />}
      {mapMode && voice.enabled && voiceChannel && inThisVoice && (
        <IconButton
          icon={voice.muted ? "micOff" : "mic"}
          label={voice.muted ? "Ativar microfone" : "Mutar microfone"}
          aria-pressed={voice.muted}
          variant="secondary"
          className={voice.muted ? styles.mutedIcon : undefined}
          onClick={() => voice.setMuted(!voice.muted)}
        />
      )}
      {mapMode && isMaster && <PauseButton campaignId={campaign.id} pause={pause} onChange={setPause} compact />}
      {mapMode && isMaster && <SessionButton spaceId={spaceId} campaign={campaign} session={session} compact side="bottom" />}
      <IconButton variant="ghost" icon="immersive" label="Modo imersivo: só o mapa" aria-pressed={immersive} onClick={() => setImmersive(!immersive)} />
      <Menu.Root>
        <Menu.Trigger render={<IconButton variant="ghost" icon="more" label="Mais opções da Mesa" />} />
        <Menu.Popup side="bottom" align="end">
          {canFullscreen && (
            <Menu.Item icon="fullscreen" onClick={toggleFullscreen}>
              Tela cheia
            </Menu.Item>
          )}
          <Menu.Item icon="grid" onClick={() => setPortraits(!portraits)}>
            {portraits ? "Mostrar cards completos" : "Mostrar só os retratos"}
          </Menu.Item>
          {mapMode && live && (
            <>
              <Menu.Item icon={voice.cameraOn ? "cameraOff" : "camera"} onClick={() => void voice.toggleCamera()}>
                {voice.cameraOn ? "Desligar câmera" : "Ligar câmera"}
              </Menu.Item>
              <Menu.Item icon="settings" onClick={() => voice.setSettingsOpen(true)}>
                Voz e vídeo
              </Menu.Item>
            </>
          )}
          {mapMode && session && (
            <Menu.Item icon="quote" onClick={() => (transcriber.on ? transcriber.stop() : transcriber.start())}>
              {transcriber.on ? "Parar a transcrição" : "Transcrever a minha voz (teste)"}
            </Menu.Item>
          )}
          {mapMode && (
            <>
              <Menu.Separator />
              {live && (
                <Menu.Item icon="leave" onClick={voice.leave}>
                  Sair da voz (continua na Mesa)
                </Menu.Item>
              )}
              <Menu.Item
                icon="doorOpen"
                tone="danger"
                onClick={() => {
                  setCurrentMesa(null);
                  if (live) voice.leave();
                  startLeaving(() => router.push(appSpaceHref(spaceId)));
                }}
              >
                Sair da Mesa
              </Menu.Item>
            </>
          )}
        </Menu.Popup>
      </Menu.Root>
    </span>
  );

  const controls = mapMode ? (
    <>
      <div className={cx(styles.controls, styles.hudControls, styles.hudDim)} role="toolbar" aria-label="Jogo" data-peca="barra" data-peca-nome="Barra do jogo">
        {tableControls}
      </div>
    </>
  ) : (
    <div className={styles.controls} role="toolbar" aria-label="Controles da Mesa">
      {voiceControls}
      {tableControls}
      {leaveControl}
    </div>
  );

  const seatCards = live ? (
    <MesaLiveCards room={voice.room!} seats={seats} portraits={portraits || mapMode} meId={me.id} onlyPresent inMesa={inMesa} />
  ) : (
    <MesaCards seats={seats} presence={presence} portraits={portraits || mapMode} meId={me.id} onlyPresent />
  );

  const preparing = isMaster && scene && scene.id !== map.data.activeId;

  return (
    <>
      {!immersive && (
        <ContentHeader
          icon="dice"
          title="Mesa"
          topic={topic}
          actions={
            compact ? (
              compactActions
            ) : (
              <>
                {mapAppControls}
                {appActions}
              </>
            )
          }
        />
      )}
      {immersive && compact && (
        <button type="button" className={styles.immersiveExit} onClick={() => setImmersive(false)} aria-label="Sair do modo imersivo">
          <Icon name="immersive" size={18} />
        </button>
      )}
      {immersive && !compact && (
        <div className={styles.immersiveZone}>
          <div className={styles.immersiveBar} role="toolbar" aria-label="Barra da Mesa">
            <span className={styles.immersiveTitle}>{topic}</span>
            {mapAppControls}
            {appActions}
          </div>
        </div>
      )}

      <div ref={mesaRef} className={cx(styles.mesa, !chatOpen && styles.noChat, mapMode && styles.mapMode, immersive && styles.mesaImmersive)} data-tab={mobileTab}>
        <div className={styles.tabs} role="group" aria-label="Ver">
          {(["mesa", "chat", "ficha"] as const).map((tab) => (
            <button key={tab} type="button" className={styles.tab} aria-pressed={mobileTab === tab} onClick={() => setMobileTab(tab)}>
              {tab === "mesa" ? "Mesa" : tab === "chat" ? "Chat" : "Ficha"}
            </button>
          ))}
        </div>

        <section className={cx(styles.stage, mapMode && styles.stageMap)} aria-label={mapMode ? "Mapa" : "Participantes"} style={playerColorStyle(campaign.color)} {...layoutAttrs(layout, arranging && mapMode)} ref={stageRef}>
          {mapMode && Object.keys(layout.pos).length > 0 && <style>{freeLayoutCss(layout.pos)}</style>}
          {mapMode && arranging && <LayoutEditor stage={stageRef} layout={layout} onChange={setLayout} onDone={() => setArranging(false)} />}
          {mapMode && scene ? (
            <>
              <MapBoard
                api={map}
                scene={scene}
                grid={grid}
                characters={characters}
                meId={me.id}
                myName={isMaster ? "Narrador" : (myCharacter?.name ?? me.display_name ?? "")}
                myColor={isMaster ? campaign.color : (myCharacter?.color ?? me.color ?? campaign.color)}
                isMaster={isMaster}
                canDraw={props.canPlay}
                uploadFolder={uploadFolder}
                onOpenSheet={openSheetFor}
                onPinSheet={(id) => !pinned.includes(id) && setPinned([...pinned, id])}
                onSpeakAs={isMaster ? (c) => setSpeakAs(c) : undefined}
                onRollAs={props.canPlay && ingame ? (c) => setQuickRoll({ hidden: false, character: c }) : undefined}
                onSelectToken={onSelectToken}
                onEditToken={(t) => setTokenModal({ token: t, at: null })}
                onNotes={setNotesFor}
                onAddHere={(x, y) => setTokenModal({ token: null, at: { x, y } })}
                zoomHost={zoomHost}
                editTiles={isMaster && editTiles}
                onEditTiles={isMaster ? () => setEditTiles(true) : undefined}
                onCreateSheet={
                  isMaster
                    ? async (t) => {
                        try {
                          const note = map.data.notes[t.id];
                          const id = await createNpc(campaign.id, model, { name: t.label, color: t.color, portrait: t.image_url, notes: note?.notes, hp: note?.hp_max ?? null });
                          await map.rpc("link_token_character", { p_token: t.id, p_character: id });
                          toast.success(`Ficha de ${t.label} criada`, "Está em Fichas, escondida dos jogadores. Duplo clique no token abre.");
                          router.refresh();
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Não foi possível criar a ficha.");
                        }
                      }
                    : undefined
                }
                activeTokenId={currentCombatant?.token_id ?? null}
                onAddToCombat={
                  isMaster && activeCombat
                    ? async (t) => {
                        if (combat.combatants.some((c) => c.combat_id === activeCombat.id && c.token_id === t.id)) return void toast.info(`${t.label} já está no combate.`);
                        const { error } = await getBrowserClient().rpc("add_combatant", {
                          p_combat: activeCombat.id,
                          p_label: t.label,
                          p_color: t.color,
                          p_token: t.id,
                          p_character: t.character_id,
                          p_hidden: t.hidden,
                        });
                        if (error) toast.error(error.message);
                        else void combat.reload();
                      }
                    : undefined
                }
              />
              <div className={styles.hudTop} data-peca="retratos" data-peca-nome="Retratos e câmeras">
                <div className={styles.hudSeats}>{seatCards}</div>
              </div>
              {isMaster && editTiles && (
                <div className={cx(styles.preparing, styles.preparingEdit)} role="status">
                  <span>Ajustando as imagens: toque numa imagem para selecionar; arraste para mover, as alças dos cantos mudam o tamanho.</span>
                  <Button variant="primary" onClick={() => setEditTiles(false)}>
                    Concluir
                  </Button>
                </div>
              )}
              {preparing && !editTiles && (
                <div className={styles.preparing} role="status">
                  <span>
                    Preparando <strong>{scene.name}</strong>: os jogadores não veem.
                  </span>
                  <Button
                    variant="primary"
                    onClick={() =>
                      void map.rpc("show_map_scene", {
                        p_campaign: campaign.id,
                        p_scene: scene.id,
                      })
                    }
                  >
                    Mostrar para todos
                  </Button>
                  <Button variant="ghost" onClick={() => setViewId(map.data.activeId)}>
                    {map.data.activeId ? "Voltar à cena mostrada" : "Fechar"}
                  </Button>
                </div>
              )}
              {!isMaster && <div ref={setZoomHost} className={cx(styles.hudTools, styles.hudDim)} data-peca="ferramentas" data-peca-nome="Ferramentas" />}
              {isMaster && (
                <MapToolbar
                  zoomRef={setZoomHost}
                  onCombat={() => void combat.reload()}
                  onEditTiles={(open) => open && setEditTiles(true)}
                  onHandout={() => setHandoutOpen(true)}
                  characters={characters}
                  model={model}
                  api={map}
                  campaign={campaign}
                  scene={scene}
                  viewId={viewId}
                  setViewId={setViewId}
                  folder={uploadFolder}
                  onPreview={setGridPreview}
                  onAddToken={() => setTokenModal({ token: null, at: null })}
                  onEditToken={(t) => setTokenModal({ token: t, at: null })}
                />
              )}
              {controls}
              <MesaFeed messages={feed} open={chatOpen && !compact} profiles={profiles} characters={characters} masterIds={masterIds} narratorColor={campaign.color} />
            </>
          ) : (
            <>
              {campaign.scene_url && (
                <div
                  className={styles.backdrop}
                  style={{
                    ["--scene-image" as string]: `url("${campaign.scene_url}")`,
                  }}
                  aria-hidden="true"
                />
              )}
              <div className={styles.scene}>
                <div className={styles.sceneText}>
                  {session ? (
                    <span className={styles.sessionBadge}>
                      <span className={styles.liveDot} aria-hidden="true" />
                      Sessão {session.number} ao vivo
                    </span>
                  ) : (
                    <span className={styles.sceneLabel}>Sem sessão aberta</span>
                  )}
                  <span className={styles.sceneName}>{campaign.scene_name ?? campaign.name}</span>
                </div>
                {isMaster && (
                  <MasterTools
                    spaceId={spaceId}
                    campaign={campaign}
                    session={session}
                    meId={me.id}
                    api={map}
                    viewId={viewId}
                    setViewId={setViewId}
                    onHandout={() => setHandoutOpen(true)}
                    pause={pause}
                    onPause={setPause}
                  />
                )}
              </div>
              {seatCards}
            </>
          )}

          <DiceStage ref={dice} campaignId={campaign.id} meId={me.id} />
          <PauseBanner campaignId={campaign.id} pause={pause} isMaster={isMaster} onChange={setPause} />
          {xCard.shown && <XCardNotice onClose={xCard.dismiss} />}
          {(isMaster || myCharacters.length > 0) && (
            <ActorCard
              spaceId={spaceId}
              campaignId={campaign.id}
              model={model}
              automation={campaign.sheet_automation ?? true}
              actor={actor}
              characters={characters}
              token={actorToken}
              note={actorToken ? map.data.notes[actorToken.id] : undefined}
              isMaster={isMaster}
              meId={me.id}
              myCharacters={myCharacters}
              onPick={setActor}
              onRoll={(r) => props.canPlay && ingame && void postRoll(r.formula, false, r.label, undefined, "faixas" in r ? r.faixas : undefined)}
              onOpenSheet={openSheetFor}
              onSpeakAs={isMaster ? setSpeakAs : undefined}
            />
          )}
          {session && recap.text && <RecapCard campaignId={campaign.id} campaignName={campaign.name} sessionId={session.id} text={recap.text} isMaster={isMaster} onSaved={recap.set} />}
          {activeCombat && (
            <InitiativeBar
              combat={activeCombat}
              combatants={combat.combatants}
              isMaster={isMaster}
              myCharacterIds={new Set(myCharacters.map((c) => c.id))}
              rollFor={(c) =>
                rollTotal(
                  `1d${campaign.default_die ?? 20}`,
                  `Iniciativa: ${c.label}`,
                  c.character_id && (isMaster || myCharacters.some((m) => m.id === c.character_id)) ? c.character_id : null,
                  isMaster && c.hidden,
                  isMaster && !c.character_id ? { name: c.label, color: c.color } : undefined,
                )
              }
              onChange={() => void combat.reload()}
              tokens={map.data.tokens}
              characters={characters}
              onAddScene={
                isMaster && scene
                  ? async () => {
                      const { error } = await getBrowserClient().rpc("start_combat", { p_campaign: campaign.id, p_scene: scene.id });
                      if (error) toast.error(error.message);
                      void combat.reload();
                    }
                  : undefined
              }
            />
          )}
          {bubbles.length > 0 && (
            <ol className={styles.bubbles} aria-live="polite">
              {bubbles.map((b) => (
                <li key={b.id} className={styles.bubble} style={playerColorStyle(b.color)} data-leaving={b.leaving ? "" : undefined}>
                  <span className={styles.bubbleName}>{b.name}</span>
                  <span className={styles.bubbleText}>
                    <EmojiText text={b.text} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {((chatOpen && !mapMode) || mobileTab === "chat") && (
          <aside className={styles.chat} aria-label="Chat da campanha">
            <Tabs.Root className={styles.chatTabs} value={chatTab} onValueChange={(v) => setChatTab(String(v))}>
              <Tabs.List>
                <Tabs.Tab value="ingame">Ingame</Tabs.Tab>
                <Tabs.Tab value="outgame">Outgame</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="ingame" className={styles.chatPanel}>
                {ingame ? chatRoom(ingame, "ingame") : null}
              </Tabs.Panel>
              <Tabs.Panel value="outgame" className={styles.chatPanel}>
                {outgame ? chatRoom(outgame, "outgame") : null}
              </Tabs.Panel>
            </Tabs.Root>
          </aside>
        )}

        <section className={styles.sheetTab} aria-label="Ficha">
          {mobileTab === "ficha" && sheet}
        </section>

        {!mapMode && controls}
      </div>

      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={isMaster ? "Fichas" : "Ficha"}
        description={isMaster ? "Você vê e edita todas as fichas." : undefined}
        resizeKey="mesa"
        actions={
          sheetCharacter && !pinned.includes(sheetCharacter.id) ? (
            <IconButton
              icon="pin"
              variant="ghost"
              label="Fixar esta ficha na mesa (fica aberta por cima do mapa)"
              onClick={() => {
                setPinned([...pinned, sheetCharacter.id]);
                setSheetOpen(false);
              }}
            />
          ) : undefined
        }
      >
        {sheet}
      </Sheet>
      {isMaster && (
        <HandoutComposer
          campaignId={campaign.id}
          folder={uploadFolder}
          open={handoutOpen}
          onClose={() => setHandoutOpen(false)}
          people={members
            .filter((m) => m.user_id !== me.id)
            .map((m) => ({ id: m.user_id, name: profiles[m.user_id]?.display_name ?? "Alguém", avatarUrl: profiles[m.user_id]?.avatar_url ?? null, color: profiles[m.user_id]?.color ?? "#9b9ba5" }))}
        />
      )}
      {handoutPopup.shown && (
        <Modal open onOpenChange={(o) => !o && handoutPopup.close()} title={handoutPopup.shown.title} description="O mestre mostrou para você.">
          <HandoutView handout={handoutPopup.shown} />
        </Modal>
      )}
      <MarkerModal open={markerModal} isMaster={isMaster} onClose={() => setMarkerModal(false)} onSave={(k, n) => (setMarkerModal(false), void addMarker(k, n))} />
      <QuickRollModal
        die={campaign.default_die}
        campaignLink={`/dados?campanha=${campaign.id}&nome=${encodeURIComponent(campaign.name)}`}
        state={quickRoll}
        onClose={() => setQuickRoll(null)}
        onRoll={(f, hidden) => {
          const c = quickRoll?.character;
          setQuickRoll(null);
          void postRoll(f, hidden, hidden ? "Rolagem oculta" : undefined, c?.id);
        }}
      />
      {pinned.map((id, i) => {
        const c = characters.find((x) => x.id === id);
        if (!c) return null;
        return (
          <PinnedSheet key={id} index={i} title={c.name} onClose={() => setPinned(pinned.filter((x) => x !== id))}>
            {characterSheet(c)}
          </PinnedSheet>
        );
      })}
      {scene && isMaster && (
        <>
          <TokenModal api={map} scene={scene} folder={uploadFolder} token={tokenModal?.token ?? null} at={tokenModal?.at ?? null} open={!!tokenModal} onOpenChange={(o) => !o && setTokenModal(null)} />
          <NotesModal api={map} token={notesFor} open={!!notesFor} onOpenChange={(o) => !o && setNotesFor(null)} />
        </>
      )}
    </>
  );
}

const MARKER_LABEL: Record<string, string> = {
  rapido: "Marcador",
  inicio: "Começou de verdade",
  fim: "Terminou de verdade",
  pausa: "Pausa",
  volta: "Volta",
  combate: "Combate",
  epico: "Momento épico",
  piada: "Piada interna",
  cortar: "Cortar isto",
  nota: "Nota",
};

/** Marcador com tipo e texto (Ctrl/⌘ Shift B). */
function MarkerModal({ open, isMaster, onClose, onSave }: { open: boolean; isMaster: boolean; onClose: () => void; onSave: (kind: string, note: string) => void }) {
  const [kind, setKind] = useState("nota");
  const [note, setNote] = useState("");
  const kinds = Object.keys(MARKER_LABEL).filter((k) => k !== "rapido" && (isMaster || (k !== "inicio" && k !== "fim")));
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Marcador" description="Marca este momento da sessão (aparece na linha do tempo e, depois, na transcrição).">
      <form
        className={styles.sceneForm}
        onSubmit={(e) => {
          e.preventDefault();
          onSave(kind, note);
          setNote("");
        }}
      >
        <div className={styles.markerKinds} role="radiogroup" aria-label="Tipo">
          {kinds.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
              {MARKER_LABEL[k]}
            </button>
          ))}
        </div>
        <input className={styles.sceneInput} autoFocus value={note} maxLength={300} placeholder="O que aconteceu (opcional)" aria-label="Texto do marcador" onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" variant="primary">
          Marcar
        </Button>
      </form>
    </Modal>
  );
}

/** Rolagem rápida (Ctrl/⌘ D) ou oculta (Ctrl/⌘ Shift D): escreve a fórmula e Enter. Lembra a última. */
function QuickRollModal({
  state,
  onClose,
  onRoll,
  die = 20,
  campaignLink,
}: {
  state: { hidden: boolean; character?: { id: string; name: string } } | null;
  onClose: () => void;
  onRoll: (formula: string, hidden: boolean) => void;
  die?: number;
  campaignLink?: string;
}) {
  const [formula, setFormula] = useState(`1d${die}`);
  // Tamanho dos dados só para quem está vendo (acessibilidade).
  const [viewRaw, setViewRaw] = usePref<string>(VIEW_KEY, "");
  const view = parseDiceView(viewRaw || null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open={!!state}
      onOpenChange={(o) => !o && onClose()}
      title={state?.character ? `Rolar com ${state.character.name}` : state?.hidden ? "Rolagem oculta" : "Rolagem rápida"}
      description={state?.hidden ? "Só você (mestre) vê o resultado." : "Todos veem os dados caírem na mesa."}
    >
      <form
        className={styles.sceneForm}
        onSubmit={(e) => {
          e.preventDefault();
          try {
            parseRoll(formula);
          } catch {
            return setError("Não entendi a fórmula. Exemplos: 1d20+5, 2d20kh1 + 3, 3d6");
          }
          setError(null);
          onRoll(formula, !!state?.hidden);
        }}
      >
        <input
          className={styles.sceneInput}
          autoFocus
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          aria-label="Fórmula"
          placeholder="1d20+5"
          onFocus={(e) => e.currentTarget.select()}
        />
        {error && <p className={styles.voiceError}>{error}</p>}
        <label className={styles.diceSize}>
          Tamanho dos dados na sua tela
          <input type="range" min={50} max={200} step={5} value={view.tamanho} onChange={(e) => setViewRaw(JSON.stringify({ ...view, tamanho: Number(e.target.value) }))} />
          <span>{view.tamanho}%</span>
        </label>
        <span className={styles.helpLinks}>
          <a href="/ajuda/dados" target="_blank" rel="noreferrer" className={styles.helpLink}>
            Como escrever fórmulas
          </a>
          {campaignLink && (
            <a href={campaignLink} target="_blank" rel="noreferrer" className={styles.helpLink}>
              Dados desta campanha
            </a>
          )}
        </span>
        <Button type="submit" variant="mesa" icon="dice">
          Rolar
        </Button>
      </form>
    </Modal>
  );
}

/** Ficha fixada na mesa: janela que se arrasta pelo título e se redimensiona pelo canto. */
function PinnedSheet({ title, index, onClose, children }: { title: string; index: number; onClose: () => void; children: React.ReactNode }) {
  const [pos, setPos] = useState({ x: 72 + index * 28, y: 72 + index * 28 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  return (
    <section className={styles.pinned} style={{ left: pos.x, top: pos.y }} aria-label={`Ficha fixada: ${title}`}>
      <header
        className={styles.pinnedHead}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          setPos({ x: Math.max(0, Math.min(window.innerWidth - 120, d.px + e.clientX - d.x)), y: Math.max(0, Math.min(window.innerHeight - 48, d.py + e.clientY - d.y)) });
        }}
        onPointerUp={() => (drag.current = null)}
        title="Arraste para mover"
      >
        <Icon name="pin" size={16} />
        <span className={styles.pinnedTitle}>{title}</span>
        <IconButton icon="close" variant="ghost" label={`Desafixar a ficha de ${title}`} onClick={onClose} />
      </header>
      <div className={styles.pinnedBody}>{children}</div>
    </section>
  );
}

/** Ferramentas do mestre no mapa: coluna à esquerda (cenas, ajustar cena, fichas, sessão, rolagem oculta). */
function MapToolbar({
  api,
  campaign,
  scene,
  viewId,
  setViewId,
  folder,
  onPreview,
  onAddToken,
  onEditToken,
  zoomRef,
  onCombat,
  onEditTiles,
  onHandout,
  characters,
  model,
}: {
  onEditTiles: (open: boolean) => void;
  onHandout: () => void;
  characters: Character[];
  model: SheetModel;
  zoomRef: (el: HTMLElement | null) => void;
  onCombat: () => void;
  api: MapApi;
  campaign: Campaign;
  scene: NonNullable<ReturnType<MapApi["data"]["scenes"]["find"]>>;
  viewId: string | null;
  setViewId: (id: string | null) => void;
  folder: string;
  onPreview: (g: GridSpec | null) => void;
  onAddToken: () => void;
  onEditToken: (t: MapToken) => void;
}) {
  return (
    <div className={cx(styles.hudTools, styles.hudDim)} role="toolbar" aria-label="Ferramentas do mestre" aria-orientation="vertical" data-peca="ferramentas" data-peca-nome="Ferramentas">
      <Popover.Root>
        <Popover.Trigger render={<IconButton icon="layers" label="Cenas" tooltipSide="right" />} />
        <Popover.Popup side="right" align="start" title="Cenas">
          <ScenesPanel api={api} campaignId={campaign.id} viewId={viewId} setViewId={setViewId} folder={folder} />
        </Popover.Popup>
      </Popover.Root>
      <Popover.Root onOpenChange={onEditTiles}>
        <Popover.Trigger render={<IconButton icon="grid" label="Ajustar cena: imagens do mapa, chão e grade" tooltipSide="right" />} />
        <Popover.Popup side="right" align="start" title="Ajustar cena">
          <SceneSettingsPanel key={scene.id} api={api} scene={scene} folder={folder} onPreview={onPreview} />
        </Popover.Popup>
      </Popover.Root>
      <Popover.Root>
        <Popover.Trigger render={<IconButton icon="users" label="Fichas e biblioteca" tooltipSide="right" />} />
        <Popover.Popup side="right" align="start" title="Fichas">
          <TokensPanel api={api} scene={scene} onAdd={onAddToken} onEdit={onEditToken} campaignId={campaign.id} characters={characters} model={model} />
        </Popover.Popup>
      </Popover.Root>
      <IconButton icon="eye" label="Mostrar handout (imagem ou texto para quem escolher)" tooltipSide="right" onClick={onHandout} />
      <Popover.Root>
        <Popover.Trigger render={<IconButton icon="sword" label="Combate (iniciativa e turnos)" tooltipSide="right" />} />
        <Popover.Popup side="right" align="start" title="Combate">
          <div className={styles.sceneForm}>
            <p className={styles.voiceStatus}>Iniciativa e turnos. N passa o turno, Shift+N volta.</p>
            {(["cena", "conjunto"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "cena" ? "mesa" : "secondary"}
                onClick={async () => {
                  const { error } = await getBrowserClient().rpc("start_combat", { p_campaign: campaign.id, p_scene: mode === "cena" ? scene.id : null });
                  if (error) toast.error(error.message);
                  else
                    toast.success(
                      mode === "cena" ? "Combate começou nesta cena" : "Combate conjunto começou",
                      mode === "cena" ? "Quem está na cena entrou. Rolem a iniciativa." : "Ponha os combatentes das outras cenas pela barra de iniciativa.",
                    );
                  onCombat();
                }}
              >
                {mode === "cena" ? "Começar nesta cena (com as fichas dela)" : "Combate conjunto (várias cenas)"}
              </Button>
            ))}
          </div>
        </Popover.Popup>
      </Popover.Root>
      <span className={styles.hudToolsSep} />
      <div ref={zoomRef} />
    </div>
  );
}

/**
 * Abrir, encerrar (dois cliques, em vermelho) ou reabrir a última sessão (encerrada sem querer, queda de
 * internet ou de luz). No mapa, um botão de ícone.
 */
function SessionButton({ spaceId, campaign, session, compact, side = "top" }: { spaceId: string; campaign: Campaign; session: CampaignSession | null; compact?: boolean; side?: "top" | "bottom" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [recapDraft, setRecapDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [now] = useState(() => Date.now());
  const calling = !!campaign.calling_at && now - new Date(campaign.calling_at).getTime() < 3 * 3600_000;
  const toLocal = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const [nextAt, setNextAt] = useState(campaign.next_session_at ? toLocal(campaign.next_session_at) : "");
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);
  const end = () => {
    if (!confirming) return setConfirming(true);
    setConfirming(false);
    start(async () => {
      const r = await endSessionAction(spaceId, campaign.id);
      if (r.error) return void toast.error(r.error);
      toast.success(`Sessão ${session!.number} encerrada`, "Encerrou sem querer? Dá para reabrir em Abrir sessão.");
      router.refresh();
    });
  };
  // Cinza; vermelho ao passar o mouse. O 1º clique pergunta "Encerrar mesmo?" e dá 4 s para confirmar (a barrinha
  // mostra o tempo); sem o 2º clique, volta ao normal.
  if (session)
    return (
      <Button
        variant="secondary"
        icon="flag"
        className={cx(styles.dangerHover, confirming && styles.confirming)}
        loading={pending}
        loadingLabel={compact ? undefined : "Encerrando…"}
        aria-label={confirming ? "Clique de novo para encerrar a sessão para todos" : `Encerrar a sessão ${session.number} (para todos)`}
        title={confirming ? "Clique de novo para encerrar. Se não clicar, nada acontece." : "Encerra a sessão para todos. Dá para reabrir depois."}
        onClick={end}
      >
        {/* No cabeçalho apertado, só o ícone (o nome fica na dica); a confirmação sempre aparece. */}
        {confirming ? "Encerrar mesmo?" : compact ? <span className={styles.headerLabel}>Encerrar sessão</span> : "Encerrar sessão"}
      </Button>
    );
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          compact ? (
            <IconButton icon="dice" label="Abrir sessão" />
          ) : (
            <Button variant="mesa" icon="dice">
              Abrir sessão
            </Button>
          )
        }
      />
      <Popover.Popup side={side} title="Abrir sessão">
        <form
          className={styles.sceneForm}
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await startSessionAction(spaceId, campaign.id, title, recapDraft);
              if (r.error) return void toast.error(r.error);
              if (r.warning) toast.error(r.warning);
              else toast.success(`Sessão ${r.number} aberta`, "Tudo o que acontecer fica guardado nela.");
              setTitle("");
              setRecapDraft("");
              router.refresh();
            });
          }}
        >
          <input className={styles.sceneInput} value={title} maxLength={80} placeholder="Título (opcional)" aria-label="Título da sessão" onChange={(e) => setTitle(e.target.value)} />
          <RecapField value={recapDraft} onChange={setRecapDraft} />
          <Button type="submit" variant="primary" loading={pending} loadingLabel="Abrindo…">
            Abrir nova sessão
          </Button>
          <div className={styles.mapSep} />
          {calling ? (
            <Button
              type="button"
              variant="secondary"
              icon="close"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await cancelCallAction(spaceId, campaign.id);
                  if (r.error) return void toast.error(r.error);
                  router.refresh();
                })
              }
            >
              Chamando o grupo… cancelar
            </Button>
          ) : (
            <Button
              type="button"
              variant="mesa"
              icon="bell"
              disabled={pending}
              title="Avisa todos (notificação e Início) que a sessão está começando, sem abrir ainda: nada conta nem é gravado."
              onClick={() =>
                start(async () => {
                  const r = await callSessionAction(spaceId, campaign.id);
                  if (r.error) return void toast.error(r.error);
                  void fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "chamada", campaignId: campaign.id }) });
                  toast.success("Grupo chamado", "Todos receberam o aviso. Abra a sessão quando chegarem.");
                  router.refresh();
                })
              }
            >
              Chamar o grupo (ainda sem abrir)
            </Button>
          )}
          <label className={styles.mapRow}>
            Próxima sessão
            <input className={styles.sceneInput} type="datetime-local" value={nextAt} onChange={(e) => setNextAt(e.target.value)} aria-label="Data e hora da próxima sessão" />
          </label>
          <div className={styles.mapRow}>
            <Button
              type="button"
              variant="secondary"
              disabled={pending || !nextAt}
              onClick={() =>
                start(async () => {
                  const r = await setNextSessionAction(spaceId, campaign.id, new Date(nextAt).toISOString());
                  if (r.error) return void toast.error(r.error);
                  toast.success("Sessão marcada", "Aparece no Início de todos da campanha.");
                  router.refresh();
                })
              }
            >
              Marcar
            </Button>
            {campaign.next_session_at && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await setNextSessionAction(spaceId, campaign.id, null);
                    setNextAt("");
                    router.refresh();
                  })
                }
              >
                Desmarcar
              </Button>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await reopenSessionAction(spaceId, campaign.id);
                if (r.error) return void toast.error(r.error);
                toast.success(`Sessão ${r.number} reaberta`, "Continua de onde parou.");
                router.refresh();
              })
            }
          >
            Reabrir a última sessão
          </Button>
        </form>
      </Popover.Popup>
    </Popover.Root>
  );
}

/** Ferramentas do mestre na barra da cena: sessão, cena (nome e imagem de fundo) e rolagem oculta. */
function MasterTools({
  spaceId,
  campaign,
  session,
  meId,
  api,
  viewId,
  setViewId,
  onHandout,
  pause,
  onPause,
}: {
  spaceId: string;
  campaign: Campaign;
  session: CampaignSession | null;
  meId: string;
  api: MapApi;
  viewId: string | null;
  setViewId: (id: string | null) => void;
  onHandout: () => void;
  pause: MesaPause | null;
  onPause: (p: MesaPause | null) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sceneName, setSceneName] = useState(campaign.scene_name ?? "");
  const [sceneUrl, setSceneUrl] = useState(campaign.scene_url ?? "");
  return (
    <div className={styles.tools} role="group" aria-label="Ferramentas do mestre">
      <SessionButton spaceId={spaceId} campaign={campaign} session={session} />
      <PauseButton campaignId={campaign.id} pause={pause} onChange={onPause} />
      <Popover.Root>
        <Popover.Trigger render={<Button icon="gallery">Fundo</Button>} />
        <Popover.Popup title="Fundo da Mesa">
          <form
            className={styles.sceneForm}
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await setSceneAction(spaceId, campaign.id, sceneName, sceneUrl);
                if (r.error) return void toast.error(r.error);
                toast.success("Fundo atualizado");
                router.refresh();
              });
            }}
          >
            <input
              className={styles.sceneInput}
              value={sceneName}
              maxLength={80}
              placeholder="Onde estão (ex.: A taverna do Corvo)"
              aria-label="Onde estão"
              onChange={(e) => setSceneName(e.target.value)}
            />
            <ImageUploadField
              label="Imagem de fundo"
              name="scene"
              value={sceneUrl}
              onChange={setSceneUrl}
              shape="scene"
              bucket="cenarios"
              folder={`${spaceId}/personagens/${meId}`}
              help="Só uma imagem de clima atrás dos cards, quando não há mapa no palco. Para mapas com fichas, use Mapa."
              preview={(url) =>
                url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={url}
                    alt=""
                    style={{
                      width: "100%",
                      aspectRatio: "16 / 9",
                      objectFit: "cover",
                      borderRadius: "var(--radius-md)",
                    }}
                  />
                ) : null
              }
            />
            <Button type="submit" variant="primary" loading={pending} loadingLabel="Salvando…">
              Salvar fundo
            </Button>
          </form>
        </Popover.Popup>
      </Popover.Root>
      <Button icon="eye" onClick={onHandout}>
        Handout
      </Button>
      <Popover.Root>
        <Popover.Trigger render={<Button icon="layers">Mapa</Button>} />
        <Popover.Popup title="Cenas do mapa">
          <ScenesPanel api={api} campaignId={campaign.id} viewId={viewId} setViewId={setViewId} folder={`${spaceId}/personagens/${meId}`} />
        </Popover.Popup>
      </Popover.Root>
    </div>
  );
}

/**
 * Escrever na Mesa sem abrir o chat: um campo na barra de baixo. Ingame (fala do personagem) ou outgame (fora do
 * jogo): pelo botão ao lado, ou começando com "/o " (ou "/i "). O mestre pode falar como um personagem (menu da ficha).
 */
function MesaComposer({
  ingameId,
  outgameId,
  spaceId,
  meId,
  speakAs,
  onClearSpeakAs,
  defaultCharacterId,
  compact,
  people,
  onCommand,
  targetNames,
}: {
  ingameId: string | null;
  outgameId: string | null;
  spaceId: string;
  meId: string;
  speakAs: { id: string; name: string } | null;
  onClearSpeakAs: () => void;
  defaultCharacterId: string | null;
  compact?: boolean;
  /** Para quem dá para sussurrar ("/s nome texto"): pessoas da campanha, achadas pelo nome ou pelo personagem. */
  people: Array<{ id: string; names: string[]; label: string }>;
  /** Comandos que agem no jogo (/r, /add, /ajuda); true se foi feito. */
  onCommand: (cmd: MesaCommand) => Promise<boolean>;
  /** Nomes para sugerir depois de & no /add. */
  targetNames: string[];
}) {
  const [open, setOpen] = useState(!compact);
  const [text, setText] = useState("");
  const [scope, setScope] = useState<"ingame" | "outgame">(ingameId ? "ingame" : "outgame");
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!open) return <IconButton icon="pencil" label="Escrever na Mesa" onClick={() => setOpen(true)} />;
  const prefix = text.match(/^\/(o|i)\s/i);
  const effective = prefix ? (prefix[1]!.toLowerCase() === "o" ? "outgame" : "ingame") : scope;
  // "/s nome texto": sussurro (só você e a pessoa veem). O nome pode ser da pessoa ou do personagem dela.
  const norm = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  // /add … &Li: sugere os personagens (e "grupo"); Tab ou toque completa.
  const amp = text.match(/^\/(?:add|dar|mudar)\s.*&([^,;&]*)$/i);
  const suggestions = amp ? ["grupo", ...targetNames].filter((n) => norm(n).startsWith(norm(amp[1]!.trim())) && norm(n) !== norm(amp[1]!.trim())).slice(0, 6) : [];
  const complete = (name: string) => {
    setText(`${text.slice(0, text.length - amp![1]!.length)}${name}`);
    input.current?.focus();
  };
  const ws = text.match(/^\/s\s+(\S+)\s?/i);
  const whisperTo = ws ? (people.find((p) => p.names.some((n) => norm(n).startsWith(norm(ws[1]!)))) ?? null) : null;
  return (
    <form
      className={styles.quickWrite}
      onSubmit={async (e) => {
        e.preventDefault();
        const cmd = parseCommand(text);
        if (cmd) {
          if (sending) return;
          setSending(true);
          const done = await onCommand(cmd).finally(() => setSending(false));
          if (done) setText("");
          return;
        }
        const content = (ws ? text.slice(ws[0].length) : text).replace(/^\/(o|i)\s/i, "").trim();
        if (ws && !whisperTo) return void toast.error(`Ninguém chamado "${ws[1]}" na campanha.`);
        const channel = effective === "ingame" ? ingameId : outgameId;
        if (!content || sending || !channel) return;
        setSending(true);
        const { error } = await getBrowserClient()
          .from("messages")
          .insert({
            space_id: spaceId,
            channel_id: channel,
            author_id: meId,
            content,
            ...(effective === "ingame" && (speakAs?.id ?? defaultCharacterId) ? { character_id: speakAs?.id ?? defaultCharacterId } : {}),
            ...(whisperTo ? { whisper_to: whisperTo.id } : {}),
          });
        setSending(false);
        if (error) return toast.error("Não foi possível enviar.");
        setText("");
        input.current?.focus();
      }}
    >
      {suggestions.length > 0 && (
        <ul className={styles.cmdHint} aria-label="Personagens">
          {suggestions.map((n) => (
            <li key={n}>
              <button type="button" className={styles.cmdPick} onMouseDown={(e) => e.preventDefault()} onClick={() => complete(n)}>
                &{n}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* Começou com / (e não é fala): os comandos, para lembrar. */}
      {/^\/(?![ois]\s)\S*$/i.test(text) && (
        <ul className={styles.cmdHint} aria-label="Comandos">
          {COMMAND_HELP.map(([c, d]) => (
            <li key={c}>
              <code>{c}</code> {d}
            </li>
          ))}
        </ul>
      )}
      {ingameId && outgameId && (
        <button
          type="button"
          className={cx(styles.scopeToggle, effective === "outgame" && styles.scopeOut)}
          title={
            effective === "ingame" ? "Falando no jogo (ingame). Clique para falar fora do jogo, ou comece com /o" : "Falando fora do jogo (outgame). Clique para voltar ao ingame, ou comece com /i"
          }
          onClick={() => setScope(scope === "ingame" ? "outgame" : "ingame")}
        >
          {effective === "ingame" ? "In" : "Out"}
        </button>
      )}
      {whisperTo && <span className={styles.speakAs}>Sussurro para {whisperTo.label}</span>}
      {speakAs && effective === "ingame" && (
        <button type="button" className={styles.speakAs} title="Parar de falar como este personagem" onClick={onClearSpeakAs}>
          {speakAs.name} ×
        </button>
      )}
      <input
        ref={input}
        autoFocus={compact}
        value={text}
        maxLength={2000}
        placeholder={effective === "ingame" ? (speakAs ? `Falar como ${speakAs.name}` : "Falar no jogo  (/ para comandos)") : "Falar fora do jogo  (/ para comandos)"}
        aria-label={effective === "ingame" ? "Falar no jogo" : "Falar fora do jogo"}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab" && suggestions.length) {
            e.preventDefault();
            return complete(suggestions[0]!);
          }
          if (e.key === "Escape") {
            if (compact) setOpen(false);
            else e.currentTarget.blur();
          }
        }}
        onBlur={() => compact && !text && setOpen(false)}
      />
      <IconButton type="submit" icon="send" label="Enviar" variant="primary" loading={sending} />
    </form>
  );
}
