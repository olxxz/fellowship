"use client";

import { HoverCard } from "@fellowship/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { userHref } from "@/lib/routes";
import { ProfileCardView, type ProfileCardData } from "./ProfileCardView";
import styles from "./AuthorLink.module.sass";

/** Retrato ou nome de quem escreveu: clicar abre o perfil; parar o mouse em cima mostra o cartão. */
export function AuthorLink({ author, part, children }: { author: { display_name: string; username: string; avatar_url: string | null; color: string; bio?: string | null; banner_url?: string | null }; part: "avatar" | "name"; children: ReactNode }) {
  const href = userHref(author.username);
  const profile: ProfileCardData = { display_name: author.display_name, username: author.username, avatar_url: author.avatar_url, color: author.color, bio: author.bio ?? null, banner_url: author.banner_url ?? null };
  return (
    <HoverCard trigger={children} href={href} label={`Perfil de ${author.display_name}`} side="right" triggerClassName={part === "avatar" ? styles.avatar : styles.name} render={<Link href={href} />}>
      <ProfileCardView profile={profile} compact />
    </HoverCard>
  );
}
