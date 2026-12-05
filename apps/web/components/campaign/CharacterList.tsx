"use client";

import { Button, Modal, playerColorStyle, toast } from "@fellowship/ui";
import type { Campaign, Character } from "@fellowship/db";
import Link from "next/link";
import { useState, useTransition } from "react";
import settings from "@/components/account/Settings.module.sass";
import { createCharacterAction } from "@/lib/app/campaign-actions";
import { loadValues } from "@/lib/sheets/ficha/load";
import { scopeNodes } from "@/lib/sheets/ficha/tree";
import { grantableNodes, isCountable, rawNumber } from "@/lib/sheets/ficha/values";
import { newSheet } from "@/lib/sheets/newSheet";
import { importMarkdownSheet } from "@/lib/sheets/import-md";
import { characterHref } from "@/lib/routes";
import type { SheetModel } from "@/lib/sheets/template";
import styles from "./Campaign.module.sass";
import { GrantDialog } from "./GrantDialog";

/** Personagens da campanha (os jogadores veem os PJs e os NPCs revelados; o mestre vê todos). */
export function CharacterList({
  spaceId,
  campaign,
  characters,
  owners,
  isMaster,
  canCreate,
  meId,
  model,
  players = [],
}: {
  spaceId: string;
  campaign: Campaign;
  characters: Character[];
  owners: Record<string, string>;
  isMaster: boolean;
  canCreate: boolean;
  meId: string;
  /** Ficha da campanha, escolhida pelo mestre em Ajustes. */
  model: SheetModel;
  /** Jogadores da campanha (o mestre pode criar o personagem de um deles). */
  players?: Array<{ id: string; name: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [granting, setGranting] = useState(false);
  const canGrant = isMaster && characters.length > 0 && grantableNodes(model.config).length > 0;
  const pcs = characters.filter((c) => c.kind === "pc");
  const npcs = characters.filter((c) => c.kind === "npc");

  const card = (c: Character) => (
    <li key={c.id}>
      <Link
        href={c.sheetHidden ? "#" : characterHref(spaceId, campaign.id, c.id)}
        className={styles.card}
        style={playerColorStyle(c.color)}
        aria-disabled={c.sheetHidden || undefined}
        title={c.sheetHidden ? "A ficha é de quem joga (só o dono e o mestre abrem)" : undefined}
        onClick={c.sheetHidden ? (e) => e.preventDefault() : undefined}
      >
        <span className={styles.portrait} style={c.portrait_url ? { backgroundImage: `url("${c.portrait_url}")` } : undefined}>
          {!c.portrait_url && c.name.charAt(0).toUpperCase()}
        </span>
        <span className={styles.cardBody}>
          <span className={styles.cardName}>{c.name}</span>
          <span className={styles.cardSub}>
            {c.kind === "npc" ? "NPC" : c.owner_id === meId ? "Seu personagem" : (owners[c.owner_id ?? ""] ?? "Jogador")}
            {!c.sheetHidden && sheetSummary(model, c)}
          </span>
          {c.kind === "npc" && !c.revealed && <span className={styles.badge}>Escondido dos jogadores</span>}
        </span>
      </Link>
    </li>
  );

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        <div className={styles.toolbar}>
          <h2 className={styles.sectionTitle}>Personagens</h2>
          <div className={styles.toolbarActions}>
            {canGrant && (
              <Button icon="plusMinus" onClick={() => setGranting(true)}>
                Dar valores
              </Button>
            )}
            {canCreate && (
              <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>
                Novo personagem
              </Button>
            )}
          </div>
        </div>
        {pcs.length === 0 ? <p className={settings.help}>Ninguém criou personagem ainda.</p> : <ul className={styles.grid}>{pcs.map(card)}</ul>}
        {(npcs.length > 0 || isMaster) && (
          <>
            <h2 className={styles.sectionTitle}>NPCs</h2>
            {npcs.length === 0 ? <p className={settings.help}>Crie NPCs para a mesa; eles ficam escondidos até você revelar.</p> : <ul className={styles.grid}>{npcs.map(card)}</ul>}
          </>
        )}
      </div>
      {granting && <GrantDialog spaceId={spaceId} campaignId={campaign.id} model={model} characters={characters.filter((c) => !c.sheetHidden)} onClose={() => setGranting(false)} />}
      {open && <NewCharacter spaceId={spaceId} campaign={campaign} isMaster={isMaster} model={model} players={players} onClose={() => setOpen(false)} />}
    </main>
  );
}

/** "Mago, nível 3": a classe (ou conceito) e o nível, se o modelo tiver esses campos na raiz. */
function sheetSummary(model: SheetModel, c: Character) {
  const values = loadValues(model.config, c.sheet, c.template);
  const root = scopeNodes(model.config.raiz);
  const text = root.find((n) => (n.tipo === "texto" || n.tipo === "opcoes") && ["classe", "conceito"].includes(n.key));
  const level = root.find((n) => isCountable(n) && n.key === "nivel");
  const cls = text ? values.valores[text.id] : undefined;
  const lvl = level && isCountable(level) ? rawNumber(level, values.valores[level.id]) : 0;
  const parts = [typeof cls === "string" ? cls.trim() : "", lvl ? `nível ${lvl}` : ""].filter(Boolean);
  return parts.length ? ` · ${parts.join(", ")}` : "";
}

function NewCharacter({ spaceId, campaign, isMaster, model, players, onClose }: { spaceId: string; campaign: Campaign; isMaster: boolean; model: SheetModel; players: Array<{ id: string; name: string }>; onClose: () => void }) {
  const [name, setName] = useState("");
  // O mestre não tem personagem na própria campanha: cria NPC ou o personagem de um jogador.
  const [owner, setOwner] = useState<string>("npc");
  const kind: "pc" | "npc" = isMaster ? (owner === "npc" ? "npc" : "pc") : "pc";
  const [revealed, setRevealed] = useState(false);
  const [token, setToken] = useState(true);
  const [imported, setImported] = useState<{ name: string; sheet: Record<string, unknown> } | null>(null);
  const [pending, start] = useTransition();

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Novo personagem">
      <form
        className={settings.dialogSection}
        onSubmit={(e) => {
          e.preventDefault();
          const finalName = name.trim() || imported?.name || "";
          if (!finalName) return toast.error("Dê um nome ao personagem.");
          const sheet = imported?.sheet ?? newSheet(model);
          start(async () => {
            const r = await createCharacterAction(spaceId, campaign.id, { name: finalName, template: "blocos", kind, revealed, sheet: sheet as unknown as Record<string, unknown>, token: isMaster && token, ownerId: isMaster && owner !== "npc" ? owner : undefined });
            if (r?.error) toast.error(r.error);
          });
        }}
      >
        <label className={settings.field}>
          <span className={settings.label}>Nome</span>
          <input className={settings.input} value={name} maxLength={80} autoFocus placeholder={imported?.name ?? "Bjørn Edgardson"} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className={settings.help}>
          Ficha da campanha: <strong>{model.name}</strong>. Quem escolhe é o mestre, em Ajustes.
        </p>
        {model.source.base === "homebrew" && (
        <label className={settings.field}>
          <span className={settings.label}>Importar ficha do Obsidian (.md)</span>
          <input
            type="file"
            accept=".md,text/markdown,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return setImported(null);
              const r = importMarkdownSheet(model, await f.text());
              setImported({ name: r.name, sheet: r.sheet as unknown as Record<string, unknown> });
              toast.success(`Ficha de ${r.name} lida`);
            }}
          />
        </label>
        )}
        {isMaster && (
          <>
            <label className={settings.field}>
              <span className={settings.label}>De quem é</span>
              <select className={settings.input} value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="npc">NPC (seu, sem jogador)</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    Personagem de {p.name}
                  </option>
                ))}
              </select>
              <span className={settings.help}>Como mestre, você não tem personagem nesta campanha. Em outra, onde for jogador, tem.</span>
            </label>
            <label className={settings.switchRow}>
              <input type="checkbox" role="switch" checked={token} onChange={(e) => setToken(e.target.checked)} />
              <span className={settings.field}>
                <span className={settings.label}>Pôr o token no mapa</span>
                <span className={settings.help}>Na cena que está sendo mostrada, perto das outras fichas.</span>
              </span>
            </label>
            {kind === "npc" && (
              <label className={settings.switchRow}>
                <input type="checkbox" role="switch" checked={revealed} onChange={(e) => setRevealed(e.target.checked)} />
                <span className={settings.field}>
                  <span className={settings.label}>Visível para os jogadores</span>
                  <span className={settings.help}>Desligado, só você vê até revelar.</span>
                </span>
              </label>
            )}
          </>
        )}
        <div className={settings.actions}>
          <Button type="submit" variant="primary" icon="plus" loading={pending} loadingLabel="Criando…">
            Criar e abrir a ficha
          </Button>
        </div>
      </form>
    </Modal>
  );
}
