"use client";

import { useOptionalVoice } from "@/lib/livekit/VoiceProvider";
import { VoiceSettingsPanel } from "@/lib/livekit/VoiceSettingsDialog";
import styles from "./Settings.module.sass";

/** Voz e vídeo dentro das Configurações (o mesmo painel do diálogo da voz). */
export function VoiceSettingsSection() {
  const voice = useOptionalVoice();
  if (!voice?.enabled) return <p className={styles.help}>A voz não está ligada neste app.</p>;
  return <VoiceSettingsPanel />;
}
