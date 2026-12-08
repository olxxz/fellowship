import type { PortraitSpec } from "./data";

// Retratos desenhados (busto) para o protótipo, num quadro de 100×100. `PortraitArt` é o desenho (para pôr dentro
// de outro SVG, como no token); `Portrait` é o retrato redondo pronto para a interface.

export function PortraitArt({ p }: { p: PortraitSpec }) {
  const shade = "rgba(0,0,0,.18)";
  return (
    <g>
      <rect width="100" height="100" fill={p.fundo} />
      <circle cx="50" cy="38" r="40" fill="#fff" opacity=".05" />
      {p.estilo === "longo" && <path d="M28 46 C26 22 40 15 50 15 C62 15 75 22 72 46 L77 84 C66 77 34 77 23 84 Z" fill={p.cabelo} />}
      {p.estilo === "capuz" && <path d="M24 60 C20 26 36 12 50 12 C64 12 80 26 76 60 L82 90 L18 90 Z" fill={p.roupa} />}
      <path d="M8 100 C12 76 31 67 50 67 C69 67 88 76 92 100 Z" fill={p.roupa} />
      <path d="M8 100 C12 76 31 67 50 67 C40 74 36 86 36 100 Z" fill={shade} />
      <rect x="43" y="56" width="14" height="15" rx="4" fill={p.pele} />
      <rect x="43" y="56" width="14" height="6" fill={shade} />
      {p.elfa && (
        <g fill={p.pele}>
          <path d="M32 44 L17 30 L33 54 Z" />
          <path d="M68 44 L83 30 L67 54 Z" />
        </g>
      )}
      {!p.elfa && !p.criatura && p.estilo !== "capuz" && (
        <g fill={p.pele}>
          <ellipse cx="31" cy="47" rx="4" ry="6" />
          <ellipse cx="69" cy="47" rx="4" ry="6" />
        </g>
      )}
      <ellipse cx="50" cy="44" rx="19" ry="22" fill={p.pele} />
      <path d="M50 22 C38 22 31 32 31 44 C31 56 38 66 50 66 C44 60 41 52 41 44 C41 34 44 26 50 22 Z" fill={shade} opacity=".5" />
      {p.estilo === "longo" && <path d="M31 42 C29 24 40 18 50 18 C61 18 72 24 69 42 C63 30 50 28 44 30 C40 32 35 36 31 42 Z" fill={p.cabelo} />}
      {p.estilo === "curto" && <path d="M31 40 C30 24 40 19 50 19 C62 19 71 25 69 40 C62 31 44 29 31 40 Z" fill={p.cabelo} />}
      {p.estilo === "capuz" && <path d="M30 40 C30 24 40 18 50 18 C60 18 70 24 70 40 C64 30 56 27 50 27 C44 27 36 30 30 40 Z" fill={p.cabelo} />}
      {p.criatura ? (
        <g>
          <ellipse cx="42" cy="44" rx="4.2" ry="3" fill="#e8f06a" />
          <ellipse cx="58" cy="44" rx="4.2" ry="3" fill="#e8f06a" />
          <path d="M40 57 L44 54 L47 57 L50 54 L53 57 L56 54 L60 57 L56 60 L44 60 Z" fill="#1a1a14" />
          <path d="M36 36 L46 39 M64 36 L54 39" stroke="#1a1a14" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <ellipse cx="42.5" cy="46" rx="2.3" ry="2.6" fill="#1a1412" />
          <ellipse cx="57.5" cy="46" rx="2.3" ry="2.6" fill="#1a1412" />
          <path d="M38 40 Q42.5 38 46 40 M54 40 Q57.5 38 62 40" stroke={p.barba || p.estilo === "careca" ? "#5a3a26" : p.cabelo} strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M46 57 Q50 59 54 57" stroke="#7a4a3a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <ellipse cx="38" cy="53" rx="3.5" ry="2" fill="#ff8f8f" opacity=".2" />
          <ellipse cx="62" cy="53" rx="3.5" ry="2" fill="#ff8f8f" opacity=".2" />
        </g>
      )}
      {p.barba && <path d="M31 48 C33 70 42 80 50 80 C58 80 67 70 69 48 C64 58 58 54 50 55 C42 54 36 58 31 48 Z" fill={p.cabelo} />}
      {p.barba && <path d="M44 58 Q50 55 56 58" stroke="#3a1a10" strokeWidth="1.6" fill="none" strokeLinecap="round" />}
    </g>
  );
}

export function Portrait({ p, size = 48, label }: { p: PortraitSpec; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ borderRadius: "50%", display: "block", flex: "none" }}>
      <PortraitArt p={p} />
    </svg>
  );
}

/** O mestre: figura de capuz com um brilho dourado. */
export const MASTER_PORTRAIT: PortraitSpec = { pele: "#2a2430", cabelo: "#2a2430", estilo: "capuz", roupa: "#3b3048", fundo: "#1d1824" };
