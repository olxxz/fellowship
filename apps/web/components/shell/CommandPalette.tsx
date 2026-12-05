"use client";

import { roll } from "@fellowship/core";
import { Icon, Modal, toast, type IconName } from "@fellowship/ui";
import { Dialog } from "@base-ui/react/dialog";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { adventures } from "@/lib/adventures";
import { modLabel, useHotkey } from "@/lib/hotkeys";
import { useOptionalVoice } from "@/lib/livekit/VoiceProvider";
import { getBrowserClient } from "@/lib/supabase/client";
import { appHomeHref, appSpaceHref, campaignAppHref, editProfileHref, exploreHref, friendsHref, myProfileHref } from "@/lib/routes";
import { useShell } from "./ShellContext";
import { useAssetIndex } from "@/lib/useAssetIndex";
import styles from "./CommandPalette.module.sass";

interface Item {
  id: string;
  label: string;
  hint?: string;
  icon: IconName;
  group: string;
  run: () => void;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Paleta de comandos (Ctrl/⌘ K): ir para qualquer Cenário, canal, campanha ou aventura, ações rápidas (voz,
 * perfil) e rolar dados digitando "r 1d20+5". Também liga os atalhos globais (Alt+↑/↓, M, Ctrl+/).
 */
export function CommandPalette() {
  const router = useRouter();
  const params = useParams<{ space?: string; channel?: string }>();
  const voice = useOptionalVoice();
  const { closeDrawer } = useShell();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<{
    spaces: Array<{ id: string; name: string }>;
    channels: Array<{ id: string; name: string; space_id: string; kind: string; campaign_id: string | null }>;
    campaigns: Array<{ id: string; name: string; space_id: string }>;
  } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Números do Cenário aberto: digitar "12" ou "&12" (ou o nome) acha a entrada do compêndio ou o personagem.
  const assets = useAssetIndex(open ? params.space : undefined);

  useHotkey("mod+k", () => setOpen((o) => !o));
  useHotkey("mod+/", () => setHelp((h) => !h));
  // Ctrl/⌘ Shift F: buscar no Cenário aberto (mensagens e compêndio).
  useHotkey("mod+shift+f", () => params.space && go(`/c/${params.space}/busca`));
  // M: mutar/ativar o microfone na voz.
  useHotkey("m", () => {
    if (!voice?.current) return;
    voice.setMuted(!voice.muted);
  });
  // Alt+↑/↓: canal anterior/próximo na barra lateral.
  useHotkey(["alt+arrowup", "alt+arrowdown"], (e) => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-app-shell] nav [data-row-link]")];
    if (!links.length) return;
    const at = links.findIndex((l) => l.getAttribute("aria-current") === "page");
    const next = links[(at + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length];
    next?.click();
  });

  // Carrega Cenários, canais e campanhas ao abrir (o banco só devolve o que a pessoa vê).
  useEffect(() => {
    if (!open || data) return;
    const supabase = getBrowserClient();
    void Promise.all([
      supabase.from("spaces").select("id, name").order("name"),
      supabase.from("channels").select("id, name, space_id, kind, campaign_id").order("position"),
      supabase.from("campaigns").select("id, name, space_id").order("name"),
    ]).then(([s, c, k]) => setData({ spaces: s.data ?? [], channels: c.data ?? [], campaigns: k.data ?? [] }));
  }, [open, data]);

  function go(href: string) {
    setOpen(false);
    closeDrawer();
    router.push(href);
  }

  async function doRoll(formula: string) {
    setOpen(false);
    let result;
    try {
      result = roll(formula);
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Fórmula inválida.");
    }
    // Num canal de texto, a rolagem vai para o canal (sorteada no servidor); fora dele, só para você.
    if (params.channel) {
      const res = await fetch("/api/rolar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelId: params.channel, formula }) });
      if (res.ok) return;
    }
    toast.info(`${result.formula}: ${result.total}`, `Dados: ${result.dice.map((d) => d.value).join(", ")} (só você viu)`);
  }

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    const q = query.trim();
    const rollMatch = q.match(/^\/?r(?:olar)?\s+(.+)$/i);
    if (rollMatch) list.push({ id: "roll", label: `Rolar ${rollMatch[1]}`, hint: params.channel ? "no canal" : "só para você", icon: "dice", group: "Dados", run: () => void doRoll(rollMatch[1]!) });
    list.push(
      { id: "home", label: "Início", icon: "home", group: "Ir para", run: () => go(appHomeHref) },
      { id: "friends", label: "Amigos e mensagens", icon: "users", group: "Ir para", run: () => go(friendsHref) },
      { id: "explore", label: "Explorar Cenários", icon: "map", group: "Ir para", run: () => go(exploreHref) },
      { id: "adventures", label: "Aventuras", icon: "book", group: "Ir para", run: () => go("/a") },
      { id: "packs", label: "Pacotes", hint: "armas, itens, criaturas", icon: "box", group: "Ir para", run: () => go("/pacotes") },
      { id: "templates", label: "Modelos de ficha", hint: "fichas suas, do zero ou de um pronto", icon: "sheet", group: "Ir para", run: () => go("/modelos") },
      { id: "profile", label: "Meu perfil", icon: "users", group: "Ir para", run: () => go(myProfileHref) },
      { id: "account", label: "Configurações", hint: "perfil, notificações, voz, aparência", icon: "settings", group: "Ir para", run: () => go(editProfileHref) },
    );
    const num = q.match(/^&?(\d{1,5})$/);
    if (params.space) {
      const hits = num ? assets.filter((a) => a.number === Number(num[1])) : q.length >= 2 ? assets.filter((a) => norm(a.name).includes(norm(q.replace(/^&/, "")))).slice(0, 6) : [];
      for (const a of hits)
        list.push({
          id: `as:${a.type}:${a.id}`,
          label: `nº${a.number} ${a.name}`,
          hint: a.type === "entrada" ? "Compêndio" : "Personagem",
          icon: a.type === "entrada" ? "book" : "person",
          group: "Do Cenário",
          run: () => go(a.type === "entrada" ? `/c/${params.space}/compendio?n=${a.number}` : `/c/${params.space}/k/${a.campaignId}/personagens/${a.id}`),
        });
    }
    if (params.space && q.length >= 2 && !num && !rollMatch)
      list.push({
        id: "search",
        label: `Buscar “${q}” neste Cenário`,
        hint: "mensagens e compêndio",
        icon: "map",
        group: "Do Cenário",
        run: () => go(`/c/${params.space}/busca?q=${encodeURIComponent(q)}`),
      });
    const spaceName = new Map((data?.spaces ?? []).map((s) => [s.id, s.name]));
    for (const s of data?.spaces ?? []) {
      list.push({ id: `s:${s.id}`, label: s.name, hint: "Cenário", icon: "flag", group: "Cenários", run: () => go(appSpaceHref(s.id)) });
      list.push({ id: `cp:${s.id}`, label: `Compêndio de ${s.name}`, icon: "book", group: "Cenários", run: () => go(`/c/${s.id}/compendio`) });
    }
    for (const k of data?.campaigns ?? [])
      list.push({ id: `k:${k.id}`, label: k.name, hint: `Mesa · ${spaceName.get(k.space_id) ?? ""}`, icon: "dice", group: "Campanhas", run: () => go(campaignAppHref(k.space_id, k.id)) });
    for (const c of data?.channels ?? []) {
      if (c.campaign_id) continue;
      const voiceKind = c.kind === "voz" || c.kind === "voz_dinamica";
      list.push({ id: `c:${c.id}`, label: c.name, hint: spaceName.get(c.space_id), icon: voiceKind ? "mic" : "chat", group: "Canais", run: () => go(appSpaceHref(c.space_id, c.id)) });
    }
    for (const a of adventures) list.push({ id: `a:${a.id}`, label: a.titulo, hint: "Aventura solo", icon: "book", group: "Aventuras", run: () => go(`/a/${a.id}`) });
    if (voice?.current) {
      list.push({
        id: "mute",
        label: voice.muted ? "Ativar microfone" : "Mutar microfone",
        hint: "M",
        icon: voice.muted ? "mic" : "micOff",
        group: "Voz",
        run: () => (setOpen(false), voice.setMuted(!voice.muted)),
      });
      list.push({ id: "leave", label: `Sair da voz (${voice.current.name})`, icon: "leave", group: "Voz", run: () => (setOpen(false), voice.leave()) });
    }
    list.push({ id: "help-dice", label: "Fórmulas de dados", hint: "kh, kl, contas, onde usar", icon: "dice", group: "Ajuda", run: () => go("/ajuda/dados") });
    list.push({ id: "help", label: "Atalhos de teclado", hint: `${modLabel()} /`, icon: "menu", group: "Ajuda", run: () => (setOpen(false), setHelp(true)) });
    if (!q || rollMatch) return list;
    if (num && list.some((it) => it.group === "Do Cenário")) return list.filter((it) => it.group === "Do Cenário");
    const tokens = norm(q).split(/\s+/);
    return list.filter((it) => tokens.every((t) => norm(`${it.label} ${it.hint ?? ""} ${it.group}`).includes(t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, data, voice?.current, voice?.muted, params.channel, assets]);

  const visible = items.slice(0, 60);
  const safeIndex = Math.min(index, Math.max(0, visible.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  let lastGroup = "";
  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) {
            setQuery("");
            setIndex(0);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className={styles.backdrop} />
          <Dialog.Popup className={styles.popup} aria-label="Paleta de comandos">
            <div className={styles.search}>
              <Icon name="map" size={18} />
              <input
                autoFocus
                className={styles.input}
                value={query}
                placeholder="Ir para… ou r 1d20+5 para rolar"
                aria-label="Procurar ou digitar um comando"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIndex((i) => Math.min(i + 1, visible.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIndex((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    visible[safeIndex]?.run();
                  }
                }}
              />
              <kbd className={styles.kbd}>Esc</kbd>
            </div>
            <div className={styles.list} ref={listRef} role="listbox" aria-label="Resultados">
              {visible.length === 0 && <p className={styles.empty}>Nada encontrado.</p>}
              {visible.map((it, i) => {
                const header = it.group !== lastGroup ? <p className={styles.group}>{it.group}</p> : null;
                lastGroup = it.group;
                return (
                  <div key={it.id}>
                    {header}
                    <button type="button" role="option" aria-selected={i === safeIndex} data-index={i} className={styles.item} onMouseMove={() => setIndex(i)} onClick={() => it.run()}>
                      <Icon name={it.icon} size={16} />
                      <span className={styles.label}>{it.label}</span>
                      {it.hint && <span className={styles.hint}>{it.hint}</span>}
                    </button>
                  </div>
                );
              })}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Modal open={help} onOpenChange={setHelp} title="Atalhos de teclado">
        <dl className={styles.shortcuts}>
          {[
            [`${modLabel()} K`, "Paleta de comandos: ir para qualquer lugar, rolar dados (r 1d20+5)"],
            ["Alt ↑ / Alt ↓", "Canal anterior / próximo"],
            ["M", "Mutar ou ativar o microfone (na voz)"],
            ["Esc", "Fechar o que estiver aberto"],
            ["D · F · C", "Na Mesa: dados, ficha, mostrar/esconder o chat"],
            ["I", "Na Mesa: modo imersivo (esconde as barras; Esc sai)"],
            [`${modLabel()} D · ${modLabel()} Shift D`, "Na Mesa: rolagem rápida / oculta (escreve a fórmula)"],
            [`${modLabel()} B`, "Na Mesa: marcador rápido (o momento da sessão)"],
            [`${modLabel()} Shift B`, "Na Mesa: marcador com tipo e texto"],
            [`${modLabel()} Alt B`, "Na Mesa (mestre): começou / terminou de verdade"],
            ["N · Shift N", "No combate (mestre): próximo turno / anterior"],
            ["&12 ou &nome", "No chat: mencionar algo do Cenário pelo nº"],
            ["/o · /s nome", "Na Mesa: falar fora do jogo / sussurrar"],
            ["Alt + clique", "No mapa: chamar atenção num ponto"],
            ["Roda · pinça", "No mapa: zoom (arraste o fundo para mover)"],
            ["1 – 9", "Nas aventuras: escolher a opção"],
            [`${modLabel()} Shift F`, "Buscar no Cenário (mensagens e compêndio)"],
            [`${modLabel()} /`, "Esta lista"],
          ].map(([k, v]) => (
            <div key={k} className={styles.shortcut}>
              <dt>
                <kbd className={styles.kbd}>{k}</kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Modal>
    </>
  );
}
