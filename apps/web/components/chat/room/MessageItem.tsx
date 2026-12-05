"use client";

import { ChatMessage, cx, Icon, Popover, RollCard, ContextMenu, Menu, Modal, Button, toast, HoverCard, type IconName } from "@fellowship/ui";
import { useParams } from "next/navigation";
import { useAssetIndex, type AssetRef } from "@/lib/useAssetIndex";
import { hideSpoilers, splitSpoilers } from "@fellowship/core";
import type { RollPayload } from "@fellowship/db";
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { QUICK_REACTIONS } from "@/lib/chat/emoji";
import { getLinkPreview, type LinkPreview } from "@/lib/chat/link-preview";
import { URL_RE, type ChatAuthor, type ChatMsg } from "@/lib/chat/source";
import { MessageAttachments } from "./Attachments";
import { EmojiGlyph } from "./EmojiGlyph";
import { EmojiPicker } from "./EmojiPicker";
import { useSpaceEmojis } from "@/lib/chat/space-emojis";
import styles from "./ChatRoom.module.sass";
import { AuthorLink } from "@/components/account/AuthorLink";

export interface ReactionGroup {
  emoji: string;
  count: number;
  mine: boolean;
  names: string[];
}

// O dia aparece no separador entre as mensagens; aqui só a hora.
function formatTime(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

// Link · @menção · &número do Cenário · :emoji: do Cenário.
const TOKEN = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])|((?:^|(?<=\s))@[a-z0-9_.]{3,20}\b)|((?:^|(?<=[\s(]))&\d{1,5}\b)|((?<![\w:]):[a-z0-9_]{2,32}:(?![\w:]))/g;

/** Texto com links clicáveis, @menções destacadas (a sua, mais forte) e ||spoilers|| tampados. */
export function RichText({ text, authors, meId }: { text: string; authors: Record<string, ChatAuthor>; meId: string }) {
  const byNick = new Map(Object.values(authors).map((a) => [a.username, a]));
  const { space } = useParams<{ space?: string }>();
  const assets = useAssetIndex(text.includes("&") ? space : undefined);
  const byNumber = new Map(assets.map((a) => [a.number, a]));
  const emojis = useSpaceEmojis(/:[a-z0-9_]{2,32}:/.test(text) ? space : undefined);

  function tokens(chunk: string, key: string): ReactNode[] {
    const parts: ReactNode[] = [];
    let last = 0;
    for (const m of chunk.matchAll(TOKEN)) {
      const i = m.index ?? 0;
      if (i > last) parts.push(chunk.slice(last, i));
      const k = `${key}:${i}`;
      if (m[1]) {
        parts.push(
          <a key={k} href={m[1]} target="_blank" rel="noreferrer noopener" className={styles.link}>
            {m[1]}
          </a>,
        );
      } else if (m[4]) {
        parts.push(<EmojiGlyph key={k} value={m[4]} emojis={emojis} />);
      } else if (m[3]) {
        // &12: algo do Cenário pelo número (entrada do compêndio ou personagem).
        const a = byNumber.get(Number(m[3].slice(1)));
        parts.push(a ? <AssetChip key={k} asset={a} spaceId={space!} /> : m[3]);
      } else {
        const who = byNick.get(m[2]!.slice(1));
        parts.push(
          who ? (
            <span key={k} className={cx(styles.mention, who.id === meId && styles.mentionMe)}>
              @{who.display_name}
            </span>
          ) : (
            m[2]
          ),
        );
      }
      last = i + m[0].length;
    }
    if (last < chunk.length) parts.push(chunk.slice(last));
    return parts;
  }

  return (
    <>
      {splitSpoilers(text).map((p, i) =>
        p.spoiler ? (
          <Spoiler key={i}>{tokens(p.text, String(i))}</Spoiler>
        ) : (
          <Fragment key={i}>{tokens(p.text, String(i))}</Fragment>
        ),
      )}
    </>
  );
}

/** Trecho tampado: um toque (ou Enter) mostra, e fica à mostra. Tampado, não dá para clicar nos links nem ler pelo leitor de tela. */
function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span className={styles.spoilerShown}>{children}</span>;
  return (
    <span
      role="button"
      tabIndex={0}
      className={styles.spoiler}
      aria-label="Spoiler: toque para mostrar"
      title="Spoiler: toque para mostrar"
      onClick={(e) => {
        e.stopPropagation();
        setShown(true);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        setShown(true);
      }}
    >
      <span aria-hidden="true">{children}</span>
    </span>
  );
}

/** Menção a algo do Cenário (&12): nome com o nº; ao passar o mouse, imagem e resumo. */
function AssetChip({ asset, spaceId }: { asset: AssetRef; spaceId: string }) {
  const href = asset.type === "entrada" ? `/c/${spaceId}/compendio?n=${asset.number}` : asset.campaignId ? `/c/${spaceId}/k/${asset.campaignId}/personagens/${asset.id}` : `/c/${spaceId}`;
  return (
    <HoverCard
      href={href}
      side="top"
      label={`nº${asset.number} ${asset.name}`}
      triggerClassName={styles.asset}
      trigger={
        <span style={{ ["--asset" as string]: asset.color }} className={styles.assetInner}>
          <span className={styles.assetNumber}>nº{asset.number}</span>
          {asset.name}
        </span>
      }
    >
      <span className={styles.assetCard}>
        {asset.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.image} alt="" />
        ) : (
          <span className={styles.assetIcon} style={{ background: asset.color }}>
            <Icon name={(asset.icon as IconName) ?? "book"} size={22} />
          </span>
        )}
        <span>
          <strong>
            nº{asset.number} · {asset.name}
          </strong>
          <span className={styles.assetSummary}>{asset.summary}</span>
        </span>
      </span>
    </HoverCard>
  );
}

const previews = new Map<string, Promise<LinkPreview | null>>();

function LinkPreviewCard({ url }: { url: string }) {
  const [data, setData] = useState<LinkPreview | null>(null);
  useEffect(() => {
    let alive = true;
    if (!previews.has(url)) previews.set(url, getLinkPreview(url).catch(() => null));
    void previews.get(url)!.then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [url]);
  if (!data) return null;
  return (
    <a className={styles.preview} href={data.url} target="_blank" rel="noreferrer noopener">
      <span className={styles.previewText}>
        {data.site && <span className={styles.previewSite}>{data.site}</span>}
        <span className={styles.previewTitle}>{data.title}</span>
        {data.description && <span className={styles.previewDesc}>{data.description}</span>}
      </span>
      {data.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.previewImage} src={data.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} />
      )}
    </a>
  );
}

export interface MessageItemProps {
  msg: ChatMsg;
  author: ChatAuthor | undefined;
  authors: Record<string, ChatAuthor>;
  meId: string;
  continuation: boolean;
  reply?: { msg: ChatMsg | undefined; author: ChatAuthor | undefined };
  reactions: ReactionGroup[];
  canDelete: boolean;
  canReact: boolean;
  editing: boolean;
  onReply: () => void;
  onStartEdit: () => void;
  onSaveEdit: (content: string) => void;
  onCancelEdit: () => void;
  onDelete: () => void;
  onToggleReaction: (emoji: string) => void;
  onJumpTo: (id: string) => void;
}

export function MessageItem(props: MessageItemProps) {
  const { msg, author, authors, meId, continuation, reply, reactions, canDelete, canReact, editing } = props;
  const mine = msg.author_id === meId;
  const mentionsMe = msg.mentions.includes(meId);
  const firstUrl = msg.kind === "texto" ? msg.content.match(URL_RE)?.[0] : undefined;
  const [confirming, setConfirming] = useState(false);
  const { space } = useParams<{ space?: string }>();
  const emojis = useSpaceEmojis(reactions.some((r) => r.emoji.startsWith(":")) ? space : undefined);

  const [askDelete, setAskDelete] = useState(false);
  const canCopy = msg.kind === "texto" && !!msg.content;
  const hasMenu = !msg.pending && !editing && (canReact || canCopy || (mine && msg.kind === "texto") || canDelete);

  return (
    <ContextMenu.Root disabled={!hasMenu}>
    <ContextMenu.Trigger render={<div className={cx(styles.item, mentionsMe && styles.itemMention)} id={`msg-${msg.id}`} />}>
      {reply && (
        <button type="button" className={styles.replyQuote} onClick={() => reply.msg && props.onJumpTo(reply.msg.id)}>
          <Icon name="reply" size={14} />
          <strong>{reply.author?.display_name ?? "Alguém"}</strong>
          <span>{reply.msg ? (reply.msg.kind === "figurinha" ? "figurinha" : hideSpoilers(reply.msg.content) || "anexo") : "mensagem apagada"}</span>
        </button>
      )}
      <ChatMessage
        scope="outgame"
        author={{ name: author?.display_name ?? "Alguém", color: author?.color ?? 1, avatarUrl: author?.avatar_url ?? undefined }}
        wrapAuthor={author?.username ? (node, part) => <AuthorLink author={author} part={part}>{node}</AuthorLink> : undefined}
        time={formatTime(msg.created_at)}
        continuation={continuation && !reply}
        pending={msg.pending}
      >
        {editing ? (
          <EditBox initial={msg.content} onSave={props.onSaveEdit} onCancel={props.onCancelEdit} />
        ) : msg.kind === "rolagem" ? (
          <RollMessage msg={msg} author={author} />
        ) : msg.kind === "figurinha" && msg.content ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.sticker} src={msg.content} alt="Figurinha" loading="lazy" />
        ) : (
          msg.content && (
            <p className={styles.text}>
              {msg.whisper_to && (
                <span className={styles.whisper} title="Só você e a outra pessoa veem">
                  {msg.author_id === meId ? `sussurro para ${authors[msg.whisper_to]?.display_name ?? "alguém"}` : "sussurrou para você"}:{" "}
                </span>
              )}
              <RichText text={msg.content} authors={authors} meId={meId} />
              {msg.edited_at && <span className={styles.edited}> (editada)</span>}
            </p>
          )
        )}
        {msg.attachments.length > 0 && <MessageAttachments items={msg.attachments} />}
        {firstUrl && !editing && <LinkPreviewCard url={firstUrl} />}
        {reactions.length > 0 && (
          <div className={styles.reactions}>
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                className={cx(styles.reaction, r.mine && styles.reactionMine)}
                aria-pressed={r.mine}
                title={r.names.join(", ")}
                disabled={!canReact}
                onClick={() => props.onToggleReaction(r.emoji)}
              >
                <span>
                  <EmojiGlyph value={r.emoji} emojis={emojis} />
                </span>
                <span className={styles.reactionCount}>{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </ChatMessage>

      {!msg.pending && !editing && (
        <div className={styles.toolbar} role="toolbar" aria-label="Ações da mensagem">
          {canReact && (
            <Popover.Root>
              <Popover.Trigger className={styles.toolButton} aria-label="Reagir" title="Reagir">
                <Icon name="smile" size={16} />
              </Popover.Trigger>
              <Popover.Popup side="top" align="end">
                <div className={styles.quickReactions}>
                  {QUICK_REACTIONS.map((e) => (
                    <Popover.Close key={e} className={styles.emojiCell} onClick={() => props.onToggleReaction(e)} aria-label={`Reagir com ${e}`}>
                      {e}
                    </Popover.Close>
                  ))}
                  <EmojiPicker label="Mais emojis" side="bottom" onPick={props.onToggleReaction} />
                </div>
              </Popover.Popup>
            </Popover.Root>
          )}
          {canReact && (
            <button type="button" className={styles.toolButton} aria-label="Responder" title="Responder" onClick={props.onReply}>
              <Icon name="reply" size={16} />
            </button>
          )}
          {mine && msg.kind === "texto" && (
            <button type="button" className={styles.toolButton} aria-label="Editar" title="Editar" onClick={props.onStartEdit}>
              <Icon name="pencil" size={16} />
            </button>
          )}
          {canDelete &&
            (confirming ? (
              <>
                <button type="button" className={cx(styles.toolButton, styles.toolDanger)} onClick={props.onDelete}>
                  Apagar
                </button>
                <button type="button" className={styles.toolButton} onClick={() => setConfirming(false)}>
                  Não
                </button>
              </>
            ) : (
              <button type="button" className={styles.toolButton} aria-label="Apagar" title="Apagar" onClick={() => setConfirming(true)}>
                <Icon name="trash" size={16} />
              </button>
            ))}
        </div>
      )}
    </ContextMenu.Trigger>
    {hasMenu && (
      <ContextMenu.Popup>
        {canReact && (
          <div className={styles.menuReactions} role="group" aria-label="Reagir">
            {QUICK_REACTIONS.map((e) => (
              <Menu.Item key={e} className={styles.menuEmoji} aria-label={`Reagir com ${e}`} onClick={() => props.onToggleReaction(e)}>
                {e}
              </Menu.Item>
            ))}
          </div>
        )}
        {canReact && (
          <Menu.Item icon="reply" onClick={props.onReply}>
            Responder
          </Menu.Item>
        )}
        {canCopy && (
          <Menu.Item
            icon="copy"
            onClick={() =>
              void navigator.clipboard?.writeText(msg.content).then(
                () => toast.success("Texto copiado"),
                () => toast.error("Não foi possível copiar."),
              )
            }
          >
            Copiar texto
          </Menu.Item>
        )}
        {mine && msg.kind === "texto" && (
          <Menu.Item icon="pencil" onClick={props.onStartEdit}>
            Editar
          </Menu.Item>
        )}
        {canDelete && (
          <>
            <Menu.Separator />
            <Menu.Item icon="trash" tone="danger" onClick={() => setAskDelete(true)}>
              Apagar mensagem
            </Menu.Item>
          </>
        )}
      </ContextMenu.Popup>
    )}
    {askDelete && (
      <Modal open onOpenChange={(o) => !o && setAskDelete(false)} title="Apagar mensagem?" description="Some para todo mundo. Não dá para desfazer.">
        <div className={styles.confirmActions}>
          <Button variant="ghost" onClick={() => setAskDelete(false)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setAskDelete(false);
              props.onDelete();
            }}
          >
            Apagar
          </Button>
        </div>
      </Modal>
    )}
    </ContextMenu.Root>
  );
}

function EditBox({ initial, onSave, onCancel }: { initial: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") onCancel();
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (value.trim()) onSave(value.trim());
    }
  };
  return (
    <div className={styles.editBox}>
      <textarea
        ref={ref}
        className={styles.editInput}
        value={value}
        maxLength={4000}
        aria-label="Editar mensagem"
        onChange={(e) => {
          setValue(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${e.target.scrollHeight}px`;
        }}
        onKeyDown={onKeyDown}
      />
      <span className={styles.editHint}>Esc cancela · Enter salva</span>
    </div>
  );
}

/** Rolagem gravada pelo servidor (o JSON vem em content). Quem rolou: o personagem, se houver. */
function RollMessage({ msg, author }: { msg: ChatMsg; author: ChatAuthor | undefined }) {
  const p = parseRoll(msg.content);
  if (!p) return <p className={styles.text}>Rolagem inválida.</p>;
  return (
    <div className={styles.roll}>
      <RollCard
        roller={p.character?.name ?? author?.display_name ?? "Alguém"}
        label={p.label}
        formula={p.formula}
        dice={p.dice.map((d) => ({ value: d.value, ...(d.discarded ? { discarded: true } : {}), ...(d.exploded ? { exploded: true } : {}), ...(d.success ? { success: true } : {}) }))}
        modifier={p.modifier}
        total={p.total}
        color={(p.character?.color ?? author?.color) as never}
        hidden={msg.visibility === "mestre"}
        viewerIsMaster
        critical={p.critical}
        successes={p.successes}
        band={p.faixa}
      />
    </div>
  );
}

function parseRoll(content: string): RollPayload | null {
  try {
    return JSON.parse(content) as RollPayload;
  } catch {
    return null;
  }
}
