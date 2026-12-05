"use client";

import { Button, ColorPicker, IconButton, Menu, Modal, toast } from "@fellowship/ui";
import type { Character } from "@fellowship/db";
import { useEffect, useRef, useState, useTransition } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { deleteCharacterAction } from "@/lib/app/campaign-actions";
import { normalizeBlockSheet } from "@/lib/sheets/blocks";
import { dndValues, homebrewValues, valuesFromV2 } from "@/lib/sheets/ficha/convert";
import type { SheetValues } from "@/lib/sheets/ficha/model";
import { isValuesV3, normalizeValues } from "@/lib/sheets/ficha/normalize";
import { applyOverflow } from "@/lib/sheets/ficha/values";
import { importMarkdownSheet } from "@/lib/sheets/import-md";
import type { InventoryItem } from "@/lib/sheets/inventory";
import { getBrowserClient } from "@/lib/supabase/client";
import { sheetModel, type SheetModel } from "@/lib/sheets/template";
import styles from "./CharacterSheet.module.sass";
import { BodySection, Inventory, WeaponList, useEquip } from "./Inventory";
import { NotesSection } from "./NotesSection";
import { SheetTree, type SlotNode } from "./tree/SheetTree";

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
  const [sheet, setRawSheet] = useState<SheetValues>(() => loadSheet(model, character));
  // Toda mudança passa pelas regras do modelo (XP no máximo sobe o nível…).
  const setSheet = (s: SheetValues) => setRawSheet(applyOverflow(model.config, s, automation));
  const [save, setSave] = useState<Save>("salvo");
  const [deleting, startDelete] = useTransition();
  const first = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const items = sheet.inventario ?? [];
  const setItems = (inventario: InventoryItem[]) => setSheet({ ...sheet, inventario });
  const slots = model.config.slots;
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
        .update({ name: name.trim() || "Sem nome", color, portrait_url: portrait || null, template: "blocos", sheet, ...(isMaster ? { revealed } : {}) })
        .eq("id", character.id);
      if (error) {
        setSave("erro");
        toast.error("Não foi possível salvar a ficha", "Confira a conexão; as mudanças continuam aqui.");
      } else setSave("salvo");
    }, 700);
    return () => clearTimeout(t);
  }, [name, color, portrait, sheet, revealed, canEdit, isMaster, character.id]);

  async function roll(formula: string, label: string, describe?: (total: number) => string | undefined): Promise<number | null> {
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
    const extra = describe?.(total);
    toast.success(`${label}: ${total}${extra ? ` (${extra})` : ""}`, "Rolado na mesa");
    return total;
  }

  async function importMd(file: File | undefined) {
    if (!file) return;
    const { name: n, sheet: s } = importMarkdownSheet(model, await file.text());
    setName(n);
    setSheet({ ...s, legado: sheet.legado });
    toast.success("Ficha importada", "Confira os campos; a ficha já está salvando.");
    if (fileRef.current) fileRef.current.value = "";
  }

  const canRoll = canEdit && !!mesaChannelId;

  const folder = `${spaceId}/personagens/${meId}`;
  const legacyBody = (sheet.legado?.sheet as { corpo?: Parameters<typeof BodySection>[0]["legacy"] } | undefined)?.corpo;

  const slot = (n: SlotNode) => {
    const ro = !canEdit || (!isMaster && !!n.soMestre);
    switch (n.tipo) {
      case "inventario":
        return (
          <Inventory
            items={items}
            onChange={setItems}
            readOnly={ro}
            spaceId={spaceId}
            roll={canRoll && automation ? roll : undefined}
            slots={slots}
            equip={equip.request}
            money={{
              coins: model.config.moedas.map((m) => ({ id: m.id, nome: m.nome, sigla: m.sigla, value: sheet.dinheiro?.[m.id] ?? 0 })),
              onChange: (id, v) => setSheet({ ...sheet, dinheiro: { ...sheet.dinheiro, [id]: v } }),
            }}
          />
        );
      case "corpo":
        return <BodySection title={n.label} items={items} slots={slots} readOnly={ro} equip={equip.request} legacy={legacyBody} />;
      case "armas":
        return <WeaponList items={items} slots={slots} onChange={setItems} readOnly={ro} roll={canRoll && automation ? roll : undefined} equip={equip.request} />;
      case "notas":
        return <NotesSection notes={sheet.anotacoes ?? []} onChange={(anotacoes) => setSheet({ ...sheet, anotacoes })} readOnly={ro} folder={folder} />;
    }
  };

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
              {model.source.base === "homebrew" && (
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
      <SheetTree template={model.config} sheet={sheet} set={setSheet} readOnly={!canEdit} isMaster={isMaster} automation={automation} roll={canRoll ? roll : undefined} slot={slot} folder={canEdit ? folder : undefined} />
      {equip.dialog}
    </div>
  );
}

/**
 * A ficha do personagem no formato em árvore. Fichas antigas (homebrew, D&D, em blocos) convertem ao abrir, pelo
 * modelo atual da campanha; o original fica em `legado` (salvo de novo, só no formato novo).
 */
function loadSheet(model: SheetModel, character: Character): SheetValues {
  const raw = (character.sheet ?? {}) as Record<string, unknown> & { legado?: SheetValues["legado"] };
  if (isValuesV3(raw)) return normalizeValues(raw);
  if ((raw as { v?: number }).v === 2) return { ...valuesFromV2(model.config, normalizeBlockSheet(raw)), ...(raw.legado ? { legado: raw.legado } : {}) };
  return character.template === "dnd2024" ? dndValues(model.config, raw) : homebrewValues(model.config, raw);
}
