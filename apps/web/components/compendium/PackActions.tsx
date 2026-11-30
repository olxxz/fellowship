"use client";

import type { Pack } from "@fellowship/db";
import { Button, ColorPicker, Modal, toast } from "@fellowship/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { packHref, packsHref } from "@/lib/routes";
import styles from "./Compendium.module.sass";

function PackForm({ pack, onClose }: { pack: Pack | null; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(pack?.name ?? "");
  const [description, setDescription] = useState(pack?.description ?? "");
  const [color, setColor] = useState(pack?.color ?? "#d4a24c");
  const [isPublic, setPublic] = useState(pack?.is_public ?? false);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={pack ? "Editar pacote" : "Novo pacote"}>
      <form
        className={styles.form}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          const { data, error } = await getBrowserClient().rpc("save_pack", { p_id: pack?.id ?? null, p_name: name, p_description: description, p_cover: pack?.cover_url ?? null, p_icon: pack?.icon ?? "box", p_color: color, p_public: isPublic });
          setBusy(false);
          if (error) return void toast.error(error.message);
          onClose();
          if (!pack) router.push(packHref(data as string));
          else router.refresh();
        }}
      >
        <label className={styles.field}>
          <span>Nome</span>
          <input className={styles.input} autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Bestiário do pântano" />
        </label>
        <label className={styles.field}>
          <span>Descrição</span>
          <textarea className={styles.input} value={description} maxLength={600} rows={3} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <ColorPicker label="Cor" value={color} onChange={setColor} />
        <label className={styles.check}>
          <input type="checkbox" role="switch" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> Público (qualquer pessoa pode ver e importar)
        </label>
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Salvando…">
          {pack ? "Salvar" : "Criar pacote"}
        </Button>
      </form>
    </Modal>
  );
}

export function NewPackButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>
        Novo pacote
      </Button>
      {open && <PackForm pack={null} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Barra do pacote: editar/apagar (seu), duplicar para editar (oficial ou da comunidade) e importar num Cenário. */
export function PackToolbar({ pack, mine, spaces }: { pack: Pack; mine: boolean; spaces: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [space, setSpace] = useState(spaces[0]?.id ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [again, setAgain] = useState(false);
  const rpc = async (key: string, fn: string, args: Record<string, unknown>) => {
    setBusy(key);
    const r = await getBrowserClient().rpc(fn, args);
    setBusy(null);
    if (r.error) toast.error(r.error.message);
    return r;
  };
  return (
    <div className={styles.inner} style={{ padding: "var(--space-4) var(--space-5) 0" }}>
      {pack.description && <p className={styles.help}>{pack.description}</p>}
      <div className={styles.headActions}>
        {mine ? (
          <>
            <Button icon="pencil" onClick={() => setEditing(true)}>
              Editar pacote
            </Button>
            <Button
              icon="trash"
              variant={confirm ? "danger" : "secondary"}
              loading={busy === "del"}
              onClick={async () => {
                if (!confirm) return setConfirm(true);
                const r = await rpc("del", "delete_pack", { p_id: pack.id });
                if (!r.error) router.push(packsHref);
              }}
            >
              {confirm ? "Apagar mesmo?" : "Apagar"}
            </Button>
          </>
        ) : (
          <Button
            icon="copy"
            loading={busy === "dup"}
            onClick={async () => {
              const r = await rpc("dup", "duplicate_pack", { p_id: pack.id });
              if (!r.error) {
                toast.success("Cópia criada na sua conta", "Agora você pode editar.");
                router.push(packHref(r.data as string));
              }
            }}
          >
            Duplicar para editar
          </Button>
        )}
        {spaces.length > 0 && (
          <span className={styles.headActions}>
            <select className={styles.input} style={{ width: "auto" }} value={space} onChange={(e) => setSpace(e.target.value)} aria-label="Cenário">
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              icon="box"
              loading={busy === "imp"}
              onClick={async () => {
                // Já importado neste Cenário? Pergunta antes (dá para importar de novo, se quiser).
                if (!again) {
                  const { count } = await getBrowserClient().from("compendium_entries").select("id", { count: "exact", head: true }).eq("space_id", space).eq("source_pack_id", pack.id);
                  if (count) {
                    setAgain(true);
                    return void toast.info("Este pacote já foi importado neste Cenário.", "Clique de novo para importar outra vez.");
                  }
                }
                setAgain(false);
                const r = await rpc("imp", "import_pack", { p_pack: pack.id, p_space: space, p_entries: null });
                if (!r.error) toast.success(`${r.data} entradas no compêndio`, "Chegaram escondidas. Revele quando quiser.");
              }}
            >
              {again ? "Importar de novo?" : "Importar para o Cenário"}
            </Button>
          </span>
        )}
      </div>
      {editing && <PackForm pack={pack} onClose={() => setEditing(false)} />}
    </div>
  );
}
