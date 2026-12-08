"use client";

import { detectGrid } from "@fellowship/core";
import type { Character, CompendiumEntry, MapFloor, MapScene, MapToken, TokenHpVisibility, TokenPreset } from "@fellowship/db";
import { useRouter } from "next/navigation";
import { createNpc } from "@/lib/npc";
import type { SheetModel } from "@/lib/sheets/template";
import { getBrowserClient } from "@/lib/supabase/client";
import { Button, ColorPicker, Icon, IconButton, Modal, Popover, cx, toast, type IconName } from "@fellowship/ui";
import { TOKEN_SYMBOL_GROUPS } from "@/lib/symbols";
import { TokenFace } from "./TokenFace";
import { HP_VISIBILITY } from "./TokenHp";
import { useEffect, useRef, useState } from "react";
import { prepareImage, prepareMapImage, prepareObjectImage, uploadPublic } from "@/lib/upload";
import { ImportMaps } from "./ImportMaps";
import type { GridSpec } from "./MapBoard";
import { addPreset, mapCenter } from "./MapBoard";
import type { MapApi } from "./useMapData";
import boardStyles from "./MapBoard.module.sass";
import styles from "./MapPanels.module.sass";

/** Botão que escolhe uma imagem, prepara e sobe; devolve o endereço. */
function ImagePick({
  label,
  folder,
  kind,
  onDone,
  variant = "secondary",
}: {
  label: string;
  folder: string;
  kind: "map" | "token" | "object";
  onDone: (url: string) => void;
  variant?: "secondary" | "primary";
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            const blob = kind === "map" ? await prepareMapImage(file) : kind === "object" ? await prepareObjectImage(file) : await prepareImage(file, "square");
            onDone(await uploadPublic("cenarios", folder, kind === "map" ? "mapa" : kind === "object" ? "objeto" : "ficha", blob));
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button variant={variant} icon="gallery" loading={busy} loadingLabel="Enviando…" onClick={() => input.current?.click()}>
        {label}
      </Button>
    </>
  );
}

// Cenas -------------------------------------------------------------------------------------------------------

export function ScenesPanel({ api, campaignId, viewId, setViewId, folder }: { api: MapApi; campaignId: string; viewId: string | null; setViewId: (id: string | null) => void; folder: string }) {
  const { data, rpc } = api;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const firstTile = (sceneId: string) => data.tokens.find((t) => t.scene_id === sceneId && t.kind === "mapa")?.image_url ?? null;

  async function create(url: string | null) {
    setBusy(true);
    const r = await rpc<string>("create_map_scene", {
      p_campaign: campaignId,
      p_name: name || "Nova cena",
      p_url: url,
    });
    setBusy(false);
    if ("data" in r && r.data) {
      setName("");
      setViewId(r.data);
      toast.success("Cena criada", "Só você vê até clicar em Mostrar para todos.");
    }
  }

  return (
    <div className={styles.panel}>
      {data.scenes.length === 0 && <p className={styles.help}>Crie uma cena com a imagem do mapa. Você prepara sem os jogadores verem e mostra quando quiser.</p>}
      <ul className={styles.list}>
        {data.scenes.map((s) => {
          const shown = s.id === data.activeId;
          const viewing = s.id === viewId;
          return (
            <li key={s.id} className={cx(styles.scene, viewing && styles.viewing)}>
              <button type="button" className={styles.sceneMain} onClick={() => setViewId(s.id)} aria-pressed={viewing}>
                {firstTile(s.id) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={firstTile(s.id)!} alt="" className={styles.thumb} />
                ) : (
                  <span className={styles.thumb} />
                )}
                <span className={styles.sceneText}>
                  <span className={styles.sceneName}>{s.name}</span>
                  <span className={styles.sceneSub}>{shown ? "Os jogadores estão vendo" : viewing ? "Você está preparando" : "Escondida"}</span>
                </span>
                {shown && <span className={styles.badge}>Ao vivo</span>}
              </button>
              <span className={styles.rowActions}>
                {!shown && (
                  <IconButton
                    icon="eye"
                    variant="ghost"
                    label={`Mostrar ${s.name} para todos`}
                    onClick={() =>
                      void rpc("show_map_scene", {
                        p_campaign: campaignId,
                        p_scene: s.id,
                      }).then((r) => !("error" in r) && setViewId(s.id))
                    }
                  />
                )}
                {confirm === s.id ? (
                  <Button variant="danger" onClick={() => void rpc("delete_map_scene", { p_scene: s.id }).then(() => (setConfirm(null), viewId === s.id && setViewId(null)))}>
                    Apagar?
                  </Button>
                ) : (
                  <IconButton icon="trash" variant="ghost" className={styles.dangerGhost} label={`Apagar a cena ${s.name}`} onClick={() => setConfirm(s.id)} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {data.activeId && (
        <Button
          icon="close"
          variant="ghost"
          onClick={() =>
            void rpc("show_map_scene", {
              p_campaign: campaignId,
              p_scene: null,
            }).then(() => setViewId(null))
          }
        >
          Tirar o mapa do palco
        </Button>
      )}
      <div className={styles.sep} />
      <p className={styles.title}>Nova cena</p>
      <input className={styles.input} value={name} maxLength={60} placeholder="Castelo, Cripta, Floresta…" aria-label="Nome da nova cena" onChange={(e) => setName(e.target.value)} />
      <div className={styles.row}>
        <ImagePick label="Com imagem" folder={folder} kind="map" variant="primary" onDone={(url) => void create(url)} />
        <Button loading={busy} onClick={() => void create(null)}>
          Em branco
        </Button>
      </div>
      <div className={styles.sep} />
      <p className={styles.title}>Importar</p>
      <p className={styles.help}>Mapas do Dungeondraft, Dungeon Alchemist e outros (Universal VTT: .dd2vtt, .uvtt) entram com a grade, as paredes, as portas e as luzes. Imagens também: várias de uma vez, uma cena para cada.</p>
      <ImportMaps api={api} campaignId={campaignId} folder={folder} onImported={setViewId} />
    </div>
  );
}

const FLOORS: Array<[MapFloor, string]> = [
  ["lajota", "Lajota"],
  ["pedra", "Pedra"],
  ["masmorra", "Masmorra"],
  ["madeira", "Madeira"],
  ["grama", "Grama"],
  ["terra", "Terra"],
  ["areia", "Areia"],
  ["neve", "Neve"],
  ["agua", "Água"],
];

// Ajustar a cena: nome, chão, grade e as imagens do mapa (peças) ---------------------------------------------

/**
 * A cena é uma tela sem limite: tem quantas imagens de mapa quiser (lado a lado, uma cidade inteira), cada uma
 * com largura em quadrados. "Achar a grade" lê a grade desenhada na imagem e ajusta a largura e a posição para os
 * quadrados dela caírem nos quadrados da Mesa. Com este painel aberto, dá para arrastar as imagens no mapa.
 */
export function SceneSettingsPanel({ api, scene, folder, onPreview }: { api: MapApi; scene: MapScene; folder: string; onPreview: (g: GridSpec | null) => void }) {
  const [name, setName] = useState(scene.name);
  const [g, setG] = useState<GridSpec>({ cell: scene.grid_cell, x: 0, y: 0, show: scene.grid_show });
  const [saving, setSaving] = useState(false);
  const tiles = api.data.tokens.filter((t) => t.scene_id === scene.id && t.kind === "mapa");
  const walls = api.data.walls.filter((w) => w.scene_id === scene.id).length;
  const lights = api.data.lights.filter((l) => l.scene_id === scene.id).length;

  useEffect(() => {
    onPreview(g);
  }, [g, onPreview]);
  useEffect(() => () => onPreview(null), [onPreview]);

  async function save() {
    setSaving(true);
    await api.rpc("update_map_scene", { p_scene: scene.id, p_name: name, p_url: null, p_grid_cell: g.cell ? 1 : null, p_grid_x: 0, p_grid_y: 0, p_grid_show: g.show });
    setSaving(false);
    toast.success("Cena salva");
  }

  async function addImage(url: string) {
    // Nova imagem ao lado direito da última (ou no centro da vista, se não há nenhuma).
    const last = tiles[tiles.length - 1];
    const c = mapCenter();
    await api.rpc("add_map_token", {
      p_scene: scene.id,
      p_label: "Mapa",
      p_color: "#9b9ba5",
      p_image: url,
      p_kind: "mapa",
      p_size: 1,
      p_x: last ? last.x + (last.w ?? 20) : Math.round(c.x - 10),
      p_y: last ? last.y : Math.round(c.y - 6),
      p_hidden: false,
      p_icon: null,
      p_w: 20,
    });
  }

  return (
    <div className={styles.panel}>
      <input className={styles.input} value={name} maxLength={60} aria-label="Nome da cena" onChange={(e) => setName(e.target.value)} />
      <div className={styles.field}>
        <span>Imagens do mapa ({tiles.length})</span>
        <p className={styles.help}>Com este painel aberto, arraste as imagens no mapa para montar a cena (Alt solta livre).</p>
        <ul className={styles.list}>
          {tiles.map((t, i) => (
            <TileRow key={t.id} api={api} tile={t} index={i} />
          ))}
        </ul>
        <ImagePick label={tiles.length ? "Adicionar outra imagem" : "Pôr imagem de mapa"} folder={folder} kind="map" onDone={(url) => void addImage(url)} />
      </div>
      <div className={styles.field}>
        <span>Chão {tiles.length ? "(atrás das imagens)" : "(para improvisar sem imagem)"}</span>
        <div className={styles.floors} role="radiogroup" aria-label="Chão">
          {tiles.length > 0 && (
            <button
              type="button"
              role="radio"
              aria-checked={!scene.floor}
              className={styles.floor}
              title="Sem chão"
              onClick={() => void api.rpc("set_scene_floor", { p_scene: scene.id, p_floor: null })}
            >
              <span className={boardStyles.blank} style={{ background: "transparent", border: "1px dashed var(--border)" }} />
              Nenhum
            </button>
          )}
          {FLOORS.map(([f, label]) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={(scene.floor ?? (tiles.length ? null : "lajota")) === f}
              className={styles.floor}
              title={label}
              onClick={() => void api.rpc("set_scene_floor", { p_scene: scene.id, p_floor: f })}
            >
              <span className={boardStyles.blank} data-floor={f} />
              {label}
            </button>
          ))}
        </div>
      </div>
      {(walls > 0 || lights > 0) && (
        <div className={styles.field}>
          <span>Paredes e luzes do mapa importado</span>
          <p className={styles.help}>
            {walls} {walls === 1 ? "parede ou porta" : "paredes e portas"} e {lights} {lights === 1 ? "luz" : "luzes"}. Com este painel aberto você as vê no mapa (só você) e clica numa porta para abrir ou fechar. Elas vão servir para a visão das fichas.
          </p>
          <Button variant="ghost" onClick={() => void api.call("clear_map_structure", { p_scene: scene.id }).then((r) => !("error" in r) && void api.refresh())}>
            Tirar paredes e luzes
          </Button>
        </div>
      )}
      <div className={styles.sep} />
      <label className={styles.check}>
        <input type="checkbox" role="switch" checked={!!g.cell} onChange={(e) => setG({ ...g, cell: e.target.checked ? 1 : null })} /> Usar grade (as fichas encaixam nos quadrados)
      </label>
      {g.cell && (
        <label className={styles.check}>
          <input type="checkbox" role="switch" checked={g.show} onChange={(e) => setG({ ...g, show: e.target.checked })} /> Desenhar as linhas (desligue se o mapa já tem grade)
        </label>
      )}
      <Button variant="primary" loading={saving} loadingLabel="Salvando…" onClick={() => void save()}>
        Salvar cena
      </Button>
    </div>
  );
}

/** Uma imagem do mapa: largura em quadrados, achar a grade dela, tirar. */
function TileRow({ api, tile, index }: { api: MapApi; tile: MapToken; index: number }) {
  const [w, setW] = useState(String(Number((tile.w ?? 20).toFixed(2))));
  const [detecting, setDetecting] = useState(false);
  const save = (patch: { x?: number; y?: number; w?: number }) =>
    api.rpc("set_map_tile", { p_token: tile.id, p_x: patch.x ?? tile.x, p_y: patch.y ?? tile.y, p_w: patch.w ?? tile.w ?? 20, p_h: tile.h ?? null });

  async function detect() {
    if (!tile.image_url) return;
    setDetecting(true);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise((ok, fail) => {
        img.onload = ok;
        img.onerror = fail;
        img.src = tile.image_url!;
      });
      const scale = Math.min(1, 1400 / img.naturalWidth);
      const cw = Math.round(img.naturalWidth * scale);
      const ch = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, cw, ch);
      const px = ctx.getImageData(0, 0, cw, ch).data;
      const gray = new Float32Array(cw * ch);
      for (let i = 0; i < cw * ch; i++) gray[i] = 0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!;
      const r = detectGrid(gray, cw, ch);
      if (!r || r.confidence < 0.15) return void toast.info("Não achei uma grade nesta imagem.", "Ajuste a largura em quadrados à mão.");
      const cols = cw / r.cell;
      // Os quadrados da imagem caem nos da Mesa: largura = colunas; canto = inteiro menos o deslocamento da grade dela.
      const x = Math.round(tile.x) - r.offsetX;
      const y = Math.round(tile.y) - r.offsetY;
      setW(String(Number(cols.toFixed(2))));
      await save({ x, y, w: cols });
      toast.success("Grade encontrada", `${Math.round(cols)} quadrados de largura. Confira e ajuste se precisar.`);
    } catch {
      toast.error("Não foi possível ler a imagem para achar a grade.");
    } finally {
      setDetecting(false);
    }
  }

  return (
    <li className={styles.tileRow}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {tile.image_url && <img src={tile.image_url} alt="" className={styles.thumb} />}
      <label className={styles.tileWidth}>
        <span>Imagem {index + 1}: largura</span>
        <input
          className={styles.input}
          type="number"
          min={1}
          max={2000}
          step={0.1}
          value={w}
          onChange={(e) => setW(e.target.value)}
          onBlur={() => Number(w) >= 1 && void save({ w: Number(w) })}
          onKeyDown={(e) => e.key === "Enter" && Number(w) >= 1 && void save({ w: Number(w) })}
          aria-label={`Largura da imagem ${index + 1} em quadrados`}
        />
        <span>quadrados</span>
      </label>
      <IconButton icon="grid" variant="ghost" label="Achar a grade desta imagem (alinha os quadrados dela aos da Mesa)" loading={detecting} onClick={() => void detect()} />
      <IconButton icon="trash" variant="ghost" className={styles.dangerGhost} label="Tirar esta imagem do mapa" onClick={() => void api.rpc("remove_map_token", { p_token: tile.id })} />
    </li>
  );
}

// Fichas: pôr, biblioteca e lista -----------------------------------------------------------------------------

export function TokensPanel({
  api,
  scene,
  onAdd,
  onEdit,
  campaignId,
  characters,
  model,
}: {
  api: MapApi;
  scene: MapScene;
  onAdd: () => void;
  onEdit: (t: MapToken) => void;
  campaignId: string;
  characters: Character[];
  model: SheetModel;
}) {
  const { data, rpc } = api;
  const router = useRouter();
  const onScene = new Set(data.tokens.filter((t) => t.scene_id === scene.id && t.character_id).map((t) => t.character_id));
  const offScene = characters.filter((c) => !onScene.has(c.id));
  // Compêndio da campanha: criaturas, personagens e itens para pôr no mapa (ou virar ficha).
  const [entries, setEntries] = useState<CompendiumEntry[]>([]);
  useEffect(() => {
    void getBrowserClient()
      .from("compendium_entries")
      .select("id, number, kind, name, summary, body, image_url, icon, color, data")
      .contains("campaign_ids", [campaignId])
      .in("kind", ["personagem", "criatura", "item", "arma", "armadura", "local"])
      .order("number")
      .then(({ data: rows }) => setEntries((rows ?? []) as unknown as CompendiumEntry[]));
  }, [campaignId]);
  const center = () => mapCenter();
  async function placeEntry(e: CompendiumEntry, withSheet: boolean) {
    const c = center();
    const hp = Number((e.data as { vida?: string }).vida) || null;
    if (withSheet) {
      try {
        const id = await createNpc(campaignId, model, { name: e.name, color: e.color, portrait: e.image_url, notes: [e.summary, e.body].filter(Boolean).join("\n\n"), hp });
        // Ligada à entrada: nome, imagem e cor andam juntos (sem a função no banco ainda, segue sem ligar).
        await getBrowserClient().rpc("link_character_entry", { p_character: id, p_entry: e.id });
        await rpc("add_character_token", { p_scene: scene.id, p_character: id, p_x: c.x, p_y: c.y });
        toast.success(`Ficha de ${e.name} criada`, "Está em Fichas, escondida dos jogadores.");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Não foi possível criar a ficha.");
      }
      return;
    }
    const object = e.kind === "item" || e.kind === "arma" || e.kind === "armadura" || e.kind === "local";
    const r = await api.call<string>("add_map_token", {
      p_scene: scene.id,
      p_label: e.name.slice(0, 40),
      p_color: e.color,
      p_image: e.image_url,
      p_kind: object ? "objeto" : "ficha",
      p_size: 1,
      p_x: c.x,
      p_y: c.y,
      p_hidden: !object,
      p_icon: e.icon,
    });
    if (!("data" in r) || !r.data) return;
    if (hp) await api.call("set_token_notes", { p_token: r.data, p_notes: e.summary, p_hp: hp, p_hp_max: hp });
    await api.refresh();
  }
  const tokens = data.tokens.filter((t) => t.scene_id === scene.id && t.kind !== "mapa");
  return (
    <div className={styles.panel}>
      <div className={styles.row}>
        <Button variant="primary" icon="plus" onClick={onAdd}>
          Nova ficha
        </Button>
        <Button
          icon="users"
          onClick={() =>
            void rpc<number>("add_character_tokens", {
              p_scene: scene.id,
              p_x: mapCenter().x,
              p_y: mapCenter().y,
            }).then((r) => r.data === 0 && toast.info("Todos os personagens já estão nesta cena."))
          }
        >
          Personagens
        </Button>
      </div>
      <p className={styles.help}>Dica: arraste uma imagem do computador para o mapa para criar uma ficha, ou sobre uma ficha para trocar a imagem.</p>
      {offScene.length > 0 && (
        <>
          <p className={styles.title}>Personagens fora da cena</p>
          <ul className={styles.list}>
            {offScene.map((c) => (
              <li key={c.id} className={styles.tokenRow}>
                <span className={styles.miniFace}>
                  <TokenFace look={{ kind: "ficha", label: c.name, color: c.color, image_url: null, icon: null, fill: null, icon_color: null, icon_fill: false }} portrait={c.portrait_url} px={28} />
                </span>
                <span className={styles.tokenName}>
                  {c.name}
                  {c.kind === "npc" && <span className={styles.muted}> · NPC</span>}
                </span>
                <IconButton
                  icon="plus"
                  variant="ghost"
                  label={`Pôr ${c.name} no centro da vista`}
                  onClick={() => void rpc("add_character_token", { p_scene: scene.id, p_character: c.id, p_x: center().x, p_y: center().y })}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {entries.length > 0 && (
        <>
          <p className={styles.title}>Do compêndio da campanha</p>
          <ul className={styles.list}>
            {entries.map((e) => (
              <li key={e.id} className={styles.tokenRow}>
                <span className={styles.miniFace}>
                  <TokenFace
                    look={{
                      kind: e.kind === "personagem" || e.kind === "criatura" ? "ficha" : "objeto",
                      label: e.name,
                      color: e.color,
                      image_url: e.image_url,
                      icon: e.icon,
                      fill: null,
                      icon_color: null,
                      icon_fill: false,
                    }}
                    px={28}
                  />
                </span>
                <span className={styles.tokenName}>
                  {e.name} <span className={styles.muted}>nº{e.number}</span>
                </span>
                <IconButton icon="plus" variant="ghost" label={`Pôr ${e.name} no mapa (token)`} onClick={() => void placeEntry(e, false)} />
                {(e.kind === "personagem" || e.kind === "criatura") && (
                  <IconButton icon="sheet" variant="ghost" label={`Criar a ficha de ${e.name} e pôr no mapa`} onClick={() => void placeEntry(e, true)} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {data.presets.length > 0 && (
        <>
          <p className={styles.title}>Biblioteca</p>
          <ul className={styles.presets}>
            {data.presets.map((p) => (
              <PresetChip key={p.id} preset={p} onAdd={() => void addPreset(api, scene.id, p, mapCenter().x, mapCenter().y)} onDelete={() => void rpc("delete_token_preset", { p_preset: p.id })} />
            ))}
          </ul>
        </>
      )}
      {tokens.length > 0 && (
        <>
          <p className={styles.title}>Nesta cena</p>
          <ul className={styles.list}>
            {tokens.map((t) => (
              <li key={t.id} className={styles.tokenRow}>
                <span className={styles.miniFace}>
                  <TokenFace look={t} px={28} />
                </span>
                <button type="button" className={styles.tokenName} onClick={() => onEdit(t)}>
                  {t.label}
                  {t.kind === "objeto" && <span className={styles.muted}> · objeto</span>}
                </button>
                <IconButton
                  icon={t.hidden ? "eyeOff" : "eye"}
                  variant="ghost"
                  label={t.hidden ? `Mostrar ${t.label} aos jogadores` : `Esconder ${t.label} dos jogadores`}
                  aria-pressed={t.hidden}
                  onClick={() =>
                    void rpc("update_map_token", {
                      p_token: t.id,
                      p_label: t.label,
                      p_color: t.color,
                      p_image: t.image_url,
                      p_size: t.size,
                      p_hidden: !t.hidden,
                      p_icon: t.icon,
                    })
                  }
                />
                <IconButton icon="close" variant="ghost" label={`Tirar ${t.label} do mapa`} onClick={() => void rpc("remove_map_token", { p_token: t.id })} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function PresetChip({ preset, onAdd, onDelete }: { preset: TokenPreset; onAdd: () => void; onDelete: () => void }) {
  return (
    <li className={styles.preset}>
      <button type="button" onClick={onAdd} title={`Pôr ${preset.label} no centro`}>
        <span
          className={styles.dot}
          style={{
            background: preset.color,
            ...(preset.image_url ? { backgroundImage: `url("${preset.image_url}")` } : {}),
          }}
        />
        {preset.label}
      </button>
      <IconButton icon="close" variant="ghost" label={`Apagar ${preset.label} da biblioteca`} onClick={onDelete} />
    </li>
  );
}

// Diálogos ----------------------------------------------------------------------------------------------------

const SIZES = [
  [0.5, "Miúda (½)"],
  [1, "Média (1×1)"],
  [2, "Grande (2×2)"],
  [3, "Enorme (3×3)"],
  [4, "Imensa (4×4)"],
] as const;

/** Um botão com o símbolo atual; ao clicar, abre o painel com todos os símbolos, em grupos. */
function SymbolPicker({ value, initial, onChange }: { value: string | null; initial: string; onChange: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <button type="button" className={styles.symbolButton} aria-label="Escolher símbolo">
            {value ? <Icon name={value as IconName} size={22} /> : <span className={styles.previewInitial}>{initial}</span>}
            <Icon name="chevronDown" size={14} />
          </button>
        }
      />
      <Popover.Popup side="bottom" align="start" title="Símbolo">
        <div className={styles.symbolPanel}>
          <button type="button" className={styles.iconChoice} aria-pressed={!value} title="Inicial do nome" onClick={() => (onChange(null), setOpen(false))}>
            <span className={styles.previewInitial}>{initial}</span>
          </button>
          {TOKEN_SYMBOL_GROUPS.map((g) => (
            <div key={g.name} className={styles.symbolGroup}>
              <p className={styles.title}>{g.name}</p>
              <div className={styles.icons}>
                {g.items.map(([name, title]) => (
                  <button key={name} type="button" className={styles.iconChoice} aria-pressed={value === name} title={title} aria-label={title} onClick={() => (onChange(name), setOpen(false))}>
                    <Icon name={name} size={20} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

type FillMode = "auto" | "cor" | "nenhum";

/** Nova ficha (no centro ou onde o mestre clicou) ou edição de uma existente. */
export function TokenModal({
  api,
  scene,
  folder,
  token,
  at,
  open,
  onOpenChange,
}: {
  api: MapApi;
  scene: MapScene;
  folder: string;
  token: MapToken | null;
  at: { x: number; y: number } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [label, setLabel] = useState("");
  const [color, setColor] = useState("#8a1a1a");
  const [image, setImage] = useState<string | null>(null);
  const [size, setSize] = useState(1);
  const [kind, setKind] = useState<"ficha" | "objeto">("ficha");
  const [hidden, setHidden] = useState(false);
  const [icon, setIcon] = useState<string | null>(null);
  const [fillMode, setFillMode] = useState<FillMode>("auto");
  const [fill, setFill] = useState("#2a2b31");
  const [iconColor, setIconColor] = useState<string | null>(null);
  const [iconFill, setIconFill] = useState(false);
  const [border, setBorder] = useState<"cor" | "fill" | "none">("cor");
  const [hpMax, setHpMax] = useState("");
  const [hpView, setHpView] = useState<TokenHpVisibility | null>(null);
  const [busy, setBusy] = useState(false);

  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setHpView(token?.vida_visivel ?? null);
      setLabel(token?.label ?? "");
      setColor(token?.color ?? "#8a1a1a");
      setImage(token?.image_url ?? null);
      setSize(token?.size ?? 1);
      setKind(token?.kind === "objeto" ? "objeto" : "ficha");
      setHidden(token?.hidden ?? false);
      setIcon(token?.icon ?? null);
      setFillMode(token?.fill === "none" ? "nenhum" : token?.fill ? "cor" : "auto");
      setFill(token?.fill && token.fill !== "none" ? token.fill : "#2a2b31");
      setIconColor(token?.icon_color ?? null);
      setIconFill(token?.icon_fill ?? false);
      setBorder(token?.border ?? "cor");
      setHpMax("");
    }
  }

  const k = token?.kind ?? kind;
  const fillValue = fillMode === "nenhum" ? "none" : fillMode === "cor" ? fill : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    setBusy(true);
    // Várias RPCs em sequência, uma recarga só no fim (cada recarga também faz todas as telas recarregarem).
    let id = token?.id ?? null;
    if (token) {
      await api.call("update_map_token", { p_token: token.id, p_label: label, p_color: color, p_image: image, p_size: size, p_hidden: hidden, p_icon: icon });
    } else {
      const r = await api.call<string>("add_map_token", {
        p_scene: scene.id,
        p_label: label,
        p_color: color,
        p_image: image,
        p_kind: kind,
        p_size: size,
        p_x: at?.x ?? mapCenter().x,
        p_y: at?.y ?? mapCenter().y,
        p_hidden: hidden,
        p_icon: icon,
      });
      id = "data" in r && r.data ? r.data : null;
      // Não criou (o aviso de erro já apareceu): o formulário fica aberto para tentar de novo.
      if (!id) return void setBusy(false);
      if (Number(hpMax) > 0) await api.call("set_token_notes", { p_token: id, p_notes: "", p_hp: Number(hpMax), p_hp_max: Number(hpMax) });
    }
    if (id) await api.call("style_map_token", { p_token: id, p_fill: fillValue, p_icon_color: iconColor, p_icon_fill: iconFill, p_border: border === "cor" ? null : border });
    if (id && k === "ficha" && hpView !== (token?.vida_visivel ?? null)) await api.call("set_token_vida_visivel", { p_token: id, p_mode: hpView });
    await api.refresh();
    setBusy(false);
    onOpenChange(false);
  }

  const look = { kind: k, label: label || "?", color, image_url: image, icon, fill: fillValue, icon_color: iconColor, icon_fill: iconFill, border: border === "cor" ? null : border };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={token ? `Editar ${token.label}` : "Nova ficha"}>
      <form className={cx(styles.panel, styles.inModal)} onSubmit={submit}>
        <div className={styles.tokenTop}>
          <span className={styles.facePreview}>
            <TokenFace look={look} px={64} />
          </span>
          <div className={styles.tokenTopFields}>
            <input className={styles.input} autoFocus value={label} maxLength={40} placeholder="Lobo, Guarda, Baú…" aria-label="Nome" onChange={(e) => setLabel(e.target.value)} />
            {!token && (
              <div className={styles.segmented} role="radiogroup" aria-label="Tipo">
                {(["ficha", "objeto"] as const).map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={kind === x} onClick={() => setKind(x)}>
                    <Icon name={x === "ficha" ? "person" : "box"} size={16} /> {x === "ficha" ? "Ficha (redonda)" : "Objeto (quadrado)"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className={styles.row}>
          <ImagePick label={image ? "Trocar imagem" : k === "objeto" ? "Imagem (PNG sem fundo)" : "Imagem"} folder={folder} kind={k === "objeto" ? "object" : "token"} onDone={setImage} />
          {image && <IconButton type="button" icon="trash" variant="danger" label="Tirar a imagem" onClick={() => setImage(null)} />}
          {!image && (
            <>
              <span className={styles.muted}>ou</span>
              <SymbolPicker value={icon} initial={label.charAt(0).toUpperCase() || "A"} onChange={setIcon} />
              {icon && (
                <label className={styles.check}>
                  <input type="checkbox" role="switch" checked={iconFill} onChange={(e) => setIconFill(e.target.checked)} /> Cheio
                </label>
              )}
            </>
          )}
        </div>
        {!image && (
          <div className={styles.colors}>
            <div className={styles.field}>
              <span>Borda</span>
              <div className={styles.segmented} role="radiogroup" aria-label="Borda">
                {(["cor", "fill", "none"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={border === m} onClick={() => setBorder(m)}>
                    {m === "cor" ? "Cor" : m === "fill" ? "Igual ao fundo" : "Sem borda"}
                  </button>
                ))}
              </div>
              {border === "cor" && <ColorPicker label="Cor da borda" value={color} onChange={setColor} />}
            </div>
            <div className={styles.field}>
              <span>Fundo</span>
              <div className={styles.segmented} role="radiogroup" aria-label="Fundo">
                {(["auto", "cor", "nenhum"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={fillMode === m} onClick={() => setFillMode(m)}>
                    {m === "auto" ? "Automático" : m === "cor" ? "Cor" : "Sem fundo"}
                  </button>
                ))}
              </div>
              {fillMode === "cor" && <ColorPicker label="Cor do fundo" value={fill} onChange={setFill} />}
            </div>
            <div className={styles.field}>
              <span>Cor do símbolo / letra</span>
              <div className={styles.segmented} role="radiogroup" aria-label="Cor do símbolo">
                <button type="button" role="radio" aria-checked={!iconColor} onClick={() => setIconColor(null)}>
                  Automática
                </button>
                <button type="button" role="radio" aria-checked={!!iconColor} onClick={() => setIconColor(iconColor ?? "#ffffff")}>
                  Escolher
                </button>
              </div>
              {iconColor && <ColorPicker label="Cor do símbolo" value={iconColor} onChange={setIconColor} />}
            </div>
          </div>
        )}
        {image && k === "ficha" && <ColorPicker label="Cor da borda" value={color} onChange={setColor} />}
        <label className={styles.field}>
          <span>Tamanho</span>
          <select className={styles.input} value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {!token && (
          <label className={styles.field}>
            <span>Vida máxima (opcional, só você vê)</span>
            <input className={styles.input} type="number" min={0} max={99999} value={hpMax} onChange={(e) => setHpMax(e.target.value)} />
          </label>
        )}
        {k === "ficha" && (
          <label className={styles.field}>
            <span>O que os jogadores veem da vida</span>
            <select className={styles.input} value={hpView ?? ""} onChange={(e) => setHpView((e.target.value || null) as TokenHpVisibility | null)}>
              {HP_VISIBILITY.map((o) => (
                <option key={o.id ?? ""} value={o.id ?? ""}>
                  {o.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.check}>
          <input type="checkbox" role="switch" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Escondida dos jogadores
        </label>
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Salvando…">
          {token ? "Salvar" : "Pôr no mapa"}
        </Button>
      </form>
    </Modal>
  );
}

/** Notas e vida de uma ficha (só o mestre vê). */
export function NotesModal({ api, token, open, onOpenChange }: { api: MapApi; token: MapToken | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const note = token ? api.data.notes[token.id] : undefined;
  const [notes, setNotes] = useState("");
  const [hp, setHp] = useState("");
  const [hpMax, setHpMax] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setNotes(note?.notes ?? "");
      setHp(note?.hp != null ? String(note.hp) : "");
      setHpMax(note?.hp_max != null ? String(note.hp_max) : "");
    }
  }
  const bump = (d: number) => setHp(String((Number(hp) || Number(hpMax) || 0) + d));
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={token ? `Notas: ${token.label}` : "Notas"} description="Só você (mestre) vê.">
      <form
        className={cx(styles.panel, styles.inModal)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!token) return;
          setBusy(true);
          await api.rpc("set_token_notes", {
            p_token: token.id,
            p_notes: notes,
            p_hp: hp === "" ? null : Number(hp),
            p_hp_max: hpMax === "" ? null : Number(hpMax),
          });
          setBusy(false);
          onOpenChange(false);
        }}
      >
        {!token?.character_id && (
          <>
            <div className={styles.row}>
              <label className={styles.field}>
                <span>Vida</span>
                <input className={styles.input} type="number" value={hp} onChange={(e) => setHp(e.target.value)} />
              </label>
              <label className={styles.field}>
                <span>Máxima</span>
                <input className={styles.input} type="number" min={0} value={hpMax} onChange={(e) => setHpMax(e.target.value)} />
              </label>
            </div>
            <div className={styles.row}>
              {[-10, -5, -1, 1, 5, 10].map((d) => (
                <Button key={d} type="button" variant={d < 0 ? "danger" : "secondary"} onClick={() => bump(d)}>
                  {d > 0 ? `+${d}` : d}
                </Button>
              ))}
            </div>
          </>
        )}
        {token?.character_id && (
          <p className={styles.help}>
            {note?.hp_max ? `Vida ${note.hp ?? note.hp_max} de ${note.hp_max}. ` : ""}A vida deste personagem fica na ficha dele (muda lá).
          </p>
        )}
        <textarea
          className={cx(styles.input, styles.textarea)}
          value={notes}
          maxLength={2000}
          rows={5}
          placeholder="Ataques, fraquezas, o que ele sabe…"
          aria-label="Notas"
          onChange={(e) => setNotes(e.target.value)}
        />
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Salvando…">
          Salvar
        </Button>
      </form>
    </Modal>
  );
}
