"use client";

import { Button, ColorPicker, Modal, toast } from "@fellowship/ui";
import type { CampaignSystem } from "@fellowship/db";
import { useEffect, useState, useTransition } from "react";
import { createCampaignAction } from "@/lib/app/campaign-actions";
import { listMyTemplatesAction } from "@/lib/app/template-actions";
import styles from "./Settings.module.sass";

type Choice = CampaignSystem | "meu" | "zero";

const READY: Array<{ id: Choice; label: string; help: string }> = [
  { id: "blocos", label: "Simples", help: "Conceito, nível, vida, estresse, três atributos, inventário e notas. Bom para começar e ir mudando." },
  { id: "homebrew", label: "Homebrew do grupo", help: "Atributos, HP/SP, habilidades com nível, perícias, vantagens, corpo, mochila e K/D." },
  { id: "dnd2024", label: "D&D 5e (2024)", help: "Atributos, perícias, salvaguardas, CA, PV, ataques, magias e equipamento." },
];

/** Criar campanha: quem cria vira mestre; já nascem a mesa, o fora-de-jogo e a voz da mesa. Já escolhe a ficha. */
export function CreateCampaignDialog({ spaceId, open, onOpenChange }: { spaceId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#d4a24c");
  const [choice, setChoice] = useState<Choice>("homebrew");
  const [mine, setMine] = useState<Array<{ id: string; name: string }> | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [pending, start] = useTransition();

  // Os modelos da pessoa só quando o diálogo abre (a barra lateral não precisa deles).
  useEffect(() => {
    if (!open || mine) return;
    let alive = true;
    listMyTemplatesAction()
      .then((list) => {
        if (!alive) return;
        setMine(list);
        if (list[0]) setTemplateId(list[0].id);
      })
      .catch(() => alive && setMine([]));
    return () => {
      alive = false;
    };
  }, [open, mine]);

  const options: Array<{ id: Choice; label: string; help: string }> = [
    ...READY,
    ...(mine?.length ? [{ id: "meu" as const, label: "Um modelo seu", help: "Os que você montou ou copiou (em Modelos de ficha)." }] : []),
    { id: "zero", label: "Do zero", help: "Um sistema seu: depois de criar, abre o editor da ficha." },
  ];

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Criar campanha" description="Você vira o mestre. Depois chame os jogadores na aba Membros da campanha.">
      <form
        className={styles.dialogSection}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return toast.error("Dê um nome à campanha.");
          if (choice === "meu" && !templateId) return toast.error("Escolha um dos seus modelos.");
          start(async () => {
            const r = await createCampaignAction({
              spaceId,
              name,
              description,
              color,
              system: choice === "meu" || choice === "zero" ? "blocos" : choice,
              templateId: choice === "meu" ? templateId : null,
              zero: choice === "zero",
            });
            if (r?.error) toast.error(r.error);
            else onOpenChange(false);
          });
        }}
      >
        <label className={styles.field}>
          <span className={styles.label}>Nome</span>
          <input className={styles.input} value={name} maxLength={60} autoFocus placeholder="A Maldição de Vel" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>
            Descrição <span className={styles.help}>(opcional)</span>
          </span>
          <textarea className={styles.textarea} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <fieldset className={styles.kinds}>
          <legend className={styles.label} style={{ marginBottom: "var(--space-2)" }}>
            Ficha <span className={styles.help}>(dá para trocar depois, nos ajustes da campanha)</span>
          </legend>
          {options.map((s) => (
            <label key={s.id} className={styles.kind}>
              <input type="radio" name="ficha" checked={choice === s.id} onChange={() => setChoice(s.id)} />
              <span className={styles.kindText}>
                <strong>{s.label}</strong>
                <span className={styles.help}>{s.help}</span>
              </span>
            </label>
          ))}
          {choice === "meu" && mine && mine.length > 0 && (
            <select className={styles.input} value={templateId} aria-label="Qual modelo seu" onChange={(e) => setTemplateId(e.target.value)}>
              {mine.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </fieldset>
        <ColorPicker label="Cor" value={color} onChange={setColor} />
        <div className={styles.actions}>
          <Button type="submit" variant="primary" icon="dice" loading={pending} loadingLabel="Criando…">
            {choice === "zero" ? "Criar e montar a ficha" : "Criar campanha"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
