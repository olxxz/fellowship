import page from "@/components/compendium/Compendium.module.sass";
import { LocalTime } from "@/components/common/LocalTime";

const LABEL: Record<string, string> = {
  rapido: "Marcador",
  inicio: "▶ Começou de verdade",
  fim: "■ Terminou de verdade",
  pausa: "Pausa",
  volta: "Volta",
  combate: "Combate",
  epico: "Momento épico",
  piada: "Piada interna",
  cortar: "Cortar isto",
  nota: "Nota",
};

/** Linha do tempo dos marcadores de cada sessão (Ctrl/⌘ B na Mesa). Vira os capítulos da transcrição. */
export function SessionMarkers({
  sessions,
  markers,
  lines,
}: {
  sessions: Array<{ id: string; number: number; title: string | null }>;
  markers: Array<{ id: string; session_id: string; kind: string; note: string; at: string; who: string }>;
  lines?: Array<{ id: string; session_id: string; text: string; at: string; who: string }>;
}) {
  const all = lines ?? [];
  const withMarkers = sessions.filter((s) => markers.some((m) => m.session_id === s.id) || all.some((l) => l.session_id === s.id));
  if (!withMarkers.length) return null;
  return (
    <section className={page.page} style={{ flex: "none", paddingBottom: 0 }}>
      <div className={page.inner}>
        <h3 className={page.help}>LINHA DO TEMPO (MARCADORES E TRANSCRIÇÃO)</h3>
        {withMarkers.map((s) => (
          <div key={s.id}>
            <strong>
              Sessão {s.number}
              {s.title ? `: ${s.title}` : ""}
            </strong>
            <ol className={page.effects} style={{ marginTop: 6 }}>
              {[
                ...markers.filter((m) => m.session_id === s.id).map((m) => ({ type: "m" as const, at: m.at, m })),
                ...all.filter((l) => l.session_id === s.id).map((l) => ({ type: "l" as const, at: l.at, l })),
              ]
                .sort((a, b) => a.at.localeCompare(b.at))
                .map((x) =>
                  x.type === "m" ? (
                    <li key={x.m.id}>
                      <span className={page.number} style={{ minWidth: 92 }}>
                        <LocalTime iso={x.m.at} />
                      </span>
                      <strong>{LABEL[x.m.kind] ?? x.m.kind}</strong>
                      {x.m.note && <span>· {x.m.note}</span>}
                      <span className={page.kind}>· {x.m.who}</span>
                    </li>
                  ) : (
                    <li key={x.l.id} style={{ alignItems: "flex-start" }}>
                      <span className={page.kind} style={{ minWidth: 92 }}>
                        <LocalTime iso={x.l.at} />
                      </span>
                      <span>
                        <strong>{x.l.who}:</strong> {x.l.text}
                      </span>
                    </li>
                  ),
                )}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
