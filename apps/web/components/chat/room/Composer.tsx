"use client";

import { Avatar, Icon, IconButton, Popover, toast } from "@fellowship/ui";
import type { Sticker } from "@fellowship/db";
import { useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import type { ChatAuthor } from "@/lib/chat/source";
import { useParams } from "next/navigation";
import { useAssetIndex, type AssetRef } from "@/lib/useAssetIndex";
import { formatSize, MAX_ATTACHMENT } from "@/lib/upload";
import { EmojiPicker } from "./EmojiPicker";
import styles from "./ChatRoom.module.sass";

interface Draft {
  id: string;
  file: File;
  preview?: string;
}

export interface ComposerProps {
  placeholder: string;
  authors: Record<string, ChatAuthor>;
  meId: string;
  stickers: Sticker[];
  replyTo: { name: string; text: string } | null;
  onCancelReply: () => void;
  /** Envia texto e arquivos; resolve quando gravou (ou rejeita com a mensagem de erro). */
  onSend: (text: string, files: File[]) => Promise<void>;
  onSticker: (sticker: Sticker) => void;
  /** Seta para cima com o campo vazio: editar a última mensagem própria. */
  onEditLast: () => void;
  /** Rolagem (sorteada no servidor). Sem ela, o botão de dados não aparece. */
  onRoll?: (formula: string, opts: { label?: string; hidden?: boolean; characterId?: string | null }) => Promise<void>;
  /** Personagens por quem a pessoa pode rolar (na campanha). */
  rollAs?: Array<{ id: string; name: string }>;
  /** Comandos de quem hospeda o chat (a Mesa: /r, /add…). null: não é comando, segue como mensagem; true: feito. */
  onCommand?: (text: string) => Promise<boolean | null>;
}

export function Composer({ placeholder, authors, meId, stickers, replyTo, onCancelReply, onSend, onSticker, onEditLast, onRoll, rollAs = [], onCommand }: ComposerProps) {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sending, setSending] = useState(false);
  const [mention, setMention] = useState<{ query: string; start: number; index: number } | null>(null);
  // &: algo do Cenário pelo nº ou pelo nome (entrada do compêndio ou personagem).
  const [assetQuery, setAssetQuery] = useState<{ query: string; start: number; index: number } | null>(null);
  const { space } = useParams<{ space?: string }>();
  const assets = useAssetIndex(assetQuery ? space : undefined);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const hintId = useId();

  useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);
  // Libera as prévias locais das imagens ao tirar ou enviar.
  useEffect(() => () => drafts.forEach((d) => d.preview && URL.revokeObjectURL(d.preview)), [drafts]);

  const candidates = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    return Object.values(authors)
      .filter((a) => a.id !== meId && (a.username.startsWith(q) || a.display_name.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [mention, authors, meId]);

  const assetCandidates = useMemo(() => {
    if (!assetQuery) return [];
    const q = assetQuery.query.toLowerCase();
    const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return assets.filter((a) => !q || String(a.number).startsWith(q) || norm(a.name).includes(norm(q))).slice(0, 7);
  }, [assetQuery, assets]);

  function pickAsset(a: AssetRef) {
    if (!assetQuery) return;
    const el = input.current!;
    const caret = el.selectionStart;
    const token = `&${a.number} `;
    setText(`${text.slice(0, assetQuery.start)}${token}${text.slice(caret)}`);
    setAssetQuery(null);
    requestAnimationFrame(() => {
      const pos = assetQuery.start + token.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  function addFiles(list: FileList | File[]) {
    const files = [...list];
    const tooBig = files.find((f) => f.size > MAX_ATTACHMENT);
    if (tooBig) toast.error(`${tooBig.name} passa de 25 MB.`);
    const ok = files.filter((f) => f.size <= MAX_ATTACHMENT).slice(0, 10 - drafts.length);
    setDrafts((d) => [...d, ...ok.map((file) => ({ id: crypto.randomUUID(), file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined }))]);
    input.current?.focus();
  }

  function resize(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  function onChange(value: string, caret: number) {
    setText(value);
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)@([a-z0-9_.]{0,20})$/i);
    setMention(m ? { query: m[2]!, start: caret - m[2]!.length - 1, index: 0 } : null);
    const am = before.match(/(^|[\s(])&([^\s&]{0,30})$/);
    setAssetQuery(am ? { query: am[2]!, start: caret - am[2]!.length - 1, index: 0 } : null);
  }

  function pickMention(a: ChatAuthor) {
    if (!mention) return;
    const el = input.current!;
    const caret = el.selectionStart;
    const next = `${text.slice(0, mention.start)}@${a.username} ${text.slice(caret)}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + a.username.length + 2;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  function insertAtCaret(value: string) {
    const el = input.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + value + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + value.length, start + value.length);
    });
  }

  async function send() {
    const content = text.trim();
    if ((!content && drafts.length === 0) || sending) return;
    if (content.length > 4000) return toast.error("A mensagem passou de 4000 caracteres.");
    setSending(true);
    try {
      if (onCommand && !drafts.length && content.startsWith("/")) {
        const done = await onCommand(content);
        if (done !== null) {
          if (done) {
            setText("");
            if (input.current) input.current.style.height = "auto";
          }
          return;
        }
      }
      // "/r 1d20+5 Percepção" rola em vez de mandar texto.
      const cmd = onRoll && !drafts.length ? content.match(/^\/(?:r|rolar|roll)\s+(\S+(?:\s*[-+*/x]\s*\S+)*)\s*(.*)$/i) : null;
      if (cmd) {
        await onRoll!(cmd[1]!, { label: cmd[2] || undefined, characterId: rollAs[0]?.id ?? null });
        setText("");
        if (input.current) input.current.style.height = "auto";
        return;
      }
      await onSend(content, drafts.map((d) => d.file));
      setText("");
      setDrafts([]);
      if (input.current) input.current.style.height = "auto";
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar. Confira a conexão e tente de novo.");
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (assetQuery && assetCandidates.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setAssetQuery({ ...assetQuery, index: (assetQuery.index + d + assetCandidates.length) % assetCandidates.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickAsset(assetCandidates[assetQuery.index]!);
        return;
      }
      if (e.key === "Escape") return setAssetQuery(null);
    }
    if (mention && candidates.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setMention({ ...mention, index: (mention.index + d + candidates.length) % candidates.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickMention(candidates[mention.index]!);
        return;
      }
      if (e.key === "Escape") return setMention(null);
    }
    if (e.key === "Escape" && replyTo) return onCancelReply();
    if (e.key === "ArrowUp" && !text) {
      e.preventDefault();
      onEditLast();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...e.clipboardData.files];
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  }

  const dropHandlers = {
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        setDragging(true);
      }
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    },
  };

  return (
    <div className={styles.composer} {...dropHandlers}>
      {replyTo && (
        <div className={styles.replyBar}>
          <Icon name="reply" size={14} />
          <span>
            Respondendo a <strong>{replyTo.name}</strong>: {replyTo.text}
          </span>
          <IconButton icon="close" label="Cancelar resposta" variant="ghost" onClick={onCancelReply} />
        </div>
      )}
      {drafts.length > 0 && (
        <ul className={styles.tray} aria-label="Arquivos para enviar">
          {drafts.map((d) => (
            <li key={d.id} className={styles.trayItem}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {d.preview ? <img src={d.preview} alt="" /> : <Icon name="sheet" size={22} />}
              <span className={styles.trayName}>{d.file.name}</span>
              <span className={styles.fileSize}>{formatSize(d.file.size)}</span>
              <button type="button" className={styles.trayRemove} aria-label={`Tirar ${d.file.name}`} onClick={() => setDrafts((all) => all.filter((x) => x.id !== d.id))}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={`${styles.box} ${dragging ? styles.boxDragging : ""}`}>
        <button type="button" className={styles.toolButton} aria-label="Anexar arquivos" title="Anexar arquivos" onClick={() => fileInput.current?.click()}>
          <Icon name="paperclip" size={20} />
        </button>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => e.target.files && (addFiles(e.target.files), (e.target.value = ""))} />
        <div className={styles.inputWrap}>
          {assetQuery && assetCandidates.length > 0 && (
            <ul className={styles.mentionList} role="listbox" aria-label="Mencionar do Cenário">
              {assetCandidates.map((a, i) => (
                <li key={`${a.type}-${a.id}`} role="option" aria-selected={i === assetQuery.index}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickAsset(a)}>
                    <Avatar name={a.name} src={a.image ?? undefined} color={a.color} size={24} />
                    <span>{a.name}</span>
                    <span className={styles.fileSize}>nº{a.number}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {mention && candidates.length > 0 && (
            <ul className={styles.mentionList} role="listbox" aria-label="Mencionar">
              {candidates.map((a, i) => (
                <li key={a.id} role="option" aria-selected={i === mention.index}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickMention(a)}>
                    <Avatar name={a.display_name} src={a.avatar_url ?? undefined} color={a.color} size={24} />
                    <span>{a.display_name}</span>
                    <span className={styles.fileSize}>@{a.username}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <textarea
            ref={input}
            className={styles.input}
            rows={1}
            value={text}
            placeholder={placeholder}
            aria-label={placeholder}
            aria-describedby={hintId}
            maxLength={4000}
            onChange={(e) => {
              onChange(e.target.value, e.target.selectionStart);
              resize(e.target);
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
          />
        </div>
        {stickers.length > 0 && (
          <Popover.Root>
            <Popover.Trigger className={styles.toolButton} aria-label="Figurinhas" title="Figurinhas">
              <Icon name="gallery" size={18} />
            </Popover.Trigger>
            <Popover.Popup side="top" align="end" title="Figurinhas">
              <div className={styles.stickerGrid}>
                {stickers.map((s) => (
                  <Popover.Close key={s.id} className={styles.stickerCell} onClick={() => onSticker(s)} aria-label={s.name} title={s.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.url} alt="" loading="lazy" />
                  </Popover.Close>
                ))}
              </div>
            </Popover.Popup>
          </Popover.Root>
        )}
        {onRoll && <DiceButton onRoll={onRoll} rollAs={rollAs} />}
        <EmojiPicker label="Emoji" onPick={insertAtCaret} />
        <IconButton
          icon="send"
          label="Enviar"
          variant={text.trim() || drafts.length ? "primary" : "secondary"}
          loading={sending}
          onClick={() => void send()}
        />
      </div>
      <p className={styles.hint} id={hintId}>
        Enter envia · Shift+Enter quebra a linha · @ menciona · ||texto|| esconde · cole ou arraste arquivos
      </p>
    </div>
  );
}

const QUICK = ["d4", "d6", "d8", "d10", "d12", "d20", "d100", "2d20kh1"];

/** Rolador: dados rápidos, fórmula livre, rótulo, "rolar como" e rolagem oculta (só o mestre vê). */
function DiceButton({ onRoll, rollAs }: { onRoll: NonNullable<ComposerProps["onRoll"]>; rollAs: Array<{ id: string; name: string }> }) {
  const [formula, setFormula] = useState("1d20");
  const [label, setLabel] = useState("");
  const [hidden, setHidden] = useState(false);
  const [as, setAs] = useState<string>(rollAs[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const go = async (f: string) => {
    setBusy(true);
    try {
      await onRoll(f, { label: label.trim() || undefined, hidden, characterId: as || null });
      setLabel("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível rolar.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.toolButton} aria-label="Rolar dados" title="Rolar dados">
        <Icon name="dice" size={20} />
      </Popover.Trigger>
      <Popover.Popup side="top" align="end" title="Rolar dados">
        <div className={styles.rollPanel}>
          <div className={styles.rollDice}>
            {QUICK.map((d) => (
              <button key={d} type="button" disabled={busy} onClick={() => void go(d.startsWith("d") ? `1${d}` : d)}>
                {d === "2d20kh1" ? "Vant." : d}
              </button>
            ))}
          </div>
          <form
            className={styles.rollPanel}
            onSubmit={(e) => {
              e.preventDefault();
              void go(formula);
            }}
          >
            <input className={styles.rollInput} value={formula} onChange={(e) => setFormula(e.target.value)} aria-label="Fórmula" placeholder="1d20+5, 2d6x3, 4d6dl1…" />
            <input className={styles.rollInput} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} aria-label="Rótulo" placeholder="O que é (Percepção, Ataque…)" />
            {rollAs.length > 0 && (
              <select className={styles.rollInput} value={as} onChange={(e) => setAs(e.target.value)} aria-label="Rolar como">
                <option value="">Como eu mesmo</option>
                {rollAs.map((c) => (
                  <option key={c.id} value={c.id}>
                    Como {c.name}
                  </option>
                ))}
              </select>
            )}
            <label className={styles.rollRow}>
              <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
              Oculta (só você e o mestre veem)
            </label>
            <IconButton icon="dice" label="Rolar" variant="primary" loading={busy} type="submit" />
          </form>
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}
