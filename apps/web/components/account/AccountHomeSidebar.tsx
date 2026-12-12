"use client";

import { Avatar, ChannelCategory, ChannelRow, cx } from "@fellowship/ui";
import { useCallback, useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PendingLink } from "@/components/nav/PendingLink";
import { useShell } from "@/components/shell/ShellContext";
import styles from "@/components/shell/Sidebar.module.sass";
import { appHomeHref, createSpaceHref, dmHref, exploreHref, packsHref, friendsHref, templatesHref } from "@/lib/routes";

export interface SidebarFriend {
  id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  color: string;
}

/** Barra do Início: área pessoal, Explorar, amigos e as conversas diretas. */
export function AccountHomeSidebar({ friends, incoming, initialUnread }: { friends: SidebarFriend[]; incoming: number; initialUnread: Record<string, number> }) {
  const [unread, setUnread] = useState(initialUnread);
  const load = useCallback(async () => {
    const { data } = await getBrowserClient().rpc("direct_unread");
    if (data) setUnread(Object.fromEntries((data as { other_id: string; unread: number }[]).map((r) => [r.other_id, r.unread])));
  }, []);
  // Conversas diretas: atualiza a cada 15 s, ao voltar para a aba e ao ler uma conversa.
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 15_000);
    const onRead = () => setTimeout(() => void load(), 400);
    window.addEventListener("fellowship:read", onRead);
    return () => {
      clearInterval(t);
      window.removeEventListener("fellowship:read", onRead);
    };
  }, [load]);
  const path = usePathname();
  const { closeDrawer } = useShell();
  return (
    <div className={styles.sidebar}>
      <div className={styles.scroll}>
        <ChannelCategory name="Início">
          <ChannelRow icon="home" name="Seus Cenários" href={appHomeHref} linkAs={PendingLink} active={path === appHomeHref} onClick={closeDrawer} />
          <ChannelRow icon="map" name="Explorar" href={exploreHref} linkAs={PendingLink} active={path === exploreHref} onClick={closeDrawer} />
          <ChannelRow icon="box" name="Pacotes" href={packsHref} linkAs={PendingLink} active={path.startsWith(packsHref)} onClick={closeDrawer} />
          <ChannelRow icon="sheet" name="Modelos de ficha" href={templatesHref} linkAs={PendingLink} active={path.startsWith(templatesHref)} onClick={closeDrawer} />
          <ChannelRow icon="anvil" name="Forja" href="/forja" linkAs={PendingLink} active={path.startsWith("/forja")} onClick={closeDrawer} />
          <ChannelRow
            icon="users"
            name="Amigos"
            href={friendsHref}
            linkAs={PendingLink}
            active={path === friendsHref}
            onClick={closeDrawer}
            unread={incoming > 0}
            meta={incoming > 0 ? `${incoming} ${incoming === 1 ? "pedido" : "pedidos"}` : undefined}
          />
          <ChannelRow icon="plus" name="Criar Cenário" href={createSpaceHref} linkAs={PendingLink} active={path === createSpaceHref} onClick={closeDrawer} />
          {/* O que está em teste (as aventuras, a Mesa nova): fora da casca do app. */}
          <ChannelRow icon="book" name="Laboratório" href="/lab" linkAs={PendingLink} active={false} onClick={closeDrawer} />
        </ChannelCategory>
        <ChannelCategory name="Mensagens diretas">
          {friends.length === 0 ? (
            <p className={styles.note}>
              Adicione amigos em <Link href={friendsHref}>Amigos</Link> para conversar.
            </p>
          ) : (
            friends.map((f) => {
              const href = dmHref(f.username);
              return (
                <PendingLink key={f.id} href={href} className={cx(styles.dmRow, path === href && styles.dmRowActive, path !== href && (unread[f.id] ?? 0) > 0 && styles.dmRowUnread)} aria-current={path === href ? "page" : undefined} onClick={closeDrawer}>
                  <Avatar name={f.display_name} src={f.avatar_url ?? undefined} color={f.color} size={28} />
                  <span className={styles.dmName}>{f.display_name}</span>
                  {path !== href && (unread[f.id] ?? 0) > 0 && <span className={styles.mentionBadge}>{unread[f.id]}</span>}
                </PendingLink>
              );
            })
          )}
        </ChannelCategory>
      </div>
    </div>
  );
}
