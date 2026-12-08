"use client";

import { Icon, IconButton, Modal, Popover, Sheet, Tabs, cx, playerColorStyle, toast } from "@fellowship/ui";
import type { Character, MapToken } from "@fellowship/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HandoutComposer, HandoutView, useHandoutPopup } from "@/components/campaign/Handouts";
import type { MesaActor } from "@/components/campaign/mesa/ActorCard";
import { DiceStage, type DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { InitiativeBar, ordered, useCombats } from "@/components/campaign/mesa/Initiative";
import { MapBoard, type GridSpec } from "@/components/campaign/mesa/map/MapBoard";
import { NotesModal, TokenModal } from "@/components/campaign/mesa/map/MapPanels";
import { useMapData } from "@/components/campaign/mesa/map/useMapData";
import { PauseBanner } from "@/components/campaign/mesa/Pause";
import { SafetyButton, useXCard, XCardNotice } from "@/components/campaign/mesa/Safety";
import { useCampaignLive } from "@/components/campaign/mesa/useCampaignLive";
import { ChatRoom } from "@/components/chat/room/ChatRoom";
import { EmojiText } from "@/components/chat/room/EmojiGlyph";
import { DiceTray } from "@/components/mesa/DiceTray";
import { useShell } from "@/components/shell/ShellContext";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import type { MesaChat, MesaProps } from "@/lib/app/mesa-loader";
import type { ChatAuthor } from "@/lib/chat/source";
import { setCurrentMesa } from "@/lib/currentMesa";
import { useHotkey } from "@/lib/hotkeys";
import { useVoice } from "@/lib/livekit/VoiceProvider";
import { COMMAND_HELP, parseCommand } from "@/lib/mesa/commands";
import { appSpaceHref } from "@/lib/routes";
import { useMesaPresence } from "@/lib/useMesaPresence";
import { HeroCard } from "./HeroCard";
import { MasterDrawer } from "./MasterDrawer";
import { Party } from "./Party";
import { rollOnTable, type RollRequest } from "./roll";
import { SceneBackdrop } from "./SceneBackdrop";
import { useCaptions } from "./useCaptions";
import { Weather } from "./Weather";
import styles from "./palco.module.sass";

/**
 * O Palco, a Mesa 1.0. A cena ocupa a tela inteira e o resto aparece só quando é preciso:
 *
 *   ┌ rostos do grupo (ou a iniciativa) ─────────────── nome da cena · voz · chat · sair ┐
 *   │ ferramentas                                                                        │
 *   │ do mapa              mapa da cena, ou a imagem da cena passeando                    │
 *   │                      + clima + vinheta + dados 3D                                   │
 *   │                              legendas (falas, rolagens, narração)                   │
 *   └ cartão do personagem ─────────── dock: dados · chat · ficha · mestre ───────────────┘
 *
 * Este arquivo só junta as peças e guarda o estado da tela (o que está aberto, quem age). Cada peça mora no seu
 * arquivo: Party (rostos), SceneBackdrop (cena sem mapa), Weather (clima), useCaptions (legendas e dados 3D),
 * MasterDrawer (gaveta do mestre), roll.ts (rolar na mesa). O mapa, o cartão do personagem, a iniciativa e o
 * chat são os mesmos da Mesa beta.
 */
export function PalcoRoom(props: MesaProps) {
  const { spaceId, campaign, session, me, isMaster, canPlay, members, profiles, characters, ingame, outgame, model } = props;
  const router = useRouter();
  const voice = useVoice();
  const dice = useRef<DiceStageHandle>(null);

  // A tela inteira: sem as barras do app enquanto o Palco está aberto.
  const shell = useShell();
  useEffect(() => {
    shell.setImmersive(true);
    return () => shell.setImmersive(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir e fechar o Palco
  }, []);

  // ---- O que está aberto na tela -------------------------------------------------------------------------------
  const [chatOpen, setChatOpen] = useState(false);
  const [chatTab, setChatTab] = useState("ingame");
  const [drawer, setDrawer] = useState(false);
  const [diceOpen, setDiceOpen] = useState(false);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [handoutOpen, setHandoutOpen] = useState(false);
  const [tokenModal, setTokenModal] = useState<{ token: MapToken | null; at: { x: number; y: number } | null } | null>(null);
  const [notesFor, setNotesFor] = useState<MapToken | null>(null);
  const [zoomHost, setZoomHost] = useState<HTMLElement | null>(null);

  // ---- A campanha ao vivo: pausa, clima, sessão ----------------------------------------------------------------
  const live = useCampaignLive(campaign);
  const xCard = useXCard(campaign.id);
  const handoutPopup = useHandoutPopup(campaign.id, !isMaster);

  // ---- O mapa: o mestre vê a cena que está preparando; os jogadores, a mostrada -------------------------------
  const map = useMapData(campaign.id, props.map, isMaster);
  const [viewId, setViewId] = useState<string | null>(campaign.map_scene_id);
  const [lastActive, setLastActive] = useState(map.data.activeId);
  if (lastActive !== map.data.activeId) {
    setLastActive(map.data.activeId);
    // O mestre estava vendo a cena mostrada: acompanha a troca.
    if (viewId === lastActive) setViewId(map.data.activeId);
  }
  const scene = map.data.scenes.find((s) => s.id === (isMaster ? viewId : map.data.activeId)) ?? null;
  const preparing = isMaster && scene && scene.id !== map.data.activeId;
  const [gridPreview, setGridPreview] = useState<GridSpec | null>(null);
  const [editTiles, setEditTiles] = useState(false);
  const grid: GridSpec = gridPreview ?? { cell: scene?.grid_cell ?? null, x: 0, y: 0, show: scene?.grid_show ?? true };
  const folder = `${spaceId}/personagens/${me.id}`;

  // ---- Combate -------------------------------------------------------------------------------------------------
  const combat = useCombats(campaign.id);
  const activeCombat = combat.combats.find((c) => c.scene_id === (scene?.id ?? null)) ?? combat.combats.find((c) => c.scene_id === null) ?? null;
  const currentCombatant = activeCombat ? (ordered(combat.combatants.filter((c) => c.combat_id === activeCombat.id))[activeCombat.turn] ?? null) : null;

  // ---- Quem joga e quem age ------------------------------------------------------------------------------------
  const myCharacters = characters.filter((c) => c.kind === "pc" && c.owner_id === me.id);
  const myCharacter = myCharacters[0] ?? null;
  const party = characters.filter((c) => c.kind === "pc" && !c.sheetHidden);
  const masterIds = useMemo(() => new Set(members.filter((m) => m.role === "mestre").map((m) => m.user_id)), [members]);
  const myTurn = !!currentCombatant?.character_id && myCharacters.some((c) => c.id === currentCombatant.character_id);
  // Quem age (o cartão, os dados): o jogador, como o personagem dele; o mestre, como a ficha que tocou no mapa.
  const [actor, setActor] = useState<MesaActor>(() => (!isMaster && myCharacter ? { type: "character", id: myCharacter.id } : null));
  const actorCharacter = actor?.type === "character" ? (characters.find((c) => c.id === actor.id) ?? null) : null;
  const actorToken = actor?.type === "token" ? (map.data.tokens.find((t) => t.id === actor.id) ?? null) : null;
  const canAct = (c: Character) => isMaster || c.owner_id === me.id;
  const onSelectToken = useCallback(
    (t: MapToken | null) => {
      // Desmarcar não troca quem age: o mestre segue com a última ficha até escolher outra.
      if (!t || t.kind !== "ficha") return;
      const c = t.character_id ? characters.find((x) => x.id === t.character_id) : undefined;
      if (c && (isMaster || c.owner_id === me.id)) setActor({ type: "character", id: c.id });
      else if (!t.character_id && isMaster) setActor({ type: "token", id: t.id });
    },
    [characters, isMaster, me.id],
  );

  // Quem está com a Mesa aberta (beta ou Palco): os rostos de quem não está ficam apagados.
  const present = useMesaPresence(campaign.id, { userId: me.id, name: me.display_name, avatarUrl: me.avatar_url ?? null, color: me.color });
  const online = useMemo(() => new Set(present.map((p) => p.userId)), [present]);

  // Mesa atual no painel da conta (acima do perfil), enquanto a sessão está aberta.
  useEffect(() => {
    if (session) setCurrentMesa({ spaceId, campaignId: campaign.id, name: campaign.name, session: session.number, color: campaign.color, voiceChannelId: props.voiceChannel?.id ?? null });
  }, [session, spaceId, campaign.id, campaign.name, campaign.color, props.voiceChannel?.id]);

  // ---- Rolar ---------------------------------------------------------------------------------------------------
  /** Rola na mesa. Sem personagem dito, como quem age (o personagem do cartão, ou o token avulso do mestre). */
  const roll = (r: RollRequest) => {
    if (!ingame || !canPlay) return Promise.resolve(null);
    const who: Partial<RollRequest> =
      r.characterId !== undefined || r.as
        ? {}
        : actorCharacter
          ? { characterId: actorCharacter.id }
          : actorToken
            ? { as: { name: actorToken.label, color: actorToken.color } }
            : { characterId: isMaster ? null : (myCharacter?.id ?? null) };
    return rollOnTable(ingame.channel.id, { ...r, ...who });
  };

  // ---- Legendas: falas e rolagens do Ingame (com o chat fechado), narração do mestre (sempre) -----------------
  const authors = useMemo(() => profiles as Record<string, ChatAuthor>, [profiles]);
  const captions = useCaptions({
    channelId: ingame?.channel.id,
    authors,
    characters,
    masterIds,
    fallbackColor: campaign.color,
    dice,
    paused: chatOpen && chatTab === "ingame",
  });

  // ---- Atalhos: C chat, D dados, F ficha, M gaveta do mestre ---------------------------------------------------
  useHotkey("c", () => setChatOpen((o) => !o));
  useHotkey("d", () => canPlay && ingame && setDiceOpen(true));
  useHotkey("f", () => setSheetId(actorCharacter?.id ?? myCharacter?.id ?? null));
  useHotkey("m", () => isMaster && setDrawer((d) => !d), isMaster);

  const leave = () => {
    setCurrentMesa(null);
    router.push(appSpaceHref(spaceId));
  };

  const sheetCharacter = characters.find((c) => c.id === sheetId) ?? null;
  const inThisVoice = !!props.voiceChannel && voice.current?.id === props.voiceChannel.id;
  const sceneName = scene?.name ?? campaign.scene_name ?? campaign.name;

  return (
    // data-theme="dark": o Palco é sempre escuro (vidro sobre a cena), mesmo com o app no tema claro. Os painéis
    // reaproveitados da beta (chat, cenas, cartão) leem as cores do tema e ficam certos aqui dentro.
    <div className={styles.palco} data-theme="dark" data-chat={chatOpen || undefined} style={playerColorStyle(campaign.color)}>
      {/* ---- O palco: mapa ou imagem, clima, vinheta e dados ---- */}
      <div className={styles.stage}>
        {scene ? (
          <MapBoard
            api={map}
            scene={scene}
            grid={grid}
            characters={characters}
            meId={me.id}
            myName={isMaster ? "Narrador" : (myCharacter?.name ?? me.display_name ?? "")}
            myColor={isMaster ? campaign.color : (myCharacter?.color ?? me.color ?? campaign.color)}
            isMaster={isMaster}
            canDraw={canPlay}
            uploadFolder={folder}
            onOpenSheet={setSheetId}
            onPinSheet={setSheetId}
            onSelectToken={onSelectToken}
            onRollAs={canPlay && ingame ? (c) => void roll({ formula: `1d${campaign.default_die ?? 20}`, characterId: c.id }) : undefined}
            onEditToken={(t) => setTokenModal({ token: t, at: null })}
            onNotes={setNotesFor}
            onAddHere={(x, y) => setTokenModal({ token: null, at: { x, y } })}
            zoomHost={zoomHost}
            editTiles={isMaster && editTiles}
            onEditTiles={isMaster ? () => (setDrawer(true), setEditTiles(true)) : undefined}
            activeTokenId={currentCombatant?.token_id ?? null}
          />
        ) : (
          <SceneBackdrop url={campaign.scene_url} name={sceneName} subtitle={session ? `Sessão ${session.number}${session.title ? ` · ${session.title}` : ""}` : null} />
        )}
        <Weather kind={live.weather} />
        <div className={styles.vignette} aria-hidden="true" />
      </div>
      <DiceStage ref={dice} campaignId={campaign.id} meId={me.id} />

      {/* ---- No alto, à esquerda: o grupo; em combate, a iniciativa (no centro) ---- */}
      <div className={styles.topLeft}>
        {!activeCombat && (
          <Party
            characters={party}
            online={online}
            activeId={actorCharacter?.id ?? null}
            onPick={(c) => (canAct(c) ? setActor({ type: "character", id: c.id }) : setSheetId(c.id))}
          />
        )}
      </div>
      {activeCombat && (
        <InitiativeBar
          combat={activeCombat}
          combatants={combat.combatants}
          isMaster={isMaster}
          myCharacterIds={new Set(myCharacters.map((c) => c.id))}
          rollFor={(c) =>
            roll({
              formula: `1d${campaign.default_die ?? 20}`,
              label: `Iniciativa: ${c.label}`,
              characterId: c.character_id && (isMaster || myCharacters.some((m) => m.id === c.character_id)) ? c.character_id : null,
              hidden: isMaster && c.hidden,
              as: isMaster && !c.character_id ? { name: c.label, color: c.color } : undefined,
            })
          }
          onChange={() => void combat.reload()}
          tokens={map.data.tokens}
          characters={characters}
        />
      )}
      {myTurn && <div className={styles.yourTurn}>Sua vez</div>}

      {/* ---- No alto, à direita: onde estamos, voz, segurança, chat, sair ---- */}
      <div className={styles.topRight}>
        <span className={styles.sceneName}>{sceneName}</span>
        {voice.enabled && props.voiceChannel && (
          <IconButton
            className={styles.glassBtn}
            icon={inThisVoice ? (voice.muted ? "micOff" : "mic") : "mic"}
            label={inThisVoice ? (voice.muted ? "Ativar microfone" : "Mutar microfone") : "Entrar na voz"}
            aria-pressed={inThisVoice && !voice.muted}
            onClick={() =>
              inThisVoice ? voice.setMuted(!voice.muted) : voice.requestJoin({ id: props.voiceChannel!.id, name: props.voiceChannel!.name, spaceId })
            }
          />
        )}
        <SafetyButton campaignId={campaign.id} isMaster={isMaster} onTapX={xCard.tap} />
        <Link className={styles.chipLink} href={`/c/${spaceId}/k/${campaign.id}`} title="Voltar para a Mesa de antes (beta)">
          Mesa beta
        </Link>
        <IconButton className={styles.glassBtn} icon="doorOpen" label="Sair da Mesa" onClick={leave} />
      </div>

      {/* ---- Ferramentas do mapa (mover, apontar, medir, desenhar, zoom): o MapBoard desenha aqui dentro ---- */}
      {scene && <div ref={setZoomHost} className={cx(styles.glass, styles.tools)} role="toolbar" aria-label="Ferramentas do mapa" aria-orientation="vertical" />}

      {preparing && (
        <div className={cx(styles.glass, styles.notice)} role="status">
          <span>
            Preparando <strong>{scene.name}</strong>: os jogadores não veem.
          </span>
          <button type="button" className={styles.noticeAction} onClick={() => void map.rpc("show_map_scene", { p_campaign: campaign.id, p_scene: scene.id })}>
            Mostrar para todos
          </button>
          <button type="button" className={styles.noticeGhost} onClick={() => setViewId(map.data.activeId)}>
            {map.data.activeId ? "Voltar à cena mostrada" : "Fechar"}
          </button>
        </div>
      )}

      {/* ---- Legendas ---- */}
      <div className={styles.captions} aria-live="polite">
        {captions.map((c) =>
          c.kind === "narracao" ? (
            <p key={c.id} className={styles.narration}>
              <EmojiText text={c.text} />
            </p>
          ) : (
            <p key={c.id} className={styles.caption} data-kind={c.kind}>
              <b style={{ color: c.color }}>{c.name}</b> <EmojiText text={c.text} />
            </p>
          ),
        )}
      </div>

      {/* ---- Embaixo, à esquerda: o cartão de quem age (vida, recursos, rolagens rápidas): HeroCard ---- */}
      {(isMaster || myCharacters.length > 0) && (
        <div className={styles.hud}>
          <HeroCard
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
            onRoll={(r) => void roll({ formula: r.formula, label: r.label, faixas: "faixas" in r ? r.faixas : undefined })}
            onOpenSheet={setSheetId}
          />
        </div>
      )}

      {/* ---- Embaixo, no centro: o dock ---- */}
      <div className={styles.dockWrap}>
        <div className={cx(styles.glass, styles.dock)} role="toolbar" aria-label="Mesa">
          {canPlay && ingame && (
            <Popover.Root open={diceOpen} onOpenChange={setDiceOpen}>
              <Popover.Trigger
                render={
                  <button type="button" className={cx(styles.dockBtn, styles.dockDice)} aria-label="Rolar dados (D)" title="Rolar dados (D)">
                    <Icon name="dice" size={20} />
                  </button>
                }
              />
              <Popover.Popup title="Rolar dados" side="top">
                <DiceTray
                  master={isMaster}
                  note={actorCharacter || actorToken ? `Rola como ${actorCharacter?.name ?? actorToken!.label}.` : isMaster ? "Rola como o Narrador." : myCharacter ? `Rola como ${myCharacter.name}.` : null}
                  onRoll={(formula, hidden) => {
                    setDiceOpen(false);
                    void roll({ formula, hidden, label: hidden ? "Rolagem oculta" : undefined });
                  }}
                />
              </Popover.Popup>
            </Popover.Root>
          )}
          <button type="button" className={styles.dockBtn} aria-pressed={chatOpen} onClick={() => setChatOpen((o) => !o)} aria-label="Chat (C)" title="Chat (C)">
            <Icon name="chat" size={18} />
          </button>
          {(actorCharacter ?? myCharacter) && (
            <button type="button" className={styles.dockBtn} onClick={() => setSheetId((actorCharacter ?? myCharacter)!.id)} aria-label="Ficha (F)" title="Ficha (F)">
              <Icon name="sheet" size={18} />
            </button>
          )}
          {isMaster && (
            <>
              <span className={styles.dockSep} />
              <button type="button" className={styles.dockBtn} aria-pressed={drawer} onClick={() => setDrawer((d) => !d)} aria-label="Gaveta do mestre (M)" title="Gaveta do mestre (M)">
                <Icon name="crown" size={18} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* ---- Gavetas: o mestre à esquerda, o chat à direita ---- */}
      {drawer && isMaster && (
        <MasterDrawer
          spaceId={spaceId}
          campaign={campaign}
          session={session}
          folder={folder}
          api={map}
          scene={scene}
          viewId={viewId}
          setViewId={setViewId}
          characters={characters}
          model={model}
          weather={live.weather}
          onWeather={live.setWeather}
          pause={live.pause}
          onPause={live.setPause}
          onPreviewGrid={setGridPreview}
          onEditTiles={setEditTiles}
          onAddToken={() => setTokenModal({ token: null, at: null })}
          onEditToken={(t) => setTokenModal({ token: t, at: null })}
          onHandout={() => setHandoutOpen(true)}
          onCombat={() => void combat.reload()}
          onClose={() => (setDrawer(false), setEditTiles(false))}
        />
      )}
      {chatOpen && (
        <aside className={cx(styles.glass, styles.drawer, styles.drawerRight)} aria-label="Chat da campanha">
          <Tabs.Root className={styles.drawerTabs} value={chatTab} onValueChange={(v) => setChatTab(String(v))}>
            <div className={styles.drawerHead}>
              <Tabs.List>
                <Tabs.Tab value="ingame">Ingame</Tabs.Tab>
                <Tabs.Tab value="outgame">Outgame</Tabs.Tab>
              </Tabs.List>
              <IconButton icon="close" variant="ghost" label="Fechar o chat" onClick={() => setChatOpen(false)} />
            </div>
            {(["ingame", "outgame"] as const).map((mode) => {
              const data = mode === "ingame" ? ingame : outgame;
              return (
                <Tabs.Panel key={mode} value={mode} className={styles.chatPanel}>
                  {data && <PalcoChat data={data} mode={mode} props={props} authors={authors} onRoll={(f, label) => void roll({ formula: f, label })} />}
                </Tabs.Panel>
              );
            })}
          </Tabs.Root>
        </aside>
      )}

      {/* ---- Avisos por cima de tudo ---- */}
      <PauseBanner campaignId={campaign.id} pause={live.pause} isMaster={isMaster} onChange={live.setPause} />
      {xCard.shown && <XCardNotice onClose={xCard.dismiss} />}

      {/* ---- Janelas ---- */}
      <Sheet open={!!sheetCharacter} onOpenChange={(o) => !o && setSheetId(null)} title={sheetCharacter?.name ?? "Ficha"} resizeKey="palco">
        {sheetCharacter && (
          <CharacterSheet
            key={sheetCharacter.id}
            character={sheetCharacter}
            spaceId={spaceId}
            campaignId={campaign.id}
            meId={me.id}
            canEdit={canAct(sheetCharacter)}
            isMaster={isMaster}
            ownerName={sheetCharacter.owner_id ? (profiles[sheetCharacter.owner_id]?.display_name ?? null) : null}
            mesaChannelId={ingame?.channel.id ?? null}
            model={model}
            automation={campaign.sheet_automation ?? true}
            compact
          />
        )}
      </Sheet>
      {isMaster && (
        <HandoutComposer
          campaignId={campaign.id}
          folder={folder}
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
      {scene && isMaster && (
        <>
          <TokenModal api={map} scene={scene} folder={folder} token={tokenModal?.token ?? null} at={tokenModal?.at ?? null} open={!!tokenModal} onOpenChange={(o) => !o && setTokenModal(null)} />
          <NotesModal api={map} token={notesFor} open={!!notesFor} onOpenChange={(o) => !o && setNotesFor(null)} />
        </>
      )}
    </div>
  );
}

/**
 * Um chat do Palco (Ingame ou Outgame). Entende /r (rolar, como quem age) e /ajuda; o /add da beta ainda não
 * chegou aqui: vida e recursos mudam pelo cartão do personagem.
 */
function PalcoChat({
  data,
  mode,
  props,
  authors,
  onRoll,
}: {
  data: MesaChat;
  mode: "ingame" | "outgame";
  props: MesaProps;
  authors: Record<string, ChatAuthor>;
  onRoll: (formula: string, label?: string) => void;
}) {
  const onCommand = async (text: string): Promise<boolean | null> => {
    const cmd = parseCommand(text);
    if (!cmd) return null;
    if (cmd.kind === "error") return (toast.error(cmd.message), false);
    if (cmd.kind === "help") return (toast.info("Comandos do Palco", COMMAND_HELP.filter(([c]) => !c.startsWith("/add")).map(([c, d]) => `${c}: ${d}`).join(" · ")), false);
    if (cmd.kind === "roll") {
      if (!props.canPlay || !props.ingame) return (toast.error("Você não pode rolar nesta Mesa."), false);
      onRoll(cmd.formula, cmd.label);
      return true;
    }
    toast.info("O /add ainda não chegou ao Palco.", "Mude vida e recursos pelo cartão do personagem, ou use a Mesa beta.");
    return false;
  };
  return (
    <ChatRoom
      source={{ type: "channel", id: data.channel.id, spaceId: props.spaceId, name: mode === "ingame" ? "Ingame" : "Outgame", topic: data.channel.topic }}
      me={props.me}
      authors={authors}
      initialMessages={data.messages}
      initialReactions={data.reactions}
      stickers={props.stickers}
      canSend={data.canSend}
      canManage={data.canManage}
      readOnlyReason="Quem está assistindo não escreve na mesa."
      intro={{
        title: mode === "ingame" ? "Ingame" : "Outgame",
        text: mode === "ingame" ? "Aqui falam os personagens. O mestre escrevendo sem personagem vira narração no palco." : "Conversa entre jogadores, fora do personagem.",
      }}
      rollAs={mode === "ingame" ? props.rollAs : undefined}
      onCommand={onCommand}
    />
  );
}
