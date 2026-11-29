"use client";

import {
  ChannelCategory,
  ChannelRow,
  ContextMenu,
  Icon,
  Menu,
  playerColorStyle,
  toast,
} from "@fellowship/ui";
import { useState } from "react";
import type { VoicePerson } from "@/lib/livekit/VoiceProvider";
import { usePathname, useRouter } from "next/navigation";
import { PendingLink } from "@/components/nav/PendingLink";
import { VoicePeople } from "@/components/account/VoicePeople";
import { useShell } from "@/components/shell/ShellContext";
import styles from "@/components/shell/Sidebar.module.sass";
import type { SpaceCampaign } from "@/lib/app/queries";
import { appSpaceHref, campaignAppHref } from "@/lib/routes";

/**
 * Barra da campanha (como no protótipo): entra no lugar da barra do Cenário, com botão de voltar.
 * Sessão: Mesa, Ingame e Outgame. Ferramentas: fichas, sessões, membros e ajustes.
 */
export function CampaignSidebar({
  spaceId,
  spaceName,
  campaign,
  voicePeople,
}: {
  spaceId: string;
  spaceName: string;
  campaign: SpaceCampaign;
  voicePeople: VoicePerson[];
}) {
  const path = usePathname();
  const router = useRouter();
  const { closeDrawer } = useShell();
  const [target, setTarget] = useState<{ href: string; name: string } | null>(
    null,
  );
  const texts = campaign.channels.filter((c) => c.kind === "texto");
  const [ingame, outgame] = texts;
  const master = campaign.myRole === "mestre";
  const base = campaignAppHref(spaceId, campaign.id);

  const row = (
    href: string,
    icon: Parameters<typeof ChannelRow>[0]["icon"],
    name: string,
    meta?: string,
  ) => (
    <div
      key={href}
      data-ctx-href={href}
      data-ctx-name={name}
      className={styles.contextArea}
    >
      <ChannelRow
        icon={icon}
        name={name}
        href={href}
        linkAs={PendingLink}
        onClick={closeDrawer}
        active={path === href || (href !== base && path.startsWith(`${href}/`))}
        meta={meta}
        metaTone="mesa"
      />
    </div>
  );

  function copy(href: string) {
    void navigator.clipboard?.writeText(`${location.origin}${href}`).then(
      () => toast.success("Link copiado"),
      () => toast.error("Não foi possível copiar."),
    );
  }
  function go(href: string) {
    closeDrawer();
    router.push(href);
  }

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={<div className={styles.contextArea} />}
        onContextMenuCapture={(e: React.MouseEvent) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-ctx-href]",
          );
          setTarget(
            el
              ? { href: el.dataset.ctxHref!, name: el.dataset.ctxName! }
              : null,
          );
        }}
      >
        <header
          className={styles.banner}
          style={playerColorStyle(
            campaign.color,
            campaign.banner_url
              ? {
                  ["--banner-image" as string]: `url("${campaign.banner_url}")`,
                }
              : undefined,
          )}
          data-image={campaign.banner_url ? "" : undefined}
        >
          <PendingLink
            className={styles.back}
            href={appSpaceHref(spaceId)}
            onClick={closeDrawer}
          >
            <Icon name="back" size={16} />
            {spaceName}
          </PendingLink>
          <h2 className={styles.bannerName}>{campaign.name}</h2>
          {campaign.session ? (
            <p className={`${styles.bannerSub} ${styles.live}`}>
              <span className={styles.liveDot} aria-hidden="true" />
              Ao vivo · Sessão {campaign.session.number}
            </p>
          ) : (
            <p className={styles.bannerSub}>
              {master
                ? "Abra a sessão na Mesa quando o grupo chegar."
                : "Nenhuma sessão agora."}
            </p>
          )}
        </header>
        <div className={styles.scroll}>
          {campaign.myRole && (
            <ChannelCategory name="Sessão">
              <div>
                {row(
                  base,
                  "dice",
                  "Mesa",
                  voicePeople.length
                    ? `${voicePeople.length} na voz`
                    : undefined,
                )}
                <VoicePeople people={voicePeople} />
              </div>
              {ingame &&
                row(
                  campaignAppHref(spaceId, campaign.id, ingame.id),
                  "quote",
                  "Ingame",
                )}
              {outgame &&
                row(
                  campaignAppHref(spaceId, campaign.id, outgame.id),
                  "chat",
                  "Outgame",
                )}
            </ChannelCategory>
          )}
          <ChannelCategory name="Ferramentas">
            {campaign.myRole &&
              row(
                campaignAppHref(spaceId, campaign.id, "personagens"),
                "sheet",
                "Fichas",
              )}
            {campaign.myRole &&
              row(
                campaignAppHref(spaceId, campaign.id, "sessoes"),
                "book",
                "Sessões",
              )}
            {row(
              campaignAppHref(spaceId, campaign.id, "membros"),
              "users",
              "Membros",
            )}
            {master &&
              row(
                campaignAppHref(spaceId, campaign.id, "ajustes"),
                "settings",
                "Ajustes",
              )}
          </ChannelCategory>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Popup>
        {target ? (
          <>
            <Menu.Item icon="doorOpen" onClick={() => go(target.href)}>
              Abrir {target.name}
            </Menu.Item>
            {target.href === base && (
              <Menu.Item
                icon="immersive"
                onClick={() => go(`${base}?imersivo=1`)}
              >
                Abrir a Mesa no modo imersivo
              </Menu.Item>
            )}
            <Menu.Item
              icon="screen"
              onClick={() => window.open(target.href, "_blank", "noopener")}
            >
              Abrir em nova aba
            </Menu.Item>
            <Menu.Item icon="link" onClick={() => copy(target.href)}>
              Copiar link
            </Menu.Item>
          </>
        ) : (
          <>
            {campaign.myRole && (
              <Menu.Item icon="dice" onClick={() => go(base)}>
                Abrir a Mesa
              </Menu.Item>
            )}
            <Menu.Item icon="link" onClick={() => copy(base)}>
              Copiar link da campanha
            </Menu.Item>
            {master && (
              <Menu.Item
                icon="settings"
                onClick={() =>
                  go(campaignAppHref(spaceId, campaign.id, "ajustes"))
                }
              >
                Ajustes da campanha
              </Menu.Item>
            )}
            <Menu.Separator />
            <Menu.Item icon="back" onClick={() => go(appSpaceHref(spaceId))}>
              Voltar para {spaceName}
            </Menu.Item>
          </>
        )}
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );
}
