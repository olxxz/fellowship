import { Button, ButtonLink } from "@fellowship/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { AppearanceSettings } from "@/components/account/AppearanceSettings";
import { NotificationsToggle } from "@/components/account/NotificationsToggle";
import { ProfileForm } from "@/components/account/ProfileForm";
import { SettingsTabs } from "@/components/account/SettingsTabs";
import styles from "@/components/account/Settings.module.sass";
import { VoiceSettingsSection } from "@/components/account/VoiceSettingsSection";
import { ContentHeader } from "@/components/shell/ContentHeader";
import { requireAccount } from "@/lib/app/queries";

export const metadata: Metadata = { title: "Configurações" };

const TABS = ["perfil", "notificacoes", "voz", "aparencia", "conta"] as const;

/** Configurações da conta: perfil, notificações, voz e vídeo, aparência e conta, em abas. */
export default async function ContaPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { profile, user } = await requireAccount("/conta");
  const { aba } = await searchParams;
  const usesPassword = user.app_metadata?.providers?.includes("email");
  const initial = (TABS as readonly string[]).includes(aba ?? "") ? aba! : "perfil";
  return (
    <>
      <ContentHeader icon="settings" title="Configurações" />
      <main className={styles.page}>
        <div className={styles.inner}>
          <SettingsTabs
            initial={initial}
            tabs={[
              {
                id: "perfil",
                label: "Perfil",
                content: (
                  <div className={styles.section}>
                    <p className={styles.lead}>Como você aparece para o grupo, fora dos personagens.</p>
                    <ProfileForm profile={profile} />
                  </div>
                ),
              },
              { id: "notificacoes", label: "Notificações", content: <NotificationsToggle /> },
              { id: "voz", label: "Voz e vídeo", content: <VoiceSettingsSection /> },
              { id: "aparencia", label: "Aparência", content: <AppearanceSettings /> },
              {
                id: "conta",
                label: "Conta",
                content: (
                  <div className={styles.section}>
                    <p className={styles.help}>
                      Entrou como {user.email}
                      {usesPassword ? "." : ", pelo Google."}
                    </p>
                    <div className={styles.actions}>
                      {usesPassword && (
                        <ButtonLink href="/recuperar-senha" linkAs={Link}>
                          Trocar senha
                        </ButtonLink>
                      )}
                      <form action="/auth/sair" method="post">
                        <Button type="submit" variant="danger" icon="doorOpen">
                          Sair da conta
                        </Button>
                      </form>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </main>
    </>
  );
}
