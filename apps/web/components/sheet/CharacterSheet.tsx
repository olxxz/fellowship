"use client";

import { Button, ColorPicker, IconButton, Menu, Modal, toast } from "@fellowship/ui";
import type { Character, RollPayload } from "@fellowship/db";
import { useEffect, useRef, useState, useTransition } from "react";
import { ImageUploadField } from "@/components/account/ImageUploadField";
import { deleteCharacterAction } from "@/lib/app/campaign-actions";
import { putCharacterInCompendiumAction } from "@/lib/app/compendium-link-actions";
import { compendiumHref } from "@/lib/routes";
import { useRouter } from "next/navigation";
import { rollResultText } from "@/lib/chat/roll";
import { loadValues } from "@/lib/sheets/ficha/load";
import type { SheetValues } from "@/lib/sheets/ficha/model";
import { applyOverflow } from "@/lib/sheets/ficha/values";
import { vitalsColumns } from "@/lib/sheets/ficha/vitals";
import { importMarkdownSheet } from "@/lib/sheets/import-md";
import type { InventoryItem } from "@/lib/sheets/inventory";
import { getBrowserClient } from "@/lib/supabase/client";
import { sheetModel, type SheetModel } from "@/lib/sheets/template";
import styles from "./CharacterSheet.module.sass";
import { BodySection, Inventory, WeaponList, useEquip } from "./Inventory";
import { NotesSection } from "./NotesSection";
import { SheetTree, type RollExtra, type SlotNode } from "./tree/SheetTree";
import { ConditionChips } from "@/components/conditions/Conditions";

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
  // Condições (caído, envenenado…): gravadas na hora, à parte da ficha (o token no mapa mostra os ícones).
  const [conditions, setConditions] = useState<string[]>(character.condicoes ?? []);
  const items = sheet.inventario ?? [];
  const setItems = (inventario: InventoryItem[]) => setSheet({ ...sheet, inventario });
  const slots = model.config.slots;
  const equip = useEquip(items, setItems, slots, isMaster);
  const router = useRouter();
  // A entrada do compêndio ligada a esta ficha (undefined: lendo; null: nenhuma). Lida à parte: sem a coluna, nada.
  const [link, setLink] = useState<{ number: number } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void getBrowserClient()
      .from("characters")
      .select("entry:compendium_entries(number)")
      .eq("id", character.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive || error) return;
        const e = (data as { entry: { number: number } | null } | null)?.entry ?? null;
        setLink(e ? { number: e.number } : null);
      });
    return () => {
      alive = false;
    };
  }, [character.id]);

  // O que esta tela gravou por último (forma canônica): o eco do próprio salvamento não conta como mudança de fora.
  const saved = useRef<string[]>([canonical(character.sheet)]);
  const skipSave = useRef(false);

  // Salvamento automático, 700 ms depois da última mudança.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    if (!canEdit) return;
    const t = setTimeout(async () => {
      setSave("salvando");
      saved.current = [...saved.current.slice(-4), canonical(sheet)];
      const { error } = await getBrowserClient()
        .from("characters")
        // A vida vai junto (calculada pelo modelo): é dela que o token no mapa mostra a barra.
        .update({ name: name.trim() || "Sem nome", color, portrait_url: portrait || null, template: "blocos", sheet, ...vitalsColumns(model.config, sheet, automation), ...(isMaster ? { revealed } : {}) })
        .eq("id", character.id);
      if (error) {
        setSave("erro");
        toast.error("Não foi possível salvar a ficha", "Confira a conexão; as mudanças continuam aqui.");
      } else setSave("salvo");
    }, 700);
    return () => clearTimeout(t);
    // O modelo e a automação só mudam ao trocar de campanha (a página remonta).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, color, portrait, sheet, revealed, canEdit, isMaster, character.id]);

  // Mudança de fora (o mestre deu XP, a mesma ficha aberta noutra tela): a ficha passa a ser a do banco. Uma edição
  // daqui que ainda não tinha sido gravada perde para ela; sem isso, o salvamento automático apagaria o que veio.
  useEffect(() => {
    const supabase = getBrowserClient();
    let disposed = false;
    let sub: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (disposed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      sub = supabase
        .channel(`ficha:${character.id}:${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters", filter: `id=eq.${character.id}` }, (p) => {
          const row = p.new as Partial<Character>;
          if (Array.isArray(row.condicoes)) setConditions(row.condicoes);
          if (!row.sheet) return;
          const key = canonical(row.sheet);
          if (saved.current.includes(key)) return;
          saved.current = [...saved.current.slice(-4), key];
          skipSave.current = true;
          setRawSheet(loadSheet(model, { ...character, sheet: row.sheet, template: row.template ?? character.template }));
          setSave("salvo");
          toast.info("A ficha mudou", "Atualizada pelo mestre ou por outra tela.");
        })
        .subscribe();
    })();
    return () => {
      disposed = true;
      if (sub) void supabase.removeChannel(sub);
    };
    // A ficha e o modelo só mudam ao trocar de personagem (a página remonta).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id]);

  async function roll(formula: string, label: string, extra?: RollExtra): Promise<number | null> {
    if (!mesaChannelId) {
      toast.error("Esta campanha não tem um canal de mesa para rolar.");
      return null;
    }
    const res = await fetch("/api/rolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: mesaChannelId, formula, label, characterId: character.id, ...(extra?.faixas?.length ? { faixas: extra.faixas } : {}) }),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: { content: string }; error?: string };
    if (!res.ok || !data.message) {
      toast.error(data.error ?? "Não foi possível rolar.");
      return null;
    }
    const payload = JSON.parse(data.message.content) as RollPayload;
    const note = payload.faixa ? undefined : extra?.note?.(payload.total);
    toast.success(`${label}: ${rollResultText(payload)}${note ? ` (${note})` : ""}`, "Rolado na mesa");
    return payload.total;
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
          <ConditionChips
            value={conditions}
            editable={canEdit}
            onChange={async (next) => {
              const before = conditions;
              setConditions(next);
              const { error } = await getBrowserClient().rpc("set_character_conditions", { p_character: character.id, p_conditions: next });
              if (error) {
                setConditions(before);
                toast.error("Não foi possível mudar as condições.");
              }
            }}
          />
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
              {link ? (
                <Menu.Item icon="book" onClick={() => router.push(compendiumHref(spaceId, link.number))}>
                  Abrir no compêndio (&amp;{link.number})
                </Menu.Item>
              ) : (
                isMaster &&
                link === null && (
                  <Menu.Item
                    icon="book"
                    onClick={async () => {
                      const r = await putCharacterInCompendiumAction(spaceId, character.id);
                      if (r.error !== undefined) return void toast.error(r.error);
                      setLink({ number: r.number });
                      toast.success(`${name} está no compêndio (&${r.number})`, "Nome, imagem e cor agora andam juntos nos dois lados.");
                    }}
                  >
                    Pôr no compêndio
                  </Menu.Item>
                )
              )}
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
      <SheetTree template={model.config} sheet={sheet} set={setSheet} readOnly={!canEdit} isMaster={isMaster} automation={automation} roll={canRoll ? roll : undefined} slot={slot} folder={canEdit ? folder : undefined} spaceId={spaceId} />
      {equip.dialog}
    </div>
  );
}

/**
 * A ficha do personagem no formato em árvore. Fichas antigas (homebrew, D&D, em blocos) convertem ao abrir, pelo
 * modelo atual da campanha; o original fica em `legado` (salvo de novo, só no formato novo).
 */
/** JSON com as chaves em ordem: o banco (jsonb) devolve as chaves noutra ordem que a gravada. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  );
}

function loadSheet(model: SheetModel, character: Character): SheetValues {
  return loadValues(model.config, character.sheet, character.template);
}
