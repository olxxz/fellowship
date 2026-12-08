"use client";

import { Button, IconButton, Tabs, cx, toast } from "@fellowship/ui";
import type { Campaign, CampaignSession, Character, MapScene, MapToken, SceneWeather } from "@fellowship/db";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { SessionButton } from "@/components/campaign/mesa/MesaRoom";
import type { GridSpec } from "@/components/campaign/mesa/map/MapBoard";
import { SceneSettingsPanel, ScenesPanel, TokensPanel } from "@/components/campaign/mesa/map/MapPanels";
import type { MapApi } from "@/components/campaign/mesa/map/useMapData";
import { PauseButton } from "@/components/campaign/mesa/Pause";
import type { MesaPause } from "@/components/campaign/mesa/useCampaignLive";
import { setSceneAction } from "@/lib/app/campaign-actions";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";
import { WEATHERS } from "./Weather";
import styles from "./palco.module.sass";

type Tab = "cenas" | "mapa" | "ambiente" | "sessao";

/**
 * A gaveta do mestre, à esquerda: tudo o que só o mestre faz, em quatro abas.
 * - Cenas: as cenas do mapa (criar, importar Dungeondraft/UVTT, mostrar, tirar o mapa do palco).
 * - Mapa: a cena aberta (imagens, grade, paredes) e as fichas para pôr nela.
 * - Ambiente: o clima por cima de tudo e a imagem da cena quando não há mapa.
 * - Sessão: abrir e encerrar, pausa, combate e handout.
 * Os painéis são os mesmos da Mesa beta (MapPanels): mudar lá muda aqui.
 */
export function MasterDrawer(props: {
  spaceId: string;
  campaign: Campaign;
  session: CampaignSession | null;
  folder: string;
  api: MapApi;
  scene: MapScene | null;
  viewId: string | null;
  setViewId: (id: string | null) => void;
  characters: Character[];
  model: SheetModel;
  weather: SceneWeather;
  onWeather: (w: SceneWeather) => void;
  pause: MesaPause | null;
  onPause: (p: MesaPause | null) => void;
  onPreviewGrid: (g: GridSpec | null) => void;
  onEditTiles: (on: boolean) => void;
  onAddToken: () => void;
  onEditToken: (t: MapToken) => void;
  onHandout: () => void;
  onCombat: () => void;
  onClose: () => void;
}) {
  const { spaceId, campaign, scene, api } = props;
  const [tab, setTab] = useState<Tab>("cenas");

  return (
    <aside className={cx(styles.glass, styles.drawer, styles.drawerLeft)} aria-label="Gaveta do mestre">
      <header className={styles.drawerHead}>
        <strong>Mestre</strong>
        <IconButton icon="close" variant="ghost" label="Fechar a gaveta" onClick={props.onClose} />
      </header>
      <Tabs.Root
        className={styles.drawerTabs}
        value={tab}
        onValueChange={(v) => {
          const next = String(v) as Tab;
          setTab(next);
          // Na aba Mapa, as imagens do mapa podem ser arrastadas (como no "Ajustar cena" da beta).
          props.onEditTiles(next === "mapa");
        }}
      >
        <Tabs.List>
          <Tabs.Tab value="cenas">Cenas</Tabs.Tab>
          <Tabs.Tab value="mapa" disabled={!scene}>
            Mapa
          </Tabs.Tab>
          <Tabs.Tab value="ambiente">Ambiente</Tabs.Tab>
          <Tabs.Tab value="sessao">Sessão</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="cenas" className={styles.drawerPanel}>
          <ScenesPanel api={api} campaignId={campaign.id} viewId={props.viewId} setViewId={props.setViewId} folder={props.folder} />
        </Tabs.Panel>
        <Tabs.Panel value="mapa" className={styles.drawerPanel}>
          {scene && (
            <>
              <SceneSettingsPanel key={scene.id} api={api} scene={scene} folder={props.folder} onPreview={props.onPreviewGrid} />
              <div className={styles.drawerSep} />
              <TokensPanel api={api} scene={scene} onAdd={props.onAddToken} onEdit={props.onEditToken} campaignId={campaign.id} characters={props.characters} model={props.model} />
            </>
          )}
        </Tabs.Panel>
        <Tabs.Panel value="ambiente" className={styles.drawerPanel}>
          <WeatherPicker campaignId={campaign.id} value={props.weather} onChange={props.onWeather} />
          <div className={styles.drawerSep} />
          <BackdropForm spaceId={spaceId} campaign={campaign} folder={props.folder} />
        </Tabs.Panel>
        <Tabs.Panel value="sessao" className={styles.drawerPanel}>
          <div className={styles.drawerRow}>
            <SessionButton spaceId={spaceId} campaign={campaign} session={props.session} side="bottom" />
            <PauseButton campaignId={campaign.id} pause={props.pause} onChange={props.onPause} />
          </div>
          <div className={styles.drawerSep} />
          <p className={styles.drawerTitle}>Combate</p>
          <p className={styles.drawerHint}>A iniciativa aparece no alto, no lugar dos rostos. N passa o turno, Shift+N volta.</p>
          <div className={styles.drawerRow}>
            {scene && <CombatButton campaignId={campaign.id} sceneId={scene.id} label="Nesta cena" onDone={props.onCombat} primary />}
            <CombatButton campaignId={campaign.id} sceneId={null} label="Conjunto (várias cenas)" onDone={props.onCombat} />
          </div>
          <div className={styles.drawerSep} />
          <Button icon="eye" onClick={props.onHandout}>
            Mostrar handout
          </Button>
        </Tabs.Panel>
      </Tabs.Root>
    </aside>
  );
}

/** O clima, para todos na hora. Troca na tela do mestre antes da resposta (e volta se o banco recusar). */
function WeatherPicker({ campaignId, value, onChange }: { campaignId: string; value: SceneWeather; onChange: (w: SceneWeather) => void }) {
  return (
    <>
      <p className={styles.drawerTitle}>Clima</p>
      <div className={styles.chips} role="radiogroup" aria-label="Clima da cena">
        {WEATHERS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={value === w.id}
            className={styles.chip}
            onClick={async () => {
              const before = value;
              onChange(w.id);
              const { error } = await getBrowserClient().rpc("set_scene_weather", { p_campaign: campaignId, p_weather: w.id });
              if (error) {
                onChange(before);
                toast.error("Não foi possível mudar o clima.", error.message);
              }
            }}
          >
            {w.label}
          </button>
        ))}
      </div>
    </>
  );
}

/** A cena sem mapa: onde estão e a imagem que passeia no palco. */
function BackdropForm({ spaceId, campaign, folder }: { spaceId: string; campaign: Campaign; folder: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(campaign.scene_name ?? "");
  const [url, setUrl] = useState(campaign.scene_url ?? "");
  return (
    <form
      className={styles.drawerForm}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await setSceneAction(spaceId, campaign.id, name, url);
          if (r.error) return void toast.error(r.error);
          toast.success("Cena atualizada");
          router.refresh();
        });
      }}
    >
      <p className={styles.drawerTitle}>Cena sem mapa</p>
      <p className={styles.drawerHint}>Aparece quando nenhum mapa está no palco (Cenas → Tirar o mapa do palco).</p>
      <input className={styles.input} value={name} maxLength={80} placeholder="Onde estão (ex.: A taverna do Corvo)" aria-label="Onde estão" onChange={(e) => setName(e.target.value)} />
      <ImageUploadField
        label="Imagem da cena"
        name="scene"
        value={url}
        onChange={setUrl}
        shape="scene"
        bucket="cenarios"
        folder={folder}
        help="Paisagem larga funciona melhor: ela desliza devagar de um lado para o outro."
        preview={(src) =>
          src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="" className={styles.preview} />
          ) : null
        }
      />
      <Button type="submit" variant="primary" loading={pending} loadingLabel="Salvando…">
        Salvar cena
      </Button>
    </form>
  );
}

function CombatButton({ campaignId, sceneId, label, onDone, primary }: { campaignId: string; sceneId: string | null; label: string; onDone: () => void; primary?: boolean }) {
  return (
    <Button
      variant={primary ? "mesa" : "secondary"}
      icon="sword"
      onClick={async () => {
        const { error } = await getBrowserClient().rpc("start_combat", { p_campaign: campaignId, p_scene: sceneId });
        if (error) return void toast.error(error.message);
        toast.success("Combate começou", sceneId ? "Quem está na cena entrou. Rolem a iniciativa." : "Ponha os combatentes pela barra de iniciativa.");
        onDone();
      }}
    >
      {label}
    </Button>
  );
}
