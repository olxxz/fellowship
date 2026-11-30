"use client";

import { Button, ColorPicker, IconButton, Menu, Modal, toast } from "@fellowship/ui";
import type { Character } from "@fellowship/db";
import { useEffect, useRef, useState, useTransition } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { deleteCharacterAction } from "@/lib/app/campaign-actions";
import { normalizeDnd, type DndSheet } from "@/lib/sheets/dnd";
import { normalizeHomebrew, type HomebrewSheet } from "@/lib/sheets/homebrew";
import { importHomebrewMarkdown } from "@/lib/sheets/import-md";
import { getBrowserClient } from "@/lib/supabase/client";
import { sheetModel, type HbConfig, type SheetModel } from "@/lib/sheets/template";
import { DndSheetView } from "./DndSheetView";
import { HomebrewSheetView } from "./HomebrewSheetView";
import { notesOf } from "@/lib/sheets/notes";
import type { InventoryItem } from "@/lib/sheets/inventory";
import styles from "./CharacterSheet.module.sass";
import { BodySection, Inventory, WeaponList, useEquip } from "./Inventory";
import { NotesSection } from "./NotesSection";
import { BlockSheetView } from "./BlockSheetView";
import { fromDnd, fromHomebrew, normalizeBlockSheet, type BlockSheet } from "@/lib/sheets/blocks";

type Save = "salvo" | "salvando" | "erro";

/**
 * Ficha de um personagem: cabeçalho (retrato, nome, cor) e a ficha do modelo da campanha.
 * Salva sozinha (um instante depois de parar de mexer). Quem não é dono nem mestre só lê.
 */
export function CharacterSheet({
  character,
  spaceId,
  campaignId,
  meId,
  canEdit,
  isMaster,
  ownerName,
  mesaChannelId,
  model = sheetModel(character.template),
  compact,
  automation = true,
}: {
  character: Character;
  spaceId: string;
  campaignId: string;
  meId: string;
  canEdit: boolean;
  isMaster: boolean;
  ownerName: string | null;
  mesaChannelId: string | null;
  /** Modelo de ficha da campanha (escolhido pelo mestre): manda em qual ficha aparece. */
  model?: SheetModel;
  /** Na gaveta da Mesa: sem cor e sem apagar. */
  compact?: boolean;
  /** Automação da campanha: fórmulas calculam, itens somam e armas rolam o dano. Desligada: anotação livre. */
  automation?: boolean;
}) {
  const [name, setName] = useState(character.name);
  const [color, setColor] = useState(character.color);
  const [portrait, setPortrait] = useState(character.portrait_url ?? "");
  const [revealed, setRevealed] = useState(character.revealed);
  const [sheet, setSheet] = useState<HomebrewSheet | DndSheet | BlockSheet>(() => loadSheet(model, character));
  const [save, setSave] = useState<Save>("salvo");
  const [deleting, startDelete] = useTransition();
  const first = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const items = sheet.inventario ?? [];
  const setItems = (inventario: InventoryItem[]) => setSheet({ ...sheet, inventario } as typeof sheet);
  const slots = model.config.slots;
  const blockSheet = model.system === "blocos" ? (sheet as BlockSheet) : null;
  const equip = useEquip(items, setItems, slots, isMaster);

  // Salvamento automático, 700 ms depois da última mudança.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!canEdit) return;
    const t = setTimeout(async () => {
      setSave("salvando");
      const { error } = await getBrowserClient()
        .from("characters")
        .update({ name: name.trim() || "Sem nome", color, portrait_url: portrait || null, template: model.system, sheet, ...(isMaster ? { revealed } : {}) })
        .eq("id", character.id);
      if (error) {
        setSave("erro");
        toast.error("Não foi possível salvar a ficha", "Confira a conexão; as mudanças continuam aqui.");
      } else setSave("salvo");
    }, 700);
    return () => clearTimeout(t);
  }, [name, color, portrait, sheet, revealed, canEdit, isMaster, character.id, model.system]);

  async function roll(formula: string, label: string): Promise<number | null> {
    if (!mesaChannelId) {
      toast.error("Esta campanha não tem um canal de mesa para rolar.");
      return null;
    }
    const res = await fetch("/api/rolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: mesaChannelId, formula, label, characterId: character.id }),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: { content: string }; error?: string };
    if (!res.ok || !data.message) {
      toast.error(data.error ?? "Não foi possível rolar.");
      return null;
    }
    const total = (JSON.parse(data.message.content) as { total: number }).total;
    toast.success(`${label}: ${total}`, "Rolado na mesa");
    return total;
  }

  async function importMd(file: File | undefined) {
    if (!file) return;
    const { name: n, sheet: s } = importHomebrewMarkdown(await file.text());
    setName(n);
    setSheet(s);
    toast.success("Ficha importada", "Confira os campos; a ficha já está salvando.");
    if (fileRef.current) fileRef.current.value = "";
  }

  const canRoll = canEdit && !!mesaChannelId;

  const folder = `${spaceId}/personagens/${meId}`;
  const inventory = (
    <Inventory
      items={items}
      onChange={setItems}
      readOnly={!canEdit}
      spaceId={spaceId}
      roll={canRoll && automation ? roll : undefined}
      slots={slots}
      equip={equip.request}
      money={model.system === "homebrew" ? { value: (sheet as HomebrewSheet).dinheiro, onChange: (dinheiro) => setSheet({ ...(sheet as HomebrewSheet), dinheiro }) } : undefined}
    />
  );
  const notes = <NotesSection notes={notesOf(sheet, model.system === "homebrew")} onChange={(anotacoes) => setSheet({ ...sheet, anotacoes } as typeof sheet)} readOnly={!canEdit} folder={folder} />;

  return (
    <div className={styles.wrap} style={{ ["--player-color" as string]: color }}>
      <header className={styles.head}>
        <div className={styles.portrait}>
          {canEdit ? (
            <ImageUploadField
              compact
              label="Retrato"
              name="portrait_url"
              value={portrait}
              onChange={setPortrait}
              shape="square"
              bucket="cenarios"
              folder={folder}
              preview={(url) => (
                <span className={styles.portraitImg} style={url ? { backgroundImage: `url("${url}")` } : undefined}>
                  {!url && (name.charAt(0).toUpperCase() || "?")}
                </span>
              )}
            />
          ) : (
            <span className={styles.portraitImg} style={portrait ? { backgroundImage: `url("${portrait}")` } : undefined}>
              {!portrait && (name.charAt(0).toUpperCase() || "?")}
            </span>
          )}
        </div>
        <div className={styles.identity}>
          <input className={styles.name} value={name} readOnly={!canEdit} maxLength={80} aria-label="Nome do personagem" onChange={(e) => setName(e.target.value)} />
          <p className={styles.meta}>
            {character.kind === "npc" ? (isMaster && !revealed ? "NPC · escondido dos jogadores" : "NPC") : ownerName && !canEdit ? `Jogado por ${ownerName}` : null}
            {canEdit && save !== "salvo" && <span className={styles.save}>{save === "erro" ? "Erro ao salvar" : "Salvando…"}</span>}
          </p>
        </div>
        {canEdit && (
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="more" variant="ghost" label="Mais opções da ficha" />} />
            <Menu.Popup align="end">
              {isMaster && character.kind === "npc" && (
                <Menu.Item icon={revealed ? "eyeOff" : "eye"} onClick={() => setRevealed(!revealed)}>
                  {revealed ? "Esconder dos jogadores" : "Mostrar aos jogadores"}
                </Menu.Item>
              )}
              {mesaChannelId && (
                <Menu.Item
                  icon="map"
                  onClick={async () => {
                    const { error } = await getBrowserClient().rpc("place_my_token", { p_character: character.id });
                    if (error) toast.error(error.message);
                    else toast.success("Token na cena", "Está no mapa, perto dos outros. Se já estava, continua onde estava.");
                  }}
                >
                  Pôr o token na cena
                </Menu.Item>
              )}
              <Menu.Item icon="sparkle" onClick={() => setColorOpen(true)}>
                Cor do personagem
              </Menu.Item>
              {model.system === "homebrew" && (
                <Menu.Item icon="sheet" onClick={() => fileRef.current?.click()}>
                  Importar de um .md
                </Menu.Item>
              )}
              {!compact && (
                <>
                  <Menu.Separator />
                  <Menu.Item
                    icon="trash"
                    tone="danger"
                    onClick={() => {
                      if (!confirm(`Apagar ${name}? A ficha some de vez.`)) return;
                      startDelete(async () => {
                        const r = await deleteCharacterAction(spaceId, campaignId, character.id);
                        if (r?.error) toast.error(r.error);
                      });
                    }}
                  >
                    {deleting ? "Apagando…" : "Apagar a ficha"}
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Root>
        )}
        <input ref={fileRef} type="file" accept=".md,text/markdown,text/plain" hidden onChange={(e) => void importMd(e.target.files?.[0])} />
      </header>
      {colorOpen && (
        <Modal open onOpenChange={(o) => !o && setColorOpen(false)} title="Cor do personagem" description="Pinta o nome, o retrato e as rolagens dele.">
          <ColorPicker label="Cor" value={color} onChange={setColor} />
          <div className={styles.modalActions}>
            <Button variant="primary" onClick={() => setColorOpen(false)}>
              Pronto
            </Button>
          </div>
        </Modal>
      )}
      {model.system === "blocos" && blockSheet ? (
        <BlockSheetView
          config={model.config}
          sheet={blockSheet}
          set={setSheet}
          readOnly={!canEdit}
          isMaster={isMaster}
          automation={automation}
          roll={canRoll ? (f, l) => void roll(f, l) : undefined}
          slot={(kind, block) =>
            kind === "inventario" ? (
              <Inventory
                items={items}
                onChange={setItems}
                readOnly={!canEdit || (!isMaster && block.jogadorEdita === false)}
                spaceId={spaceId}
                roll={canRoll && automation ? roll : undefined}
                slots={slots}
                equip={equip.request}
                money={block.kind === "inventario" && block.dinheiro ? { value: blockSheet.dinheiro ?? 0, onChange: (dinheiro) => setSheet({ ...blockSheet, dinheiro }) } : undefined}
              />
            ) : kind === "corpo" ? (
              <BodySection title={block.titulo} items={items} slots={slots} readOnly={!canEdit} equip={equip.request} />
            ) : kind === "armas" ? (
              <WeaponList items={items} slots={slots} onChange={setItems} readOnly={!canEdit} roll={canRoll && automation ? roll : undefined} equip={equip.request} />
            ) : (
              notes
            )
          }
        />
      ) : model.system === "dnd2024" ? (
        <>
          <DndSheetView sheet={sheet as DndSheet} set={setSheet} readOnly={!canEdit} roll={canRoll ? (f, l) => void roll(f, l) : undefined} config={model.config} />
          {model.config.sections.equipamento && <BodySection title="Equipado" items={items} slots={slots} readOnly={!canEdit} equip={equip.request} />}
          {inventory}
        </>
      ) : (
        <>
          <HomebrewSheetView
            sheet={sheet as HomebrewSheet}
            set={setSheet}
            readOnly={!canEdit}
            roll={canRoll ? (f, l) => void roll(f, l) : undefined}
            config={model.config as HbConfig}
            automation={automation}
            body={<BodySection items={items} slots={slots} readOnly={!canEdit} equip={equip.request} legacy={(sheet as HomebrewSheet).corpo} />}
            weapons={<WeaponList items={items} slots={slots} onChange={setItems} readOnly={!canEdit} roll={canRoll && automation ? roll : undefined} equip={equip.request} />}
          />
          {inventory}
        </>
      )}
      {model.system !== "blocos" && notes}
      {equip.dialog}
    </div>
  );
}

/**
 * Ficha do personagem no formato do modelo. Mudou de sistema (ex.: o mestre passou a campanha para a ficha em
 * blocos)? Converte a ficha antiga e guarda o original em `legado`, para voltar sem perder nada.
 */
function loadSheet(model: SheetModel, character: Character): HomebrewSheet | DndSheet | BlockSheet {
  const raw = (character.sheet ?? {}) as Record<string, unknown> & { legado?: { template: string; sheet: Record<string, unknown> } };
  const isBlock = (raw as { v?: number }).v === 2;
  if (model.system === "blocos") {
    if (isBlock) return normalizeBlockSheet(raw);
    const converted = character.template === "dnd2024" ? fromDnd(raw) : fromHomebrew(raw);
    return { ...converted, legado: { template: character.template, sheet: raw } } as BlockSheet;
  }
  const source = isBlock && raw.legado?.template === model.system ? raw.legado.sheet : raw;
  return model.system === "dnd2024" ? normalizeDnd(source) : normalizeHomebrew(source);
}
