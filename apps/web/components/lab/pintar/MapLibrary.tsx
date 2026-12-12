"use client";

// A biblioteca de mapas do editor: guardar o mapa como peça "mapa" do compêndio de um Cenário, buscar e abrir os
// mapas guardados, e usar o mapa como cena numa campanha (a imagem, as paredes, as portas e as luzes vão para a Mesa).
//
// O que vai para o banco:
// - a imagem (PNG da área escolhida, reduzida para caber) no bucket público "cenarios", na pasta do autor;
// - o arquivo do editor (o mapa inteiro, JSON comprimido) em anexos/m/<cenário>/…, que só quem cuida do compêndio lê;
// - a entrada do compêndio (tipo "mapa") com a imagem e, em data, o tamanho, o caminho do arquivo e as paredes e luzes
//   já no formato da Mesa.
// Também abre um mapa pelo endereço: /lab/pintar?mapa=<id da entrada>.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { prepareMapImage, uploadPublic } from "@/lib/upload";
import type { MapSource, PaintMap } from "./PaintMap";
import styles from "./pintar.module.sass";

interface SavedMap {
  id: string;
  name: string;
  image_url: string | null;
  data: { cols?: number; rows?: number; source?: string; walls?: unknown[]; lights?: unknown[] };
}

/** O JSON comprimido (gzip): o mapa inteiro tem o terreno em base64, que comprime muito. */
async function gzip(text: string) {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}
async function gunzip(blob: Blob) {
  return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

/** O cliente do banco, pedido só no navegador (a página é pré-renderizada no build, sem as chaves). */
const db = () => getBrowserClient();

export function MapLibrary({ map }: { map: PaintMap | null }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [spaces, setSpaces] = useState<Array<{ id: string; name: string }>>([]);
  const [spaceId, setSpaceId] = useState("");
  const [campaigns, setCampaigns] = useState<Array<{ id: string; name: string }>>([]);
  const [campaignId, setCampaignId] = useState("");
  const [name, setName] = useState("Mapa sem nome");
  // A entrada do compêndio deste mapa (depois de salvar ou abrir): salvar de novo atualiza a mesma.
  const [entry, setEntry] = useState<{ id: string; image: string } | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<SavedMap[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; href?: string } | null>(null);

  useEffect(() => {
    // Sem as chaves do banco (rodando sem .env): fica como "sem conta", e o editor segue funcionando.
    try {
      void db()
        .auth.getUser()
        .then(({ data }) => setUserId(data.user?.id ?? null))
        .catch(() => setUserId(null));
    } catch {
      queueMicrotask(() => setUserId(null));
    }
  }, []);
  useEffect(() => {
    if (!userId) return;
    void db()
      .from("spaces")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        setSpaces(data ?? []);
        setSpaceId((s) => s || data?.[0]?.id || "");
      });
  }, [userId]);
  useEffect(() => {
    if (!spaceId) return;
    void db()
      .from("campaigns")
      .select("id, name")
      .eq("space_id", spaceId)
      .order("name")
      .then(({ data }) => {
        setCampaigns(data ?? []);
        setCampaignId(data?.[0]?.id ?? "");
      });
  }, [spaceId]);

  // A busca: refeita ao trocar de Cenário, ao digitar e depois de salvar (reload).
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!spaceId) return;
    const q = db().from("compendium_entries").select("id, name, image_url, data").eq("space_id", spaceId).eq("kind", "mapa").order("updated_at", { ascending: false }).limit(20);
    void (query.trim() ? q.ilike("name", `%${query.trim()}%`) : q).then(({ data }) => setFound((data ?? []) as SavedMap[]));
  }, [spaceId, query, reload]);

  /** Abre um mapa guardado: baixa o arquivo do editor e carrega. */
  const open = useCallback(
    async (m: SavedMap) => {
      if (!map || !m.data.source) return;
      setBusy(true);
      setMsg(null);
      try {
        const { data, error } = await db().storage.from("anexos").download(m.data.source);
        if (error || !data) throw new Error("Não deu para baixar o arquivo deste mapa (só quem cuida do compêndio abre).");
        map.loadSource(JSON.parse(await gunzip(data)) as MapSource);
        setEntry({ id: m.id, image: m.image_url ?? "" });
        setName(m.name);
        setMsg({ text: `Aberto: ${m.name}.` });
      } catch (e) {
        setMsg({ text: e instanceof Error ? e.message : "Não deu para abrir este mapa." });
      } finally {
        setBusy(false);
      }
    },
    [map],
  );

  // /lab/pintar?mapa=<id>: abre aquele mapa assim que o editor estiver pronto.
  useEffect(() => {
    if (!map || !userId) return;
    const id = new URLSearchParams(window.location.search).get("mapa");
    if (!id) return;
    void db()
      .from("compendium_entries")
      .select("id, name, image_url, data, space_id")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setSpaceId(data.space_id ?? "");
        void open(data as SavedMap);
      });
  }, [map, userId, open]);

  /** A imagem da área escolhida, reduzida para caber no bucket, enviada para a pasta do autor. */
  async function uploadImage() {
    const png = await map!.exportPng(0.5);
    const blob = await prepareMapImage(new File([png], "mapa.png", { type: "image/png" }));
    return uploadPublic("cenarios", `${spaceId}/personagens/${userId}`, "mapa", blob);
  }

  async function save() {
    if (!map || !userId || !spaceId) return;
    setBusy(true);
    setMsg(null);
    try {
      const image = await uploadImage();
      const path = `m/${spaceId}/${crypto.randomUUID()}/mapa.json.gz`;
      const { error: upErr } = await db().storage.from("anexos").upload(path, await gzip(JSON.stringify(map.source())), { contentType: "application/gzip", upsert: false });
      if (upErr) throw new Error(upErr.message.includes("row-level security") ? "Só quem cuida do compêndio deste Cenário salva mapas nele." : "Não deu para enviar o arquivo do mapa.");
      const mesa = map.forMesa();
      // A entrada guarda as paredes e luzes prontas para a Mesa (se couberem; senão, abrir no editor e usar como cena).
      const geo = JSON.stringify({ walls: mesa.walls, lights: mesa.lights });
      const data = { cols: mesa.cols, rows: mesa.rows, source: path, ...(geo.length < 50000 ? { walls: mesa.walls, lights: mesa.lights } : {}) };
      const { data: id, error } = await db().rpc("save_compendium_entry", {
        p_id: entry?.id ?? null,
        p_space: spaceId,
        p_pack: null,
        p_kind: "mapa",
        p_name: name.trim() || "Mapa sem nome",
        p_summary: `${mesa.cols} × ${mesa.rows} quadrados`,
        p_body: "",
        p_image: image,
        p_image_credit: null,
        p_icon: null,
        p_color: null,
        p_data: data,
        p_tags: [],
        p_revealed: false,
      });
      if (error) throw new Error(error.message);
      setEntry({ id: id as string, image });
      setMsg({ text: "Salvo no compêndio do Cenário.", href: `/c/${spaceId}/compendio` });
      setReload((r) => r + 1);
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  }

  async function sendToScene() {
    if (!map || !userId || !campaignId) return;
    setBusy(true);
    setMsg(null);
    try {
      const image = await uploadImage();
      const mesa = map.forMesa();
      const { error } = await db().rpc("import_map_scene", {
        p_campaign: campaignId,
        p_name: (name.trim() || "Mapa").slice(0, 60),
        p_url: image,
        p_cols: mesa.cols,
        p_rows: mesa.rows,
        p_walls: mesa.walls,
        p_lights: mesa.lights,
      });
      if (error) throw new Error(error.message);
      setMsg({ text: `Cena criada (escondida dos jogadores até você mostrar): ${mesa.walls.length} paredes e portas, ${mesa.lights.length} luzes.`, href: `/c/${spaceId}/k/${campaignId}` });
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "Não deu para criar a cena." });
    } finally {
      setBusy(false);
    }
  }

  if (userId === undefined) return null;
  if (!userId)
    return (
      <section className={styles.group}>
        <h2>Biblioteca de mapas</h2>
        <p className={styles.muted}>
          <Link href="/entrar">Entre na sua conta</Link> para salvar o mapa no compêndio de um Cenário e usá-lo como cena.
        </p>
      </section>
    );
  return (
    <section className={styles.group}>
      <h2>Biblioteca de mapas</h2>
      <label className={styles.field}>
        <span>Cenário</span>
        <select className={styles.input} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
          {spaces.map((sp) => (
            <option key={sp.id} value={sp.id}>
              {sp.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Nome do mapa</span>
        <input className={styles.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" className={styles.primary} disabled={busy || !map || !spaceId} onClick={() => void save()}>
        {entry ? "Salvar de novo no compêndio" : "Salvar no compêndio"}
      </button>
      <label className={styles.field}>
        <span>Usar como cena na campanha</span>
        <select className={styles.input} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
          {campaigns.length === 0 && <option value="">Nenhuma campanha neste Cenário</option>}
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={styles.ghost} disabled={busy || !map || !campaignId} onClick={() => void sendToScene()}>
        Usar como cena
      </button>
      <p className={styles.muted}>Vai a área da imagem (ou o mapa inteiro), o térreo: paredes e portas das casas, objetos altos e luzes.</p>
      {msg && (
        <p className={styles.muted} role="status">
          {msg.text} {msg.href && <Link href={msg.href}>Abrir</Link>}
        </p>
      )}
      <label className={styles.field}>
        <span>Buscar mapas salvos</span>
        <input className={styles.input} value={query} placeholder="Nome do mapa" onChange={(e) => setQuery(e.target.value)} />
      </label>
      {found.length > 0 ? (
        <div className={styles.mapList}>
          {found.map((m) => (
            <button key={m.id} type="button" className={styles.mapItem} disabled={busy} onClick={() => void open(m)} aria-current={entry?.id === m.id || undefined}>
              {m.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.image_url} alt="" />
              )}
              <span>{m.name}</span>
              <small>
                {m.data.cols} × {m.data.rows}
              </small>
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.muted}>Nenhum mapa salvo neste Cenário{query ? " com esse nome" : ""}.</p>
      )}
    </section>
  );
}
