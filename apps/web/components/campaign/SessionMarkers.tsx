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
}: {
  sessions: Array<{ id: string; number: number; title: string | null }>;
  markers: Array<{ id: string; session_id: string; kind: string; note: string; at: string; who: string }>;
}) {
  const withMarkers = sessions.filter((s) => markers.some((m) => m.session_id === s.id));
  if (!withMarkers.length) return null;
  return (
    <section className={page.page} style={{ flex: "none", paddingBottom: 0 }}>
      <div className={page.inner}>
        <h3 className={page.help}>MARCADORES</h3>
        {withMarkers.map((s) => (
          <div key={s.id}>
            <strong>
              Sessão {s.number}
              {s.title ? `: ${s.title}` : ""}
            </strong>
            <ol className={page.effects} style={{ marginTop: 6 }}>
              {markers
                .filter((m) => m.session_id === s.id)
                .map((m) => (
                  <li key={m.id}>
                    <span className={page.number} style={{ minWidth: 92 }}>
                      <LocalTime iso={m.at} />
                    </span>
                    <strong>{LABEL[m.kind] ?? m.kind}</strong>
                    {m.note && <span>· {m.note}</span>}
                    <span className={page.kind}>· {m.who}</span>
                  </li>
                ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
