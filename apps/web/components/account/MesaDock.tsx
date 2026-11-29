"use client";

import { Icon, IconButton, playerColorStyle } from "@fellowship/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styles from "@/components/shell/UserPanel.module.sass";
import { setCurrentMesa, useCurrentMesa } from "@/lib/currentMesa";
import { useOptionalVoice } from "@/lib/livekit/VoiceProvider";
import { appSpaceHref, campaignAppHref } from "@/lib/routes";

/** Acima do perfil: a Mesa em que você está jogando (mesmo fora da voz). Um clique volta; o botão sai da sessão. */
export function MesaDock() {
  const mesa = useCurrentMesa();
  const voice = useOptionalVoice();
  const router = useRouter();
  const path = usePathname();
  if (!mesa) return null;
  const href = campaignAppHref(mesa.spaceId, mesa.campaignId);
  const here = path === href;
  return (
    <div className={styles.mesaBar} style={playerColorStyle(mesa.color)}>
      <Link href={href} className={styles.mesaLink} aria-current={here ? "page" : undefined} title={here ? "Você está na Mesa" : "Voltar para a Mesa"}>
        <Icon name="dice" size={18} className={styles.mesaIcon} />
        <span className={styles.who}>
          <span className={styles.mesaState}>Sessão {mesa.session} · na Mesa</span>
          <span className={styles.status}>{mesa.name}</span>
        </span>
      </Link>
      <IconButton
        icon="doorOpen"
        variant="danger"
        label="Sair da sessão"
        onClick={() => {
          // Sair da sessão também sai da voz da Mesa (a voz de outro canal continua).
          if (voice?.current && voice.current.id === mesa.voiceChannelId) voice.leave();
          setCurrentMesa(null);
          if (here) router.push(appSpaceHref(mesa.spaceId));
        }}
      />
    </div>
  );
}
