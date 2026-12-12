import type { ReactNode } from "react";

/**
 * Conjunto de ícones do tema Neutro. Grade de 24px, traço de 1.8px, pontas arredondadas, currentColor.
 * Os ícones são pedidos por nome semântico; um tema pronto poderá apontar os mesmos nomes para outros SVGs.
 */
export const icons = {
  // Tipos de canal
  // Megafone: anúncios.
  announcement: (
    <>
      <path d="M4 10v4a1 1 0 0 0 1 1h2l10 5V4L7 9H5a1 1 0 0 0-1 1z" />
      <path d="m7.5 15 1.5 5h2.5l-1.4-4.4" />
      <path d="M20 10a2.5 2.5 0 0 1 0 4" />
    </>
  ),
  rules: (
    <>
      <path d="M8 4h10a2 2 0 0 1 2 2v1h-4" />
      <path d="M16 7v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1h10" />
      <path d="M8 4a2 2 0 0 0-2 2v11" />
      <path d="M10 9h3M10 13h3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  gallery: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 17l-5-5-9 8" />
    </>
  ),
  voice: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="M17 9a4 4 0 0 1 0 6" />
    </>
  ),
  dice: (
    <>
      <path d="M12 2l9 5v10l-9 5-9-5V7z" />
      <path d="M12 7l5 8H7z" />
    </>
  ),
  quote: (
    <>
      <path d="M10 7H5v5h5zM10 12c0 3-1.5 5-4.5 6" />
      <path d="M19 7h-5v5h5zM19 12c0 3-1.5 5-4.5 6" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  // Compêndio
  // Três riscos de garra na diagonal.
  claw: <path d="M4 11c2.5-1.5 5-4.5 6.5-8M5 17c4-2 8.5-6.5 11-11M10 21c3.5-2 7-6 9.5-10.5" />,
  sword: (
    <>
      <path d="M21 3v4L10 18l-4-4L17 3z" />
      <path d="M5 13l6 6M7.5 16.5L4 20" />
    </>
  ),
  sparkle: (
    <>
      <path d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8z" />
      <path d="M19 15v6M16 18h6" />
    </>
  ),
  shield: <path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z" />,
  bow: (
    <>
      <path d="M6 3c6 3 9 7 9 9s-3 6-9 9" />
      <path d="M6 3v18M15 12h6M18 9l3 3-3 3" />
    </>
  ),
  dagger: (
    <>
      <path d="M14 4l6 0 0 6-8 8-4-4z" />
      <path d="M6 12l6 6M7.5 16.5 4 20" />
    </>
  ),
  map: (
    <>
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
  flag: <path d="M5 21V4h11l-2 4 2 4H5" />,
  // Sistema (nunca mudam com o tema)
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  micOff: (
    <>
      <path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2" />
      <path d="M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" />
    </>
  ),
  // Uma linha por barra, para cada uma poder se mexer sozinha (motion="wave").
  wave: (
    <>
      <path d="M4 10v4" />
      <path d="M8 7v10" />
      <path d="M12 4v16" />
      <path d="M16 7v10" />
      <path d="M20 10v4" />
    </>
  ),
  spinner: (
    <>
      <circle cx="12" cy="12" r="9" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </>
  ),
  leave: <path d="M3 12c5-4 13-4 18 0l-2 3-4-1v-2a10 10 0 0 0-6 0v2l-4 1z" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" />
    </>
  ),
  send: <path d="M4 12 20 4l-4 16-4-7zM12 13l8-9" />,
  // Porta aberta (lucide door-open): sair da conta, sair do Cenário.
  doorOpen: (
    <>
      <path d="M11 20H2M11 4.6v16.3a1 1 0 0 0 1.2 1l6-1.3a1 1 0 0 0 .8-1V5.6a2 2 0 0 0-1.6-2L12.4 2.6A1 1 0 0 0 11 3.6z" />
      <path d="M11 4H8a2 2 0 0 0-2 2v14M14 12h.01M22 20h-3" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  reply: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v5" />,
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>
  ),
  pencil: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />,
  smile: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
    </>
  ),
  paperclip: <path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.5 7" />,
  screen: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  camera: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="M16 10.5 21 7v10l-5-3.5" />
    </>
  ),
  cameraOff: (
    <>
      <path d="M16 13v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1M10 6h4a2 2 0 0 1 2 2v2.5L21 7v10" />
      <path d="M3 3l18 18" />
    </>
  ),
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  home: <path d="M4 11 12 4l8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z" />
      <path d="M4 20a2 2 0 0 0 2 1h13v-3" />
    </>
  ),
  sheet: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 12h7M9 16h7" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  // Olho cortado: escondido dos jogadores.
  eyeOff: (
    <>
      <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.6 3.5" />
      <path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m3 3 18 18" />
    </>
  ),
  // Sino: chamar atenção num ponto do mapa.
  bell: (
    <>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
      <path d="M10.3 20a2 2 0 0 0 3.4 0" />
    </>
  ),
  bookmark: <path d="M6 4h12v17l-6-4-6 4z" />,
  // Caixa: objeto do mapa (porta, baú, fogueira).
  box: (
    <>
      <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </>
  ),
  // Fichas e objetos do mapa (quando não há imagem).
  skull: (
    <>
      <path d="M12 3a8 8 0 0 0-8 8c0 2.6 1.3 4.4 3 5.5V20h10v-3.5c1.7-1.1 3-2.9 3-5.5a8 8 0 0 0-8-8z" />
      <circle cx="9" cy="11.5" r="1.6" />
      <circle cx="15" cy="11.5" r="1.6" />
      <path d="M10 20v-2M14 20v-2" />
    </>
  ),
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1.2-3.6 2.3-4.6.3 1.6 1 2.6 2 3.1C11 9 11 5.6 12 3z" />,
  tree: (
    <>
      <path d="M12 3 6 11h3l-4 6h14l-4-6h3z" />
      <path d="M12 17v4" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 9-9M16 7l3 3M14 9l2 2" />
    </>
  ),
  // Bigorna: a Forja (onde se criam mapas, peças, personagens e criaturas).
  anvil: (
    <>
      <path d="M3 6h14a4 4 0 0 0 4-2v4a2 2 0 0 1-2 2h-4v3l3 4H6l3-4v-3H7a4 4 0 0 1-4-4z" />
      <path d="M5 21h14" />
    </>
  ),
  // Recorte: a área da imagem exportada.
  crop: (
    <>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M2 6h14a2 2 0 0 1 2 2v14" />
    </>
  ),
  // Caminho: estrada, rio, cerca (uma linha que liga dois pontos).
  route: (
    <>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M7.5 17.5c1.5-3 4-3.5 5-6s3-3.5 4-5" />
    </>
  ),
  potion: (
    <>
      <path d="M10 3h4M10.5 3v5.2a6 6 0 1 0 3 0V3" />
      <path d="M7.2 14h9.6" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="9" cy="7" rx="5" ry="2.5" />
      <path d="M4 7v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7" />
      <path d="M10 15.4c.9.4 2.1.6 3.5.6 2.8 0 5-1.1 5-2.5v-4c0-1.2-1.6-2.2-3.8-2.4M18.5 13.5v4c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5v-1.6" />
    </>
  ),
  crown: (
    <>
      <path d="m3 8 4 4 5-7 5 7 4-4-2 10H5z" />
      <path d="M5 21h14" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z" />
      <path d="M12 14v7" />
    </>
  ),
  // Pessoas e criaturas (fichas sem imagem).
  person: (
    <>
      <circle cx="12" cy="6" r="3" />
      <path d="M8 21v-6H6.5l1.2-4.6A2 2 0 0 1 9.6 9h4.8a2 2 0 0 1 1.9 1.4L17.5 15H16v6z" />
    </>
  ),
  woman: (
    <>
      <circle cx="12" cy="6" r="3" />
      <path d="M9.6 9h4.8a2 2 0 0 1 1.9 1.4L18 17h-3v4H9v-4H6l1.7-6.6A2 2 0 0 1 9.6 9z" />
    </>
  ),
  face: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 10h.01M15 10h.01M9 15c1.7 1.3 4.3 1.3 6 0" />
    </>
  ),
  ghost: (
    <>
      <path d="M5 21V10a7 7 0 0 1 14 0v11l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2z" />
      <path d="M10 10h.01M14 10h.01" />
    </>
  ),
  spider: (
    <>
      <ellipse cx="12" cy="13" rx="3" ry="4" />
      <circle cx="12" cy="7.5" r="1.8" />
      <path d="M9 11 4 8M9 13H3M9 15l-5 3M15 11l5-3M15 13h6M15 15l5 3" />
    </>
  ),
  // Símbolos para o ícone de Cenários e aventuras.
  heart: <path d="M12 20s-7.5-4.6-9.3-9.2C1.5 7.6 3.6 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.4 0 5.5 3.1 4.3 6.3C19.5 15.4 12 20 12 20z" />,
  star: <path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z" />,
  mountain: (
    <>
      <path d="m2 20 7-12 4 6 2-3 7 9z" />
      <path d="m7.5 10.5 1.5 1.5 1.5-1.5" />
    </>
  ),
  anchor: (
    <>
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v14M8 11h8M4 13a8 8 0 0 0 16 0" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  // Camadas: cenas do mapa.
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  // Moldura: modo imersivo.
  immersive: (
    <>
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  check: <path d="M5 12.5 10 17l9-10" />,
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  userPlus: (
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M3 20a7 7 0 0 1 14 0M19 8v6M16 11h6" />
    </>
  ),
  // Tipos de elemento da ficha (editor de modelos).
  hash: <path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16" />,
  function: (
    <>
      <path d="M14 4h-1.5a2.5 2.5 0 0 0-2.5 2.5V18a2 2 0 0 1-2 2H7" />
      <path d="M7 10h7M15 13l5 6M20 13l-5 6" />
    </>
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  dots: (
    <>
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </>
  ),
  plusMinus: <path d="M8 4v8M4 8h8M13 18h7M16 14l-8 6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-9 9" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5h.01" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  back: <path d="M15 18l-6-6 6-6" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </>
  ),
  move: <path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />,
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.5-2" />
    </>
  ),
  // Ferramentas do mapa.
  // Seta do cursor: selecionar e mover.
  pointer: <path d="M5 3.5 18.5 9l-5.8 2.2-2.2 5.8z" />,
  ruler: (
    <>
      <path d="m3 15.5 12.5-12.5 5.5 5.5L8.5 21z" />
      <path d="m6.5 12 1.8 1.8M9.5 9l1.8 1.8M12.5 6l1.8 1.8" />
    </>
  ),
  eraser: (
    <>
      <path d="m8.5 19.5-4.1-4.1a1.5 1.5 0 0 1 0-2.1l8.9-8.9a1.5 1.5 0 0 1 2.1 0l4.1 4.1a1.5 1.5 0 0 1 0 2.1l-8.9 8.9z" />
      <path d="M8 9.5 14.5 16M8.5 19.5H20" />
    </>
  ),
  // Área de efeito: círculo com o raio.
  area: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12h8.5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  // Névoa de guerra.
  fog: (
    <>
      <path d="M7 15.5h10a3.5 3.5 0 0 0 .4-7A5.5 5.5 0 0 0 6.8 8a3.75 3.75 0 0 0 .2 7.5z" />
      <path d="M5 19h9M17 19h2" />
    </>
  ),
  // Gota (sangrando).
  drop: <path d="M12 3.5s6 6.4 6 10.7a6 6 0 0 1-12 0c0-4.3 6-10.7 6-10.7z" />,
  // Caído.
  fall: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof icons;
