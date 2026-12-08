"use client";

import { Button, toast } from "@fellowship/ui";
import { useRef, useState } from "react";
import { isUvttName, parseUvtt, sceneNameFromFile, UvttError, type UvttMap } from "@/lib/map/uvtt";
import { prepareMapImage, uploadPublic } from "@/lib/upload";
import type { MapApi } from "./useMapData";

// Importar mapas: escolhe um ou vários arquivos e cada um vira uma cena (escondida até o mestre mostrar).
// - Universal VTT (.dd2vtt do Dungeondraft e do Dungeon Alchemist, .uvtt, .df2vtt): a imagem entra do tamanho certo
//   em quadrados (a grade já casa) e as paredes, portas e luzes vão junto.
// - Imagem (PNG, JPEG, WebP): cena com a imagem; a grade se ajusta depois em "Ajustar cena".

const ACCEPT = ".dd2vtt,.uvtt,.df2vtt,image/png,image/jpeg,image/webp";

/** O mapa lido do arquivo, no formato que a função do banco recebe. */
function structureOf(m: UvttMap) {
  return {
    walls: [...m.walls.map((w) => ({ kind: w.kind, points: w.points })), ...m.doors.map((d) => ({ kind: "porta", points: d.points, aberta: !d.closed }))],
    lights: m.lights.map((l) => ({ x: l.x, y: l.y, raio: l.range, cor: l.color, intensidade: l.intensity })),
  };
}

export function ImportMaps({ api, campaignId, folder, onImported }: { api: MapApi; campaignId: string; folder: string; onImported: (sceneId: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);

  async function importOne(file: File): Promise<string> {
    const name = sceneNameFromFile(file.name);
    if (isUvttName(file.name)) {
      const map = parseUvtt(await file.text());
      let url: string | null = null;
      if (map.image) {
        // O arquivo traz a imagem na resolução original (às vezes enorme): reduz como as outras imagens de mapa.
        const original = new File([map.image.bytes as BlobPart], file.name, { type: map.image.type });
        url = await uploadPublic("cenarios", folder, "mapa", await prepareMapImage(original));
      }
      const { walls, lights } = structureOf(map);
      const r = await api.call<string>("import_map_scene", { p_campaign: campaignId, p_name: name, p_url: url, p_cols: map.cols, p_rows: map.rows, p_walls: walls, p_lights: lights }, `Não foi possível importar ${file.name}.`);
      if ("error" in r || !r.data) throw new Error("");
      return r.data;
    }
    if (!file.type.startsWith("image/")) throw new UvttError(`${file.name}: a Mesa importa mapas Universal VTT (.dd2vtt, .uvtt, .df2vtt) e imagens.`);
    const url = await uploadPublic("cenarios", folder, "mapa", await prepareMapImage(file));
    const r = await api.call<string>("create_map_scene", { p_campaign: campaignId, p_name: name, p_url: url }, `Não foi possível criar a cena de ${file.name}.`);
    if ("error" in r || !r.data) throw new Error("");
    return r.data;
  }

  async function run(files: File[]) {
    const made: string[] = [];
    let failed = 0;
    for (const [i, file] of files.entries()) {
      setProgress(files.length > 1 ? `Importando ${i + 1} de ${files.length}…` : "Importando…");
      try {
        made.push(await importOne(file));
      } catch (e) {
        failed += 1;
        // api.call já mostrou o erro do banco (mensagem vazia); os outros aparecem aqui.
        if (e instanceof Error && e.message) toast.error(e.message);
      }
    }
    setProgress(null);
    if (!made.length) return;
    await api.refresh();
    onImported(made[0]!);
    toast.success(
      made.length === 1 ? "Mapa importado" : `${made.length} mapas importados`,
      failed ? `${failed} não ${failed === 1 ? "deu" : "deram"} certo.` : "As cenas ficam escondidas até você mostrar para todos.",
    );
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void run(files);
        }}
      />
      <Button icon="map" loading={progress !== null} loadingLabel={progress ?? undefined} onClick={() => input.current?.click()}>
        Importar mapas
      </Button>
    </>
  );
}
