"use client";

import { Button, Icon, IconButton, Menu, toast } from "@fellowship/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { deleteTemplateAction, duplicateTemplateAction, saveMyTemplateAction } from "@/lib/app/template-actions";
import { downloadTemplate, parseTemplateFile } from "@/lib/sheets/ficha/file";
import type { SheetTemplate } from "@/lib/sheets/ficha/model";
import { PRESETS } from "@/lib/sheets/ficha/presets";
import { templateHref } from "@/lib/routes";
import styles from "./Templates.module.sass";

export interface TemplateCard {
  id: string;
  name: string;
  updatedAt: string;
  fields: number;
  tabs: number;
  config: SheetTemplate;
  usedBy: Array<{ name: string; href: string }>;
}

const PRESET_ICONS: Record<string, "plus" | "sheet" | "dice" | "layers"> = { zero: "plus", simples: "sheet", homebrew: "layers", dnd: "dice" };

const when = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

/** Biblioteca de modelos da conta: pontos de partida em cima, os seus embaixo, cada um com o que dá para fazer. */
export function TemplateLibrary({ cards }: { cards: TemplateCard[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const importRef = useRef<HTMLInputElement>(null);

  async function importFile(file: File | undefined) {
    if (importRef.current) importRef.current.value = "";
    if (!file) return;
    const parsed = parseTemplateFile(await file.text());
    if (!parsed) return void toast.error("Arquivo inválido", "Escolha um modelo de ficha exportado pelo Fellowship.");
    start(async () => {
      const name = parsed.nome ?? (file.name.replace(/\.json$/i, "").trim() || "Modelo importado");
      const r = await saveMyTemplateAction({ id: null, name, config: parsed.modelo });
      if (!r.id) return void toast.error(r.error ?? "Não foi possível importar.");
      toast.success("Modelo importado", name);
      router.push(templateHref(r.id));
    });
  }

  const duplicate = (c: TemplateCard) =>
    start(async () => {
      const r = await duplicateTemplateAction(c.id);
      if (!r.id) return void toast.error(r.error ?? "Não foi possível duplicar.");
      toast.success("Cópia criada");
      router.refresh();
    });

  const remove = (c: TemplateCard) => {
    if (!confirm(`Apagar o modelo "${c.name}"? Isso não tem volta.`)) return;
    start(async () => {
      const r = await deleteTemplateAction(c.id);
      if (r.error) return void toast.error(r.error);
      toast.success("Modelo apagado");
      router.refresh();
    });
  };

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>Modelos de ficha</h2>
            <p className={styles.help}>Fichas suas, para usar em qualquer campanha em que você seja mestre. Mudar um modelo muda a ficha de todas as campanhas que o usam.</p>
          </div>
          <Button icon="paperclip" loading={pending} loadingLabel="Importando…" onClick={() => importRef.current?.click()}>
            Importar arquivo
          </Button>
          <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importFile(e.target.files?.[0])} />
        </header>

        <section className={styles.section} aria-labelledby="novo">
          <h3 id="novo" className={styles.overline}>
            Começar um novo
          </h3>
          <ul className={styles.presets}>
            {PRESETS.map((p) => (
              <li key={p.id}>
                <Link href={templateHref("novo", p.id)} className={styles.preset} data-zero={p.id === "zero" || undefined}>
                  <span className={styles.presetIcon}>
                    <Icon name={PRESET_ICONS[p.id] ?? "sheet"} size={18} />
                  </span>
                  <strong>{p.nome}</strong>
                  <span className={styles.help}>{p.descricao}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="seus">
          <h3 id="seus" className={styles.overline}>
            Seus modelos
          </h3>
          {cards.length === 0 ? (
            <p className={styles.help}>Nenhum ainda. Comece de um dos de cima, ou edite a ficha de uma campanha sua: o que você salvar lá aparece aqui.</p>
          ) : (
            <ul className={styles.list}>
              {cards.map((c) => (
                <li key={c.id} className={styles.card}>
                  <Link href={templateHref(c.id)} className={styles.cardMain}>
                    <span className={styles.cardIcon}>
                      <Icon name="sheet" size={18} />
                    </span>
                    <span className={styles.cardText}>
                      <strong>{c.name}</strong>
                      <span className={styles.help}>
                        {c.fields} {c.fields === 1 ? "campo" : "campos"}
                        {c.tabs > 0 && ` · ${c.tabs} abas`} · mudou em {when(c.updatedAt)}
                      </span>
                    </span>
                  </Link>
                  <div className={styles.uses}>
                    {c.usedBy.length ? (
                      <>
                        <span className={styles.help}>Em uso:</span>
                        {c.usedBy.map((u) => (
                          <Link key={u.href} href={u.href} className={styles.use}>
                            {u.name}
                          </Link>
                        ))}
                      </>
                    ) : (
                      <span className={styles.help}>Nenhuma campanha usa ainda.</span>
                    )}
                  </div>
                  <Menu.Root>
                    <Menu.Trigger render={<IconButton icon="more" variant="ghost" label={`Mais opções de ${c.name}`} className={styles.cardMenu} />} />
                    <Menu.Popup align="end">
                      <Menu.Item icon="pencil" onClick={() => router.push(templateHref(c.id))}>
                        Editar
                      </Menu.Item>
                      <Menu.Item icon="layers" onClick={() => duplicate(c)}>
                        Duplicar
                      </Menu.Item>
                      <Menu.Item icon="paperclip" onClick={() => downloadTemplate(c.name, c.config)}>
                        Exportar (arquivo)
                      </Menu.Item>
                      <Menu.Separator />
                      <Menu.Item icon="trash" tone="danger" onClick={() => remove(c)}>
                        Apagar
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Root>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
