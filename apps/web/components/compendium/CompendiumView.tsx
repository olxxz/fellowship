"use client";

import { EntryMembers } from "./EntryMembers";
import { EntrySheets } from "./EntrySheets";
import type { CompendiumEntry, CompendiumKind, Pack } from "@fellowship/db";
import { Button, ColorPicker, Icon, IconButton, Modal, Sheet, cx, toast, type IconName } from "@fellowship/ui";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { invalidateAssetIndex } from "@/lib/useAssetIndex";
import { KIND_FIELDS, KINDS, kindInfo } from "@/lib/compendium";
import { getBrowserClient } from "@/lib/supabase/client";
import { prepareObjectImage, uploadPublic } from "@/lib/upload";
import { EffectsEditor, EffectsList, type Effect } from "./effects";
import { ImageSearch } from "./ImageSearch";
import styles from "./Compendium.module.sass";

type Container = { spaceId: string; packId?: undefined; campaignId?: string } | { packId: string; spaceId?: undefined; campaignId?: undefined };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Compêndio (de um Cenário ou de um pacote): lista com o nº de cada coisa, filtros por tipo, busca por nome,
 * nº ou etiqueta, detalhe ao clicar e editor para quem cuida. No Cenário, as entradas escondidas só aparecem
 * para quem cuida do compêndio (e os mestres); "Revelar" mostra aos jogadores.
 */
export function CompendiumView({
  container,
  entries: entriesProp,
  canEdit,
  uploadFolder,
  uploadBucket = "cenarios",
  packs = [],
  title,
}: {
  container: Container;
  entries: CompendiumEntry[];
  canEdit: boolean;
  uploadFolder: string;
  /** Balde das imagens: "cenarios" (Cenário) ou "perfis" (pacote da conta). */
  uploadBucket?: "cenarios" | "perfis";
  /** No Cenário: pacotes que dá para importar. */
  packs?: Pack[];
  title: string;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [kind, setKind] = useState<CompendiumKind | "todos">("todos");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CompendiumEntry | "nova" | null>(null);
  const [importing, setImporting] = useState(false);
  // Na campanha: só o que está nela (o resto do Cenário entra por "Adicionar do Cenário").
  const allEntries = entriesProp;
  const entries = container.campaignId ? entriesProp.filter((e) => e.campaign_ids?.includes(container.campaignId!)) : entriesProp;
  const initialNumber = Number(search.get("n")) || null;
  const [openId, setOpenId] = useState<string | null>(() => entries.find((e) => e.number === initialNumber)?.id ?? null);
  const open = entries.find((e) => e.id === openId) ?? null;
  const [adding, setAdding] = useState(false);
  const counts = useMemo(() => Object.fromEntries(KINDS.map((k) => [k.id, entries.filter((e) => e.kind === k.id).length])), [entries]);
  const visible = useMemo(() => {
    const q = norm(query.trim().replace(/^[&#]/, ""));
    return entries
      .filter((e) => kind === "todos" || e.kind === kind)
      .filter((e) => !q || String(e.number) === q || norm(e.name).includes(q) || e.tags.some((t) => norm(t).includes(q)) || norm(e.summary).includes(q))
      .sort((a, b) => a.number - b.number);
  }, [entries, kind, query]);

  const refresh = () => {
    if (container.spaceId) invalidateAssetIndex(container.spaceId);
    router.refresh();
  };

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>{title}</h2>
            <p className={styles.help}>
              Cada coisa tem um nº único{container.spaceId ? " no Cenário (personagens também)" : ""}. No chat, escreva <kbd>&amp;</kbd> e o nº ou o nome para mencionar.
            </p>
          </div>
          {canEdit && (
            <div className={styles.headActions}>
              {container.campaignId && (
                <Button icon="book" onClick={() => setAdding(true)}>
                  Adicionar do Cenário
                </Button>
              )}
              {container.spaceId && !container.campaignId && packs.length > 0 && (
                <Button icon="box" onClick={() => setImporting(true)}>
                  Importar de um pacote
                </Button>
              )}
              <Button variant="primary" icon="plus" onClick={() => setEditing("nova")}>
                Nova entrada
              </Button>
            </div>
          )}
        </header>

        <div className={styles.filters}>
          <input className={styles.search} value={query} placeholder="Buscar por nome, nº ou etiqueta" aria-label="Buscar no compêndio" onChange={(e) => setQuery(e.target.value)} />
          <div className={styles.kinds} role="radiogroup" aria-label="Tipo">
            <button type="button" role="radio" aria-checked={kind === "todos"} onClick={() => setKind("todos")}>
              Tudo <span>{entries.length}</span>
            </button>
            {KINDS.filter((k) => counts[k.id]).map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)}>
                <Icon name={k.icon} size={14} /> {k.plural} <span>{counts[k.id]}</span>
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className={styles.empty}>{entries.length ? "Nada encontrado." : canEdit ? "Vazio por enquanto. Crie a primeira entrada ou importe de um pacote." : "O mestre ainda não revelou nada."}</p>
        ) : (
          <ul className={styles.grid}>
            {visible.map((e) => (
              <li key={e.id}>
                <button type="button" className={styles.card} style={{ ["--entry" as string]: e.color }} onClick={() => setOpenId(e.id)}>
                  <EntryThumb entry={e} />
                  <span className={styles.cardBody}>
                    <span className={styles.cardTop}>
                      <span className={styles.number}>nº{e.number}</span>
                      <span className={styles.kind}>{kindInfo(e.kind).label}</span>
                      {container.spaceId && !e.revealed && <span className={styles.hidden}>escondida</span>}
                    </span>
                    <span className={styles.cardName}>{e.name}</span>
                    {e.summary && <span className={styles.cardSummary}>{e.summary}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpenId(null)}
        title={open ? `nº${open.number} · ${open.name}` : ""}
        description={open ? kindInfo(open.kind).label : undefined}
        resizeKey="compendio"
      >
        {open && (
          <EntryDetail
            entry={open}
            canEdit={canEdit}
            inSpace={!!container.spaceId}
            onEdit={() => setEditing(open)}
            all={allEntries}
            onOpen={(id) => setOpenId(id)}
            onVariant={() =>
              // Rascunho sem id: o editor cria uma entrada nova, já ligada à base.
              setEditing({ ...open, id: "", name: `${open.name} `, revealed: false, data: { ...open.data, base: { id: open.id, number: open.number, name: open.name } } })
            }
            campaignId={container.campaignId}
            onChanged={refresh}
            onDeleted={() => {
              setOpenId(null);
              refresh();
            }}
          />
        )}
      </Sheet>

      {editing && (
        <EntryEditor
          container={container}
          entry={editing === "nova" ? null : editing}
          defaultKind={kind === "todos" ? "item" : kind}
          uploadFolder={uploadFolder}
          uploadBucket={uploadBucket}
          onClose={() => setEditing(null)}
          onSaved={async (id) => {
            setEditing(null);
            setOpenId(id);
            // Criada dentro da campanha: já entra no compêndio dela.
            if (container.campaignId && (editing === "nova" || (editing && !editing.id))) await getBrowserClient().rpc("set_entry_campaign", { p_entry: id, p_campaign: container.campaignId, p_in: true });
            refresh();
          }}
        />
      )}
      {importing && container.spaceId && (
        <ImportDialog
          spaceId={container.spaceId}
          packs={packs}
          imported={new Set(allEntries.map((e) => e.source_pack_id).filter(Boolean) as string[])}
          onClose={() => setImporting(false)}
          onDone={refresh}
        />
      )}
      {adding && container.campaignId && (
        <Modal open onOpenChange={(o) => !o && setAdding(false)} title="Adicionar do Cenário" description="O compêndio da campanha é um recorte do Cenário: escolha o que entra nesta campanha.">
          <ul className={styles.packList}>
            {allEntries
              .filter((e) => !e.campaign_ids?.includes(container.campaignId!))
              .sort((a, b) => a.number - b.number)
              .map((e) => (
                <li key={e.id}>
                  <EntryThumb entry={e} />
                  <span className={styles.packText}>
                    <strong>
                      nº{e.number} {e.name}
                    </strong>
                    <span>{kindInfo(e.kind).label}</span>
                  </span>
                  <Button
                    onClick={async () => {
                      const { error } = await getBrowserClient().rpc("set_entry_campaign", { p_entry: e.id, p_campaign: container.campaignId, p_in: true });
                      if (error) return void toast.error(error.message);
                      refresh();
                    }}
                  >
                    Adicionar
                  </Button>
                </li>
              ))}
          </ul>
        </Modal>
      )}
    </main>
  );
}

export function EntryThumb({ entry, size = "md" }: { entry: Pick<CompendiumEntry, "image_url" | "icon" | "color" | "kind" | "name"> & { data?: CompendiumEntry["data"] }; size?: "md" | "lg" }) {
  const arte = typeof entry.data?.arte === "string" ? entry.data.arte : null;
  if (!entry.image_url && arte) {
    // Arte em ASCII (veio de uma aventura): a letra encolhe para caber. Some quando alguém põe uma imagem.
    const lines = arte.split("\n");
    const cols = Math.max(...lines.map((l) => l.length), 1);
    return (
      <span className={cx(styles.thumb, styles.thumbAscii, size === "lg" && styles.thumbLg)} style={{ ["--cols" as string]: cols, ["--rows" as string]: lines.length }} aria-hidden="true">
        <pre>{arte}</pre>
      </span>
    );
  }
  return entry.image_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={cx(styles.thumb, size === "lg" && styles.thumbLg)} src={entry.image_url} alt="" />
  ) : (
    <span className={cx(styles.thumb, styles.thumbIcon, size === "lg" && styles.thumbLg)} style={{ background: `color-mix(in srgb, ${entry.color} 30%, var(--bg-raised))`, color: entry.color }}>
      <Icon name={(entry.icon as IconName) ?? kindInfo(entry.kind).icon} size={size === "lg" ? 40 : 26} />
    </span>
  );
}

/** Tipos que podem ter versões específicas (o martelo de guerra → o martelo de guerra ancestral do Bjørn). */
const VARIANT_KINDS = new Set<CompendiumKind>(["item", "arma", "armadura", "magia", "criatura", "personagem"]);

function EntryDetail({
  entry,
  canEdit,
  inSpace,
  onEdit,
  onChanged,
  onDeleted,
  campaignId,
  all = [],
  onOpen,
  onVariant,
}: {
  entry: CompendiumEntry;
  canEdit: boolean;
  inSpace: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onDeleted: () => void;
  campaignId?: string;
  all?: CompendiumEntry[];
  onOpen?: (id: string) => void;
  onVariant?: () => void;
}) {
  const base = entry.data.base as { id: string; number: number; name: string } | undefined;
  const variants = all.filter((e) => (e.data.base as { id?: string } | undefined)?.id === entry.id);
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const fields = KIND_FIELDS[entry.kind] ?? [];
  const effects = (entry.data.efeitos as Effect[] | undefined) ?? [];
  return (
    <div className={styles.detail}>
      <EntryThumb entry={entry} size="lg" />
      {entry.image_credit && <p className={styles.credit}>Imagem: {entry.image_credit}</p>}
      {entry.summary && <p className={styles.summary}>{entry.summary}</p>}
      {fields.some((f) => entry.data[f.key]) && (
        <dl className={styles.stats}>
          {fields
            .filter((f) => entry.data[f.key])
            .map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{String(entry.data[f.key])}</dd>
              </div>
            ))}
        </dl>
      )}
      {effects.length > 0 && <EffectsList effects={effects} />}
      {entry.kind === "documento" ? (
        <DocumentActions entry={entry} campaignId={campaignId} canShare={canEdit} />
      ) : (
        entry.body && <div className={styles.body}>{entry.body}</div>
      )}
      {(entry.kind === "grupo" || entry.kind === "faccao") && inSpace && <EntryMembers entry={entry} all={all} canEdit={canEdit} onOpen={onOpen} />}
      {entry.kind === "mapa" && inSpace && canEdit && (
        <p className={styles.help}>
          Mapa pintado no editor.{" "}
          <a className={styles.linkButton} href={`/lab/pintar?mapa=${entry.id}`}>
            Abrir no editor
          </a>{" "}
          para continuar pintando ou usar como cena numa campanha.
        </p>
      )}
      {(entry.kind === "personagem" || entry.kind === "criatura") && inSpace && <EntrySheets entry={entry} campaignId={campaignId} canEdit={canEdit} />}
      {base && (
        <p className={styles.help}>
          Versão específica de{" "}
          <button type="button" className={styles.linkButton} onClick={() => onOpen?.(base.id)} disabled={!all.some((e) => e.id === base.id)}>
            nº{base.number} {base.name}
          </button>
        </p>
      )}
      {variants.length > 0 && (
        <div className={styles.help}>
          Versões específicas:{" "}
          {variants.map((v, i) => (
            <span key={v.id}>
              {i > 0 && ", "}
              <button type="button" className={styles.linkButton} onClick={() => onOpen?.(v.id)}>
                nº{v.number} {v.name}
              </button>
            </span>
          ))}
        </div>
      )}
      {entry.tags.length > 0 && (
        <p className={styles.tags}>
          {entry.tags.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </p>
      )}
      <p className={styles.help}>
        Para mencionar no chat: <code>&amp;{entry.number}</code>
      </p>
      {canEdit && (
        <div className={styles.detailActions}>
          <Button icon="pencil" onClick={onEdit}>
            Editar
          </Button>
          {inSpace && onVariant && VARIANT_KINDS.has(entry.kind) && (
            <Button icon="plus" onClick={onVariant}>
              Criar versão específica
            </Button>
          )}
          {inSpace && (
            <Button
              icon={entry.revealed ? "eyeOff" : "eye"}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const { error } = await getBrowserClient().rpc("reveal_compendium_entry", { p_id: entry.id, p_revealed: !entry.revealed });
                  if (error) return void toast.error(error.message);
                  toast.success(entry.revealed ? "Escondida dos jogadores" : "Revelada aos jogadores");
                  onChanged();
                })
              }
            >
              {entry.revealed ? "Esconder" : "Revelar aos jogadores"}
            </Button>
          )}
          {campaignId && (
            <Button
              icon="close"
              onClick={async () => {
                const { error } = await getBrowserClient().rpc("set_entry_campaign", { p_entry: entry.id, p_campaign: campaignId, p_in: false });
                if (error) return void toast.error(error.message);
                onDeleted();
              }}
            >
              Tirar da campanha
            </Button>
          )}
          <Button
            variant={confirm ? "danger" : "secondary"}
            icon="trash"
            onClick={() => {
              if (!confirm) return setConfirm(true);
              start(async () => {
                const { error } = await getBrowserClient().rpc("delete_compendium_entry", { p_id: entry.id });
                if (error) return void toast.error(error.message);
                onDeleted();
              });
            }}
          >
            {confirm ? "Apagar mesmo?" : "Apagar"}
          </Button>
        </div>
      )}
    </div>
  );
}

function EntryEditor({
  container,
  entry,
  defaultKind,
  uploadFolder,
  uploadBucket,
  onClose,
  onSaved,
}: {
  container: Container;
  entry: CompendiumEntry | null;
  defaultKind: CompendiumKind;
  uploadFolder: string;
  uploadBucket: "cenarios" | "perfis";
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [kind, setKind] = useState<CompendiumKind>(entry?.kind ?? defaultKind);
  const [name, setName] = useState(entry?.name ?? "");
  const [summary, setSummary] = useState(entry?.summary ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [image, setImage] = useState<string | null>(entry?.image_url ?? null);
  const [credit, setCredit] = useState(entry?.image_credit ?? "");
  const [icon, setIcon] = useState<string | null>(entry?.icon ?? null);
  const [color, setColor] = useState(entry?.color ?? "#9b9ba5");
  const [data, setData] = useState<Record<string, unknown>>(entry?.data ?? {});
  const [tags, setTags] = useState((entry?.tags ?? []).join(", "));
  const [revealed, setRevealed] = useState(entry?.revealed ?? false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searching, setSearching] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const fields = KIND_FIELDS[kind] ?? [];
  const canHaveEffects = kind === "item" || kind === "arma" || kind === "armadura" || kind === "magia";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error("Dê um nome.");
    setBusy(true);
    const { data: id, error } = await getBrowserClient().rpc("save_compendium_entry", {
      p_id: entry?.id || null,
      p_space: container.spaceId ?? null,
      p_pack: container.packId ?? null,
      p_kind: kind,
      p_name: name,
      p_summary: summary,
      p_body: body,
      p_image: image,
      p_image_credit: credit || null,
      p_icon: icon,
      p_color: color,
      p_data: data,
      p_tags: tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12),
      p_revealed: container.packId ? true : revealed,
    });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(entry?.id ? "Entrada salva" : "Entrada criada");
    onSaved(id as string);
  }

  return (
    <Modal size="lg" open onOpenChange={(o) => !o && onClose()} title={entry?.id ? `Editar nº${entry.number}` : entry ? `Versão específica de nº${entry.number}` : "Nova entrada"}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.nameRow}>
          <label className={styles.field}>
            <span>Tipo</span>
            <span className={styles.selectWrap}>
              <Icon name={kindInfo(kind).icon} size={16} />
              <select className={styles.input} value={kind} onChange={(e) => setKind(e.target.value as CompendiumKind)}>
                {KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label className={styles.field}>
            <span>Nome</span>
            <input className={styles.input} autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={kind === "documento" ? "Carta do barqueiro, Mapa do tesouro…" : "Lobo cinzento, Espada longa…"} />
          </label>
        </div>
        <label className={styles.field}>
          <span>Resumo (uma linha)</span>
          <input className={styles.input} value={summary} maxLength={300} onChange={(e) => setSummary(e.target.value)} />
        </label>

        <div className={styles.imageRow}>
          <EntryThumb entry={{ image_url: image, icon, color, kind, name, data: entry?.data }} />
          <div className={styles.imageActions}>
            <input
              ref={file}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setUploading(true);
                try {
                  setImage(await uploadPublic(uploadBucket, uploadFolder, "compendio", await prepareObjectImage(f)));
                  setCredit("");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Não foi possível enviar.");
                } finally {
                  setUploading(false);
                }
              }}
            />
            <Button type="button" icon="gallery" loading={uploading} loadingLabel="Enviando…" onClick={() => file.current?.click()}>
              Enviar imagem
            </Button>
            <Button type="button" icon="map" onClick={() => setSearching(true)}>
              Buscar imagem livre
            </Button>
            {image && <IconButton type="button" icon="trash" variant="danger" label="Tirar a imagem" onClick={() => (setImage(null), setCredit(""))} />}
          </div>
        </div>
        {credit && <p className={styles.credit}>Créditos: {credit}</p>}
        <ColorPicker label="Cor" value={color} onChange={setColor} />

        {fields.length > 0 && (
          <div className={styles.fieldsGrid}>
            {fields.map((f) => (
              <label key={f.key} className={styles.field}>
                <span>
                  {f.label}
                  {f.type === "formula" && (
                    <a href="/ajuda/dados" target="_blank" rel="noreferrer" className={styles.formulaHelp}>
                      fórmulas
                    </a>
                  )}
                </span>
                <input
                  className={styles.input}
                  value={String(data[f.key] ?? "")}
                  placeholder={f.placeholder}
                  inputMode={f.type === "number" ? "numeric" : undefined}
                  onChange={(e) => setData({ ...data, [f.key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
        {canHaveEffects && <EffectsEditor value={(data.efeitos as Effect[] | undefined) ?? []} onChange={(efeitos) => setData({ ...data, efeitos })} />}
        <label className={styles.field}>
          <span>{kind === "documento" ? "Texto do documento (aparece na versão grande, para ler)" : "Descrição"}</span>
          <textarea className={cx(styles.input, styles.textarea, kind === "documento" && styles.letter)} value={body} maxLength={20000} rows={kind === "documento" ? 12 : 6} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Etiquetas (separadas por vírgula)</span>
          <input className={styles.input} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="floresta, chefe, mágico" />
        </label>
        {container.spaceId && (
          <label className={styles.check}>
            <input type="checkbox" role="switch" checked={revealed} onChange={(e) => setRevealed(e.target.checked)} /> Revelada aos jogadores
          </label>
        )}
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Salvando…">
          {entry?.id ? "Salvar" : "Criar"}
        </Button>
      </form>
      {searching && (
        <ImageSearch
          initial={name}
          onClose={() => setSearching(false)}
          onPick={(url, c) => {
            setImage(url);
            setCredit(c);
            setIcon(icon);
            setSearching(false);
          }}
        />
      )}
    </Modal>
  );
}

function ImportDialog({ spaceId, packs, imported, onClose, onDone }: { spaceId: string; packs: Pack[]; imported: Set<string>; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Importar de um pacote" description="As entradas chegam escondidas, com números novos deste Cenário. Revele quando quiser.">
      <ul className={styles.packList}>
        {packs.map((p) => (
          <li key={p.id}>
            <span className={styles.packIcon} style={{ background: p.color }}>
              <Icon name={(p.icon as IconName) ?? "box"} size={20} />
            </span>
            <span className={styles.packText}>
              <strong>{p.name}</strong>
              <span>
                {p.owner_id ? "Seu pacote" : "Oficial"}
                {imported.has(p.id) && " · já importado"}
              </span>
            </span>
            <Button
              loading={busy === p.id}
              disabled={!!busy}
              variant={confirm === p.id ? "danger" : "secondary"}
              onClick={async () => {
                // Já importado: pergunta antes (não impede; às vezes a pessoa quer uma segunda cópia).
                if (imported.has(p.id) && confirm !== p.id) return setConfirm(p.id);
                setBusy(p.id);
                const { data, error } = await getBrowserClient().rpc("import_pack", { p_pack: p.id, p_space: spaceId, p_entries: null });
                setBusy(null);
                if (error) return void toast.error(error.message);
                toast.success(`${data} entradas importadas`);
                onDone();
                onClose();
              }}
            >
              {confirm === p.id ? "Importar de novo?" : "Importar tudo"}
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** Documento (carta, mapa, pergaminho): abre grande para ler; o mestre manda como handout para a campanha. */
function DocumentActions({ entry, campaignId, canShare }: { entry: CompendiumEntry; campaignId?: string; canShare: boolean }) {
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  return (
    <>
      <div className={styles.detailActions}>
        <Button icon="eye" variant="primary" onClick={() => setReading(true)}>
          Abrir o documento
        </Button>
        {canShare && campaignId && (
          <Button
            icon="send"
            loading={sending}
            loadingLabel="Mandando…"
            onClick={async () => {
              setSending(true);
              const { error } = await getBrowserClient().rpc("share_handout", { p_campaign: campaignId, p_title: entry.name, p_body: entry.body, p_image: entry.image_url, p_recipients: null });
              setSending(false);
              if (error) return void toast.error(error.message);
              toast.success("Handout mandado", "Aparece para todos da campanha.");
            }}
          >
            Mandar como handout
          </Button>
        )}
      </div>
      {reading && (
        <Modal size="lg" open onOpenChange={(o) => !o && setReading(false)} title={entry.name} description={entry.summary || undefined}>
          <article className={styles.document}>
            {entry.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={entry.image_url} alt="" className={styles.documentImage} />
            )}
            {entry.body && <div className={styles.documentText}>{entry.body}</div>}
          </article>
        </Modal>
      )}
    </>
  );
}
