"use client";

import { Button, Modal, toast } from "@fellowship/ui";
import { useState, useTransition } from "react";
import { mestrarAventuraAction } from "@/lib/app/campaign-actions";
import styles from "@/components/account/Settings.module.sass";

/**
 * "Mestrar com o grupo": a aventura vira uma campanha num Cenário seu. Personagens, itens e lugares entram no
 * compêndio (com a arte em ASCII da aventura ou sem, para você pôr as suas imagens) e o roteiro abre para você.
 */
export function MestrarButton({ adventureId, title, spaces }: { adventureId: string; title: string; spaces: Array<{ id: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const [name, setName] = useState(title);
  const [arte, setArte] = useState(true);
  const [pending, start] = useTransition();

  return (
    <>
      <Button icon="users" onClick={() => setOpen(true)}>
        Mestrar com o grupo
      </Button>
      <Modal open={open} onOpenChange={setOpen} title="Mestrar com o grupo" description="Vira uma campanha num Cenário seu. Você recebe o roteiro; os jogadores, a mesa.">
        {spaces.length === 0 ? (
          <p className={styles.help}>Você ainda não tem um Cenário onde possa criar campanhas. Crie um Cenário e volte aqui.</p>
        ) : (
          <form
            className={styles.dialogSection}
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await mestrarAventuraAction({ adventureId, spaceId, name, arte });
                if (r?.error) toast.error(r.error);
              });
            }}
          >
            <label className={styles.field}>
              <span className={styles.label}>Cenário</span>
              <select className={styles.input} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
                {spaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Nome da campanha</span>
              <input className={styles.input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </label>
            <fieldset className={styles.kinds}>
              <legend className={styles.label} style={{ marginBottom: "var(--space-2)" }}>
                Arte
              </legend>
              <label className={styles.kind}>
                <input type="radio" name="arte" checked={arte} onChange={() => setArte(true)} />
                <span className={styles.kindText}>
                  <strong>A da aventura</strong>
                  <span className={styles.help}>Personagens, itens e lugares chegam com as ilustrações em ASCII. Dá para trocar qualquer uma depois.</span>
                </span>
              </label>
              <label className={styles.kind}>
                <input type="radio" name="arte" checked={!arte} onChange={() => setArte(false)} />
                <span className={styles.kindText}>
                  <strong>A minha</strong>
                  <span className={styles.help}>Chegam sem ilustração, para você pôr as suas imagens no compêndio.</span>
                </span>
              </label>
            </fieldset>
            <p className={styles.help}>Tudo entra escondido no compêndio: você revela para os jogadores quando aparecer na história.</p>
            <div className={styles.actions}>
              <Button type="submit" variant="primary" icon="dice" loading={pending} loadingLabel="Preparando…">
                Criar campanha
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
