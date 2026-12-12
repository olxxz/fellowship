// As peças do Cenário (tabela map_pieces): as imagens que o grupo sobe na Forja, com estados, volumes e luz. Aqui
// elas viram peças do catálogo (AssetDef, id "p:<uuid>") para o editor de mapas e o catálogo da Forja usarem como
// as nossas.

import { registerPieces, type AssetDef, type AssetKind } from "@/lib/map/paint/catalog";
import type { PieceLight, Volume } from "@/lib/map/paint/pieces";
import { getBrowserClient } from "@/lib/supabase/client";

export interface PieceRow {
  id: string;
  space_id: string;
  name: string;
  kind: AssetKind;
  size: number;
  data: {
    height?: number;
    tint?: number;
    light?: PieceLight | null;
    volumes?: Volume[];
    states: Array<{ id: string; label: string; url: string; volumes?: Volume[]; light?: PieceLight | null }>;
  };
}

/** A linha do banco como peça do catálogo. Um estado só: a peça sem lista de estados (como as nossas simples). */
export function rowToDef(r: PieceRow): AssetDef {
  const states = r.data.states;
  return {
    id: `p:${r.id}`,
    label: r.name,
    kind: r.kind,
    size: r.size,
    url: states[0]!.url,
    ...(r.data.height !== undefined ? { height: r.data.height } : {}),
    ...(r.data.tint !== undefined ? { tint: r.data.tint } : {}),
    ...(r.data.volumes ? { volumes: r.data.volumes } : {}),
    ...(r.data.light ? { light: r.data.light } : {}),
    ...(states.length > 1 ? { states: states.map((s) => ({ id: s.id, label: s.label, url: s.url, ...(s.volumes ? { volumes: s.volumes } : {}), ...(s.light !== undefined ? { light: s.light } : {}) })) } : {}),
  };
}

/**
 * Busca as peças dos Cenários da pessoa e põe no catálogo. Sem conta (ou sem as chaves do banco): nenhuma, sem erro.
 * Devolve as linhas (a Forja precisa delas para editar).
 */
export async function loadSpacePieces(): Promise<PieceRow[]> {
  try {
    const db = getBrowserClient();
    const { data: user } = await db.auth.getUser();
    if (!user.user) return [];
    const { data } = await db.from("map_pieces").select("id, space_id, name, kind, size, data").order("name");
    const rows = (data ?? []) as PieceRow[];
    registerPieces(rows.filter((r) => r.data?.states?.length).map(rowToDef));
    return rows;
  } catch {
    return [];
  }
}
