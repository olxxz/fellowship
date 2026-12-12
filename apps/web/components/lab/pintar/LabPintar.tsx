"use client";

import { Icon, type IconName } from "@fellowship/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ASSETS, DETAIL_SETS, FLOORS, LIGHTS, PATHS, assetById, lightById, pieceState, ROOFS, WALLS, TERRAINS, TERRAIN_IDS } from "@/lib/map/paint/catalog";
import { stateList } from "@/lib/map/paint/pieces";
import { imageUrl } from "./images";
import { MapLibrary } from "./MapLibrary";
import { ObjectMenu } from "./ObjectMenu";
import { applyStoredEdits, storeEdit } from "./pieceEdits";
import { loadSpacePieces } from "@/components/forja/spacePieces";
import { VolumeEditor } from "./VolumeEditor";
import { dayLight, formatHour } from "@/lib/map/paint/daylight";
import { GRID_MAX_M, GRID_MIN_M, type GridKind, type Snap } from "@/lib/map/paint/grid";
import { HOUSE_DEFAULTS, houseDims, housePerimeter } from "@/lib/map/paint/houses";
import { MAX_CELLS, PaintMap, type HouseForm, type HouseShape, type Brushable, type HouseMode, type PaintShape, type PaintStatus, type PaintTool, type Starter } from "./PaintMap";
import styles from "./pintar.module.sass";

/** Uma cor (número) como "#rrggbb", o formato do seletor de cor. */
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;


// Laboratório de pintura de mapas: o painel à esquerda escolhe a ferramenta; o mapa (PaintMap) faz o resto.
// O mapa fica guardado neste navegador; "Baixar imagem" salva o PNG; a Biblioteca de mapas guarda no compêndio de um
// Cenário e usa o mapa como cena numa campanha.

const TOOLS: Array<{ id: PaintTool; nome: string; icon: IconName; dica: string }> = [
  { id: "terreno", nome: "Pincel", icon: "pencil", dica: "Pinta o terreno escolhido. Água apaga a terra." },
  { id: "forma", nome: "Formas", icon: "area", dica: "Arraste para preencher um retângulo, uma elipse ou um contorno livre." },
  { id: "detalhes", nome: "Detalhes", icon: "sparkle", dica: "Espalha tufos, trevos e flores sem amontoar." },
  { id: "arvores", nome: "Árvores", icon: "tree", dica: "Planta árvores variadas onde passar." },
  { id: "objeto", nome: "Objeto", icon: "box", dica: "Clique para pôr. O último posto fica selecionado: R gira, + e − mudam o tamanho, Delete apaga." },
  { id: "caminho", nome: "Caminhos", icon: "route", dica: "Arraste o traço: vira estrada, cerca, rio ou trilha, suavizado. Desfazer (Ctrl Z) tira; Apagar objetos também." },
  { id: "casa", nome: "Construções", icon: "doorOpen", dica: "Casas, torres, muralhas, castelos: de qualquer formato, na grade ou fora dela. Clique numa para ver dentro, arrastar e mudar os pontos; R gira, Delete apaga." },
  { id: "luz", nome: "Luzes", icon: "sun", dica: "Clique para pôr uma luz; arraste para mudar de lugar, Delete apaga. À noite é ela que ilumina." },
  { id: "selecionar", nome: "Selecionar", icon: "pointer", dica: "Clique num objeto para mover, girar (R) ou apagar (Delete)." },
  { id: "apagarObjetos", nome: "Apagar objetos", icon: "eraser", dica: "Tira árvores e detalhes onde passar." },
  { id: "mover", nome: "Mover a vista", icon: "move", dica: "Arraste para andar pelo mapa (ou segure espaço, ou o botão do meio)." },
  { id: "recorte", nome: "Área da imagem", icon: "crop", dica: "Arraste um retângulo na grade: é o que sai em \"Baixar imagem\" (o resto do mapa continua aqui)." },
];

const BRUSHABLE: Array<{ id: Brushable; nome: string; swatch: string }> = [
  ...TERRAIN_IDS.map((id) => ({ id, nome: TERRAINS[id].label, swatch: TERRAINS[id].color })),
  { id: "agua" as const, nome: "Água", swatch: "" },
  { id: "penhasco" as const, nome: "Costa: penhasco", swatch: "" },
  { id: "praia" as const, nome: "Costa: praia", swatch: "" },
];

/** Os formatos das construções: arrastando uma caixa, ou clicando os pontos (livre e muralha). */
const FORMS: Array<{ id: HouseForm; nome: string }> = [
  { id: "retangulo", nome: "Retângulo" },
  { id: "L", nome: "Em L" },
  { id: "redonda", nome: "Redonda" },
  { id: "oitavado", nome: "Oitavado" },
  { id: "livre", nome: "Livre" },
  { id: "muralha", nome: "Muralha" },
];

/**
 * Modelos de construção: um clique escolhe o formato, as medidas e os materiais das próximas (depois dá para mudar
 * tudo). A casa comum e os pedaços de um castelo ou fortaleza.
 */
const MODELS: Array<{ id: string; nome: string; form: HouseForm; shape: HouseShape; floor: string; roof: string; wall: string }> = [
  { id: "casa", nome: "Casa", form: "retangulo", shape: { ...HOUSE_DEFAULTS, battlements: false }, floor: "madeira", roof: "palha", wall: "madeira" },
  { id: "torre", nome: "Torre redonda", form: "redonda", shape: { wallHeight: 10, wallThickness: 0.6, roofShape: "quatro", roofPitch: 60, eave: 0.25, battlements: false }, floor: "pedra", roof: "ardosia", wall: "pedra" },
  { id: "torreAmeias", nome: "Torre com ameias", form: "oitavado", shape: { wallHeight: 12, wallThickness: 0.6, roofShape: "ameias", roofPitch: 35, eave: 0.1, battlements: false }, floor: "pedra", roof: "laje", wall: "pedra" },
  { id: "torreao", nome: "Torreão", form: "retangulo", shape: { wallHeight: 14, wallThickness: 0.8, roofShape: "ameias", roofPitch: 35, eave: 0.1, battlements: false }, floor: "lajotas", roof: "laje", wall: "pedra" },
  { id: "muralha", nome: "Muralha", form: "muralha", shape: { wallHeight: 8, wallThickness: 1.5, roofShape: "nenhum", roofPitch: 35, eave: 0, battlements: true }, floor: "", roof: "laje", wall: "pedra" },
  { id: "patio", nome: "Pátio murado", form: "livre", shape: { wallHeight: 6, wallThickness: 1, roofShape: "nenhum", roofPitch: 35, eave: 0, battlements: true }, floor: "", roof: "laje", wall: "pedra" },
];

/** Os tipos de grade. */
const GRIDS: Array<{ id: GridKind; nome: string }> = [
  { id: "quadrada", nome: "Quadrada" },
  { id: "hexPonta", nome: "Hexágonos em pé" },
  { id: "hexLado", nome: "Hexágonos deitados" },
  { id: "nenhuma", nome: "Sem grade" },
];

/** Uma medida em metros para a tela: "45 cm", "1,5 m". */
const meters = (m: number) => (m < 1 ? `${Math.round(m * 100)} cm` : `${(Math.round(m * 100) / 100).toLocaleString("pt-BR")} m`);

/** Cores prontas para os materiais das casas (sem cor = a natural da textura). */
const PALETTE: Array<{ nome: string; cor: number | undefined }> = [
  { nome: "Natural", cor: undefined },
  { nome: "Carvalho", cor: 0xa47b52 },
  { nome: "Escura", cor: 0x5a4636 },
  { nome: "Cinza", cor: 0x9a9a9a },
  { nome: "Vermelha", cor: 0xb5523b },
  { nome: "Verde", cor: 0x7d9c5a },
  { nome: "Azul", cor: 0x5f7fb8 },
  { nome: "Roxa", cor: 0x8a64a8 },
];

const SHAPES: Array<{ id: PaintShape; nome: string }> = [
  { id: "retangulo", nome: "Retângulo" },
  { id: "elipse", nome: "Elipse" },
  { id: "laco", nome: "Livre (laço)" },
];

const SIZES: Array<{ cols: number; rows: number; nome: string }> = [
  { cols: 16, rows: 12, nome: "Pequeno (16×12)" },
  { cols: 24, rows: 16, nome: "Médio (24×16)" },
  { cols: 32, rows: 24, nome: "Grande (32×24)" },
];

export function LabPintar() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<PaintMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [status, setStatus] = useState<PaintStatus | null>(null);
  const [tool, setTool] = useState<PaintTool>("terreno");
  const [terrain, setTerrain] = useState<Brushable>("grama");
  const [shape, setShape] = useState<PaintShape>("elipse");
  const [detail, setDetail] = useState("misto");
  const [asset, setAsset] = useState("cabana");
  const [brush, setBrush] = useState(2);
  const [strength, setStrength] = useState(0.6);
  const [beach, setBeach] = useState(true);
  const [grid, setGrid] = useState(true);
  const [size, setSize] = useState(1);
  const [hour, setHour] = useState(14);
  const [lightKind, setLightKind] = useState("tocha");
  const [sizeVar, setSizeVar] = useState(0.3);
  const [colorVar, setColorVar] = useState(0.1);
  const [houseMode, setHouseMode] = useState<HouseMode>("desenhar");
  const [floor, setFloor] = useState(FLOORS[0]!.id);
  const [roof, setRoof] = useState(ROOFS[0]!.id);
  const [wall, setWall] = useState(WALLS[0]!.id);
  const [roofs, setRoofs] = useState(true);
  const [colors, setColors] = useState<{ floor?: number; roof?: number; wall?: number }>({});
  const [autoGrow, setAutoGrow] = useState(true);
  const [pathKind, setPathKind] = useState(PATHS[0]!.id);
  const [pathWidth, setPathWidth] = useState(PATHS[0]!.width);
  const [houseShape, setHouseShape] = useState<HouseShape>({ ...HOUSE_DEFAULTS, battlements: false });
  const [houseForm, setHouseForm] = useState<HouseForm>("retangulo");
  const [snap, setSnap] = useState<Snap>("grade");
  const [doorWidth, setDoorWidth] = useState(1);
  /** Muda uma medida da casa (o desfazer é guardado no começo do gesto, em onPointerDown). */
  const shapeField = <K extends keyof HouseShape>(k: K, v: HouseShape[K]) => setHouseShape((s) => ({ ...s, [k]: v }));
  // O menu do objeto (clique direito) e o editor de volumes aberto (peça e estado).
  const [menu, setMenu] = useState<{ x: number; y: number; id: number } | null>(null);
  const [editing, setEditing] = useState<{ asset: string; state: string } | null>(null);
  // O mapa pronto, para o que é desenhado (o menu) não ler o ref durante o render.
  const [mapObj, setMapObj] = useState<PaintMap | null>(null);

  useEffect(() => {
    let alive = true;
    let made: PaintMap | null = null;
    // Os ajustes de volumes já feitos valem antes de o mapa abrir.
    applyStoredEdits();
    // As peças do Cenário (as que o grupo subiu na Forja) entram no catálogo antes de o mapa carregar as imagens.
    void loadSpacePieces()
      .then(() => {
        if (!alive || !host.current) throw new Error("fechado");
        return PaintMap.create(host.current, (s) => {
          if (alive) setStatus(s);
        });
      })
      .then(
        (m) => {
          if (!alive) return m.destroy();
          made = m;
          map.current = m;
          m.onObjectMenu = (o) => setMenu(o);
          setMapObj(m);
          setHour(m.currentHour);
          setReady(true);
        },
        (e: unknown) => alive && setFailed(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      alive = false;
      made?.destroy();
      map.current = null;
    };
  }, []);

  // O mapa segue o painel.
  useEffect(() => map.current?.setTool(tool), [tool, ready]);
  useEffect(() => map.current?.setTerrain(terrain), [terrain, ready]);
  useEffect(() => map.current?.setShape(shape), [shape, ready]);
  useEffect(() => map.current?.setDetailSet(detail), [detail, ready]);
  useEffect(() => map.current?.setPlaceAsset(asset), [asset, ready]);
  useEffect(() => map.current?.setBrush(brush), [brush, ready]);
  useEffect(() => map.current?.setStrength(strength), [strength, ready]);
  useEffect(() => map.current?.setBeach(beach), [beach, ready]);
  useEffect(() => map.current?.setGrid(grid), [grid, ready]);
  useEffect(() => map.current?.setAutoGrow(autoGrow), [autoGrow, ready]);
  useEffect(() => map.current?.setPath(pathKind, pathWidth), [pathKind, pathWidth, ready]);
  useEffect(() => map.current?.setTime(hour), [hour, ready]);
  useEffect(() => map.current?.setLightKind(lightKind), [lightKind, ready]);
  useEffect(() => map.current?.setVariation(sizeVar, colorVar), [sizeVar, colorVar, ready]);
  useEffect(() => map.current?.setHouseMode(houseMode), [houseMode, ready]);
  useEffect(() => map.current?.setHouseMaterials(floor, roof, wall), [floor, roof, wall, ready]);
  useEffect(() => map.current?.setShowRoofs(roofs), [roofs, ready]);
  useEffect(() => map.current?.setHouseColors(colors), [colors, ready]);
  useEffect(() => map.current?.setHouseShape(houseShape), [houseShape, ready]);
  useEffect(() => map.current?.setHouseForm(houseForm), [houseForm, ready]);
  useEffect(() => map.current?.setSnap(snap), [snap, ready]);
  useEffect(() => map.current?.setDoorWidth(doorWidth), [doorWidth, ready]);
  // Selecionou uma casa: o painel mostra os materiais dela (mudar ali muda a casa).
  const houseId = status?.selectedHouse?.id ?? null;
  // Os valores dos controles da seleção (os do objeto ou da luz, ou os do catálogo quando não foram mudados).
  const selAsset = status?.selected ? ASSETS.find((a) => a.id === status.selected!.asset) : undefined;
  const selHeight = status?.selected?.height ?? (selAsset ? pieceState(selAsset, status?.selected?.state).height : 1);
  const lv = status?.lightValues ?? null;
  const [lastHouse, setLastHouse] = useState<number | null>(null);
  if (houseId !== lastHouse) {
    setLastHouse(houseId);
    if (status?.selectedHouse) {
      setFloor(status.selectedHouse.floor);
      setRoof(status.selectedHouse.roof);
      setWall(status.selectedHouse.wall ?? WALLS[0]!.id);
      setColors(status.selectedHouse.colors ?? {});
      const h = status.selectedHouse;
      const d = houseDims(h);
      // O formato de telhado escolhido (não o que vale: "duas águas" num L continua escolhido, e vale quatro).
      setHouseShape({ wallHeight: d.wallHeight, wallThickness: d.wallThickness, roofShape: h.roofShape ?? HOUSE_DEFAULTS.roofShape, roofPitch: d.roofPitch, eave: d.eave, battlements: !!h.battlements });
    }
  }

  const start = (kind: Starter) => {
    const s = SIZES[size]!;
    map.current?.start(kind, s.cols, s.rows);
  };

  async function download() {
    const blob = await map.current?.exportPng(0.5);
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mapa-planicie.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const current = TOOLS.find((t) => t.id === tool)!;
  const usesBrush = tool === "terreno" || tool === "detalhes" || tool === "arvores" || tool === "apagarObjetos";

  return (
    <main className={styles.page}>
      <aside className={styles.side}>
        {/* De volta à Forja (o editor abre em tela inteira, fora da casca do app). */}
        <Link href="/forja" className={styles.back}>
          <Icon name="back" size={16} /> Forja
        </Link>
        <header className={styles.head}>
          <h1>Editor de mapas</h1>
          <span className={styles.row}>
            <button type="button" className={styles.icon} disabled={!status?.canUndo} onClick={() => map.current?.undo()} title="Desfazer (Ctrl Z)" aria-label="Desfazer">
              ↶
            </button>
            <button type="button" className={styles.icon} disabled={!status?.canRedo} onClick={() => map.current?.redo()} title="Refazer (Ctrl Shift Z)" aria-label="Refazer">
              ↷
            </button>
          </span>
        </header>

        <section className={styles.group}>
          <div className={styles.tools}>
            {TOOLS.map((t) => (
              <button key={t.id} type="button" className={styles.tool} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                <Icon name={t.icon} size={16} />
                {t.nome}
              </button>
            ))}
          </div>
          <p className={styles.muted}>{current.dica}</p>
        </section>

        <section className={styles.group}>
          <h2>Andar</h2>
          <div className={styles.chips} role="radiogroup" aria-label="Andar">
            {["Térreo", "1º andar", "2º andar"].map((nome, k) => (
              <button key={nome} type="button" role="radio" aria-checked={(status?.level ?? 0) === k} className={styles.chip} onClick={() => map.current?.setLevel(k)}>
                {nome}
              </button>
            ))}
          </div>
          {(status?.level ?? 0) > 0 && <p className={styles.muted}>O que você põe entra neste andar. Os de baixo ficam escurecidos; os de cima, escondidos. A casa de baixo que tiver outra em cima ganha laje no lugar do telhado.</p>}
        </section>

        {(tool === "terreno" || tool === "forma") && (
          <section className={styles.group}>
            <h2>Terreno</h2>
            <div className={styles.swatches} role="radiogroup" aria-label="Terreno">
              {BRUSHABLE.map((b) => (
                <button key={b.id} type="button" role="radio" aria-checked={terrain === b.id} className={styles.swatch} onClick={() => setTerrain(b.id)}>
                  <span className={styles.swatchImg} data-terrain={b.id} style={b.swatch ? { backgroundImage: `url(${b.swatch})` } : undefined} />
                  {b.nome}
                </button>
              ))}
            </div>
          </section>
        )}

        {tool === "forma" && (
          <section className={styles.group}>
            <h2>Forma</h2>
            <div className={styles.chips} role="radiogroup" aria-label="Forma">
              {SHAPES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={shape === s.id} className={styles.chip} onClick={() => setShape(s.id)}>
                  {s.nome}
                </button>
              ))}
            </div>
          </section>
        )}

        {tool === "detalhes" && (
          <section className={styles.group}>
            <h2>Espalhar</h2>
            <div className={styles.chips} role="radiogroup" aria-label="Detalhes">
              {Object.entries(DETAIL_SETS).map(([id, s]) => (
                <button key={id} type="button" role="radio" aria-checked={detail === id} className={styles.chip} onClick={() => setDetail(id)}>
                  {s.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {tool === "objeto" && (
          <section className={styles.group}>
            <h2>Objeto</h2>
            <div className={styles.assets} role="radiogroup" aria-label="Objeto">
              {ASSETS.map((a) => (
                <button key={a.id} type="button" role="radio" aria-checked={asset === a.id} className={styles.asset} onClick={() => setAsset(a.id)} title={a.label}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageUrl(a.url)} alt="" />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {status?.selected && (tool === "selecionar" || tool === "objeto") && (
          <section className={styles.group}>
            <h2>{ASSETS.find((a) => a.id === status.selected!.asset)?.label ?? "Objeto"}</h2>
            <div className={styles.row}>
              <button type="button" className={styles.ghost} onClick={() => map.current?.rotateSelected(-15)}>
                Girar ↺
              </button>
              <button type="button" className={styles.ghost} onClick={() => map.current?.rotateSelected(15)}>
                Girar ↻
              </button>
            </div>
            <div className={styles.row}>
              <button type="button" className={styles.ghost} onClick={() => map.current?.scaleSelected(1 / 1.1)}>
                Menor
              </button>
              <button type="button" className={styles.ghost} onClick={() => map.current?.scaleSelected(1.1)}>
                Maior
              </button>
              <button type="button" className={styles.danger} onClick={() => map.current?.deleteSelected()}>
                Apagar
              </button>
            </div>
            {selAsset && stateList(selAsset).length > 1 && (
              <div className={styles.chips} role="radiogroup" aria-label="Estado">
                {stateList(selAsset).map((st) => (
                  <button key={st.id} type="button" role="radio" aria-checked={pieceState(selAsset, status.selected!.state).id === st.id} className={styles.chip} onClick={() => map.current?.setObjectState(status.selected!.id, st.id)}>
                    {st.label}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.row}>
              <label className={styles.field}>
                <span>Cor{selAsset?.tint !== undefined ? " (peça de tingir)" : ""}</span>
                <input
                  type="color"
                  className={styles.colorPick}
                  value={hex(status.selected.tint ?? 0xffffff)}
                  onClick={() => map.current?.checkpoint()}
                  onChange={(e) => map.current?.setSelectedTint(parseInt(e.target.value.slice(1), 16))}
                  aria-label="Cor do objeto"
                />
              </label>
              {status.selected.tint !== undefined && (
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => {
                    map.current?.checkpoint();
                    map.current?.setSelectedTint(selAsset?.tint ?? null);
                  }}
                >
                  Cor original
                </button>
              )}
            </div>
            {selAsset && (
              <button type="button" className={styles.ghost} onClick={() => setEditing({ asset: selAsset.id, state: pieceState(selAsset, status.selected!.state).id })}>
                Volumes e luz…
              </button>
            )}
            <label className={styles.field}>
              <span>Altura: {selHeight.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m</span>
              <input type="range" min={0.1} max={10} step={0.1} value={selHeight} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedHeight(Number(e.target.value))} />
            </label>
            <p className={styles.muted}>Luz mais baixa que o objeto não ilumina o topo dele, e ele faz sombra nela.</p>
          </section>
        )}

        {tool === "caminho" && (
          <section className={styles.group}>
            <h2>Caminho</h2>
            <div className={styles.chips} role="radiogroup" aria-label="Tipo de caminho">
              {PATHS.map((pd) => (
                <button
                  key={pd.id}
                  type="button"
                  role="radio"
                  aria-checked={pathKind === pd.id}
                  className={styles.chip}
                  onClick={() => {
                    setPathKind(pd.id);
                    setPathWidth(pd.width);
                  }}
                >
                  {pd.label}
                </button>
              ))}
            </div>
            <label className={styles.field}>
              <span>Largura: {pathWidth.toLocaleString("pt-BR")} quadrados</span>
              <input type="range" min={0.5} max={8} step={0.25} value={pathWidth} onChange={(e) => setPathWidth(Number(e.target.value))} />
            </label>
            <p className={styles.muted}>Estrada e cerca são faixas desenhadas por cima do chão (a cerca faz sombra na luz baixa). Rio, trilha e calçada pintam o próprio terreno: o rio ganha margem e espuma sozinho.</p>
          </section>
        )}

        {tool === "casa" && (
          <section className={styles.group}>
            <h2>Construção</h2>
            <div className={styles.chips} role="group" aria-label="Modelos">
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    // O modelo vale para as próximas: a selecionada fica como está.
                    map.current?.deselectHouse();
                    setHouseMode("desenhar");
                    setHouseForm(m.form);
                    setHouseShape(m.shape);
                    setFloor(m.floor);
                    setRoof(m.roof);
                    setWall(m.wall);
                  }}
                >
                  {m.nome}
                </button>
              ))}
            </div>
            <div className={styles.chips} role="radiogroup" aria-label="O que fazer">
              {(
                [
                  ["desenhar", "Desenhar"],
                  ["porta", "Porta"],
                  ["janela", "Janela"],
                ] as const
              ).map(([id, nome]) => (
                <button key={id} type="button" role="radio" aria-checked={houseMode === id} className={styles.chip} onClick={() => setHouseMode(id)}>
                  {nome}
                </button>
              ))}
            </div>
            {houseMode === "desenhar" && (
              <div className={styles.chips} role="radiogroup" aria-label="Formato">
                {FORMS.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={houseForm === f.id} className={styles.chip} onClick={() => setHouseForm(f.id)}>
                    {f.nome}
                  </button>
                ))}
              </div>
            )}
            {houseMode === "porta" && (
              <div className={styles.chips} role="radiogroup" aria-label="Largura da porta">
                {(
                  [
                    [1, "Porta"],
                    [2, "Porta dupla"],
                    [3, "Portão"],
                  ] as const
                ).map(([w, nome]) => (
                  <button key={w} type="button" role="radio" aria-checked={doorWidth === w} className={styles.chip} onClick={() => setDoorWidth(w)}>
                    {nome}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.chips} role="radiogroup" aria-label="Encaixe">
              {(
                [
                  ["grade", "Na grade"],
                  ["meia", "Meia grade"],
                  ["livre", "Livre"],
                ] as const
              ).map(([id, nome]) => (
                <button key={id} type="button" role="radio" aria-checked={snap === id} className={styles.chip} onClick={() => setSnap(id)}>
                  {nome}
                </button>
              ))}
            </div>
            <p className={styles.muted}>
              {houseMode === "porta"
                ? "Clique perto de uma parede para pôr a porta. Clique de novo para abrir; mais uma vez, tira."
                : houseMode === "janela"
                  ? "Clique perto de uma parede para pôr uma janela; clique de novo para tirar."
                  : houseForm === "livre"
                    ? "Clique os cantos, um por um. Clique no primeiro (ou dê dois cliques, ou Enter) para fechar."
                    : houseForm === "muralha"
                      ? "Clique os pontos da muralha. Dois cliques (ou Enter) terminam. Portão: ferramenta Porta, largura Portão."
                      : "Arraste para desenhar. Selecionada, arraste os pontos para mudar o formato; o ponto do meio de um lado cria uma quina, dois cliques numa quina tiram."}
            </p>
            {(status?.draft ?? 0) > 0 && (
              <div className={styles.row}>
                <span className={styles.muted}>{status!.draft} pontos</span>
                <button type="button" className={styles.chip} onClick={() => map.current?.finishDraft()}>
                  Terminar
                </button>
                <button type="button" className={styles.chip} onClick={() => map.current?.cancelDraft()}>
                  Desistir
                </button>
              </div>
            )}
            <h2>Medidas</h2>
            <label className={styles.field}>
              <span>Altura da parede: {meters(houseShape.wallHeight)}</span>
              <input type="range" min={2} max={20} step={0.25} value={houseShape.wallHeight} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => shapeField("wallHeight", Number(e.target.value))} />
            </label>
            <label className={styles.field}>
              <span>
                Espessura da parede: {meters(houseShape.wallThickness * 1.5)}
                {houseShape.wallThickness >= 0.45 ? " (dá para andar em cima)" : ""}
              </span>
              <input type="range" min={0.1} max={2} step={0.05} value={houseShape.wallThickness} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => shapeField("wallThickness", Number(e.target.value))} />
            </label>
            <div className={styles.chips} role="radiogroup" aria-label="Telhado">
              {(
                [
                  ["quatro", "Quatro águas"],
                  ["duas", "Duas águas"],
                  ["laje", "Laje"],
                  ["ameias", "Ameias"],
                  ["nenhum", "Sem telhado"],
                ] as const
              ).map(([id, nome]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={houseShape.roofShape === id}
                  className={styles.chip}
                  onClick={() => {
                    map.current?.checkpoint();
                    shapeField("roofShape", id);
                    // Laje e ameias pedem o material de laje (e sair delas volta para a palha), para não ficar palha plana.
                    if (id === "laje" || id === "ameias") setRoof("laje");
                    else if (roof === "laje") setRoof("palha");
                  }}
                >
                  {nome}
                </button>
              ))}
            </div>
            {houseShape.roofShape === "duas" && <p className={styles.muted}>Duas águas só no retângulo; nos outros formatos, o telhado sai de quatro águas.</p>}
            {(houseShape.roofShape === "quatro" || houseShape.roofShape === "duas") && (
              <label className={styles.field}>
                <span>Inclinação do telhado: {houseShape.roofPitch}°</span>
                <input type="range" min={15} max={70} step={5} value={houseShape.roofPitch} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => shapeField("roofPitch", Number(e.target.value))} />
              </label>
            )}
            {houseShape.roofShape !== "nenhum" && (
              <label className={styles.field}>
                <span>Beiral: {meters(houseShape.eave * 1.5)}</span>
                <input type="range" min={0} max={0.6} step={0.02} value={houseShape.eave} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => shapeField("eave", Number(e.target.value))} />
              </label>
            )}
            {(houseShape.roofShape === "nenhum" || houseForm === "muralha") && (
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={houseShape.battlements}
                  onChange={(e) => {
                    map.current?.checkpoint();
                    shapeField("battlements", e.target.checked);
                  }}
                />
                Ameias no alto da parede
              </label>
            )}
            <h2>Piso</h2>
            <div className={styles.swatches} role="radiogroup" aria-label="Piso">
              <button type="button" role="radio" aria-checked={floor === ""} className={styles.swatch} onClick={() => setFloor("")}>
                <span className={styles.swatchImg} />
                Sem piso
              </button>
              {FLOORS.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={floor === f.id} className={styles.swatch} onClick={() => setFloor(f.id)}>
                  <span className={styles.swatchImg} style={{ backgroundImage: `url(${f.url})` }} />
                  {f.label}
                </button>
              ))}
            </div>
            <h2>Parede</h2>
            <div className={styles.swatches} role="radiogroup" aria-label="Parede">
              {WALLS.map((w) => (
                <button key={w.id} type="button" role="radio" aria-checked={wall === w.id} className={styles.swatch} onClick={() => setWall(w.id)}>
                  <span className={styles.swatchImg} style={{ backgroundImage: `url(${w.url})`, backgroundSize: "auto 100%" }} />
                  {w.label}
                </button>
              ))}
            </div>
            <h2>Telhado</h2>
            <div className={styles.swatches} role="radiogroup" aria-label="Telhado">
              {ROOFS.map((r) => (
                <button key={r.id} type="button" role="radio" aria-checked={roof === r.id} className={styles.swatch} onClick={() => setRoof(r.id)}>
                  <span className={styles.swatchImg} style={{ backgroundImage: `url(${r.url})` }} />
                  {r.label}
                </button>
              ))}
            </div>
            {(
              [
                ["floor", "Cor do piso"],
                ["wall", "Cor das paredes"],
                ["roof", "Cor do telhado"],
              ] as const
            ).map(([key, nome]) => (
              <div key={key} className={styles.group}>
                <h2>{nome}</h2>
                <div className={styles.colors} role="radiogroup" aria-label={nome}>
                  {PALETTE.map((p) => (
                    <button
                      key={p.nome}
                      type="button"
                      role="radio"
                      aria-checked={colors[key] === p.cor}
                      className={styles.color}
                      title={p.nome}
                      aria-label={p.nome}
                      data-natural={p.cor === undefined || undefined}
                      style={p.cor === undefined ? undefined : { background: `#${p.cor.toString(16).padStart(6, "0")}` }}
                      onClick={() => setColors({ ...colors, [key]: p.cor })}
                    />
                  ))}
                  {/* Qualquer cor: o seletor do sistema (aceita hexadecimal). */}
                  <input type="color" className={styles.colorPick} value={hex(colors[key] ?? 0xffffff)} onChange={(e) => setColors({ ...colors, [key]: parseInt(e.target.value.slice(1), 16) })} aria-label={`${nome}: outra cor`} title="Outra cor" />
                </div>
              </div>
            ))}
            <label className={styles.check}>
              <input type="checkbox" checked={roofs} onChange={(e) => setRoofs(e.target.checked)} />
              Mostrar os telhados
            </label>
            {status?.selectedHouse && (
              <>
                <p className={styles.muted}>
                  {status.selectedHouse.open ? "Muralha" : "Construção"} com {meters(housePerimeter(status.selectedHouse) * 1.5)} de parede. O telhado dela some enquanto você edita.
                </p>
                <div className={styles.row}>
                  <span className={styles.muted}>Girar</span>
                  {[-90, -15, 15, 90].map((deg) => (
                    <button key={deg} type="button" className={styles.chip} onClick={() => map.current?.rotateSelectedHouse(deg)} aria-label={`Girar ${Math.abs(deg)}° ${deg < 0 ? "para a esquerda" : "para a direita"}`}>
                      {deg < 0 ? "↺" : "↻"} {Math.abs(deg)}°
                    </button>
                  ))}
                </div>
                <button type="button" className={styles.danger} onClick={() => map.current?.deleteSelectedHouse()}>
                  Apagar esta construção
                </button>
              </>
            )}
          </section>
        )}

        {tool === "luz" && (
          <section className={styles.group}>
            <h2>Luz</h2>
            <div className={styles.chips} role="radiogroup" aria-label="Tipo de luz">
              {LIGHTS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={lightKind === l.id} className={styles.chip} onClick={() => setLightKind(l.id)}>
                  {l.label}
                </button>
              ))}
            </div>
            <p className={styles.muted}>Cada luz tem altura: ilumina o topo só do que é mais baixo que ela. Paredes, porta fechada e o que é mais alto que a luz fazem sombra; janela e porta aberta deixam a luz vazar.</p>
            <p className={styles.muted}>Clicando em cima de um objeto (a carroça, um poste), a luz fica presa nele: anda junto e fica na altura dele. Arrastar para longe solta.</p>
            {lv && (
              <>
                <div className={styles.row}>
                  <label className={styles.field}>
                    <span>Cor</span>
                    <input type="color" className={styles.colorPick} value={hex(lv.color)} onClick={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedLight({ color: parseInt(e.target.value.slice(1), 16) })} aria-label="Cor da luz" />
                  </label>
                  {lv.attached && (
                    <button type="button" className={styles.ghost} onClick={() => map.current?.detachSelectedLight()}>
                      Soltar do objeto
                    </button>
                  )}
                </div>
                <label className={styles.field}>
                  <span>Pureza da cor: {Math.round(lv.saturation * 100)}%</span>
                  <input type="range" min={0} max={1} step={0.05} value={lv.saturation} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedLight({ saturation: Number(e.target.value) })} />
                </label>
                <label className={styles.field}>
                  <span>Brilho: {Math.round(lv.intensity * 100)}%</span>
                  <input type="range" min={0.1} max={1} step={0.05} value={lv.intensity} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedLight({ intensity: Number(e.target.value) })} />
                </label>
                <label className={styles.field}>
                  <span>
                    Altura: {lv.height.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} m{lv.attached ? " (a do objeto)" : ""}
                  </span>
                  <input type="range" min={0.1} max={8} step={0.1} value={lv.height} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedLight({ height: Number(e.target.value) })} />
                </label>
                <label className={styles.field}>
                  <span>Alcance: {lv.radius.toLocaleString("pt-BR")} quadrados</span>
                  <input type="range" min={1} max={16} step={0.5} value={lv.radius} onPointerDown={() => map.current?.checkpoint()} onChange={(e) => map.current?.setSelectedLight({ radius: Number(e.target.value) })} />
                </label>
                {lightById(status!.selectedLight!.kind)?.flame && (
                  <label className={styles.check}>
                    <input type="checkbox" checked={lv.flame} onChange={(e) => { map.current?.checkpoint(); map.current?.setSelectedLight({ flame: e.target.checked }); }} />
                    Mostrar a chama (sem ela, a luz fica invisível)
                  </label>
                )}
                <button type="button" className={styles.danger} onClick={() => map.current?.deleteSelectedLight()}>
                  Apagar esta luz
                </button>
              </>
            )}
          </section>
        )}

        {(tool === "detalhes" || tool === "arvores") && (
          <section className={styles.group}>
            <label className={styles.field}>
              Variação de tamanho: {Math.round(sizeVar * 100)}%
              <input type="range" min={0} max={0.5} step={0.05} value={sizeVar} onChange={(e) => setSizeVar(Number(e.target.value))} />
            </label>
            <label className={styles.field}>
              Variação de cor: {Math.round(colorVar * 100)}%
              <input type="range" min={0} max={0.3} step={0.02} value={colorVar} onChange={(e) => setColorVar(Number(e.target.value))} />
            </label>
          </section>
        )}

        {usesBrush && (
          <section className={styles.group}>
            <label className={styles.field}>
              Tamanho do pincel: {brush.toLocaleString("pt-BR")} {brush === 1 ? "quadrado" : "quadrados"}
              <input type="range" min={0.5} max={6} step={0.5} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
            </label>
            {tool !== "apagarObjetos" && tool !== "arvores" && (
              <label className={styles.field}>
                {tool === "detalhes" ? "Densidade" : "Força"}: {Math.round(strength * 100)}%
                <input type="range" min={0.1} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
              </label>
            )}
          </section>
        )}

        <section className={styles.group}>
          <h2>Hora do dia</h2>
          <label className={styles.field}>
            {formatHour(hour)} · {dayLight(hour).label}
            <input type="range" min={0} max={23.75} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="Hora do dia" />
          </label>
          <div className={styles.chips}>
            {[
              [6.5, "Amanhecer"],
              [12, "Meio-dia"],
              [17.4, "Entardecer"],
              [22, "Noite"],
            ].map(([h, label]) => (
              <button key={label} type="button" className={styles.chip} aria-pressed={hour === h} onClick={() => setHour(h as number)}>
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.group}>
          <h2>Mapa</h2>
          <label className={styles.check}>
            <input type="checkbox" checked={beach} onChange={(e) => setBeach(e.target.checked)} />
            Praia automática na beira da água
          </label>
          <h2>Grade</h2>
          <div className={styles.chips} role="radiogroup" aria-label="Tipo de grade">
            {GRIDS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={status?.grid.kind === g.id}
                className={styles.chip}
                onClick={() => {
                  map.current?.checkpoint();
                  map.current?.setGridConfig({ ...status!.grid, kind: g.id });
                }}
              >
                {g.nome}
              </button>
            ))}
          </div>
          {status && status.grid.kind !== "nenhuma" && (
            <>
              <label className={styles.field}>
                <span>
                  Cada casa da grade: {meters(status.grid.size)} ({((status.grid.size / 1.5) * 5).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pés)
                </span>
                <input
                  type="range"
                  min={GRID_MIN_M}
                  max={GRID_MAX_M}
                  step={0.25}
                  value={status.grid.size}
                  onPointerDown={() => map.current?.checkpoint()}
                  onChange={(e) => map.current?.setGridConfig({ ...status.grid, size: Number(e.target.value) })}
                />
              </label>
              <div className={styles.chips}>
                {[1.5, 3, 5].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={styles.chip}
                    aria-pressed={status.grid.size === m}
                    onClick={() => {
                      map.current?.checkpoint();
                      map.current?.setGridConfig({ ...status.grid, size: m });
                    }}
                  >
                    {meters(m)}
                  </button>
                ))}
              </div>
              <label className={styles.check}>
                <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />
                Mostrar a grade aqui
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={!!status.grid.inImage} onChange={(e) => map.current?.setGridConfig({ ...status.grid, inImage: e.target.checked })} />
                Grade na imagem baixada
              </label>
              {status.grid.kind !== "quadrada" && <p className={styles.muted}>A Mesa ainda só tem grade quadrada: a cena vai com quadrados do mesmo tamanho.</p>}
            </>
          )}
          <h2>Tamanho</h2>
          <p className={styles.muted}>
            {status ? `${status.cols} × ${status.rows} quadrados (${(status.cols * 1.5).toLocaleString("pt-BR")} × ${(status.rows * 1.5).toLocaleString("pt-BR")} m)` : ""}. Cresce até {MAX_CELLS} × {MAX_CELLS}.
          </p>
          <div className={styles.row}>
            {(
              [
                ["n", "Norte ↑"],
                ["s", "Sul ↓"],
                ["o", "Oeste ←"],
                ["l", "Leste →"],
              ] as const
            ).map(([side, nome]) => (
              <button key={side} type="button" className={styles.ghost} onClick={() => map.current?.grow(side)} title={`Mais 4 quadrados ao ${nome.split(" ")[0]!.toLowerCase()}`}>
                {nome}
              </button>
            ))}
          </div>
          <label className={styles.check}>
            <input type="checkbox" checked={autoGrow} onChange={(e) => setAutoGrow(e.target.checked)} />
            Crescer sozinho ao pintar além da borda
          </label>
          <p className={styles.muted}>
            Imagem: {status?.exportRect ? `${status.exportRect.w} × ${status.exportRect.h} quadrados (a área escolhida)` : "o mapa inteiro"}.
          </p>
          <div className={styles.row}>
            <button type="button" className={styles.ghost} onClick={() => setTool("recorte")}>
              Escolher a área
            </button>
            {status?.exportRect && (
              <button type="button" className={styles.ghost} onClick={() => map.current?.clearExportRect()}>
                Mapa inteiro
              </button>
            )}
          </div>
          <button type="button" className={styles.primary} onClick={() => void download()}>
            Baixar imagem
          </button>
        </section>

        <section className={styles.group}>
          <h2>Começar de novo</h2>
          <select className={styles.input} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Tamanho do mapa">
            {SIZES.map((s, i) => (
              <option key={s.nome} value={i}>
                {s.nome}
              </option>
            ))}
          </select>
          <div className={styles.row}>
            <button type="button" className={styles.ghost} onClick={() => start("ilha")}>
              Ilha
            </button>
            <button type="button" className={styles.ghost} onClick={() => start("campo")}>
              Campo
            </button>
            <button type="button" className={styles.ghost} onClick={() => start("mar")}>
              Só mar
            </button>
          </div>
          <p className={styles.muted}>O mapa fica guardado neste navegador. Dá para desfazer um recomeço com Ctrl Z.</p>
        </section>

        <MapLibrary map={mapObj} />

      </aside>
      <div ref={host} className={styles.canvas}>
        {!ready && !failed && <p className={styles.loading}>Preparando as texturas…</p>}
        {failed && <p className={styles.loading}>Não abriu: {failed}</p>}
      </div>
      {menu && <PieceMenu menu={menu} map={mapObj} onEdit={setEditing} onClose={() => setMenu(null)} />}
      {editing && assetById(editing.asset) && (
        <VolumeEditor
          def={assetById(editing.asset)!}
          stateId={editing.state}
          onClose={() => setEditing(null)}
          onApply={(edit) => {
            storeEdit(editing.asset, editing.state, edit);
            map.current?.refreshPiece(editing.asset);
          }}
        />
      )}
    </main>
  );
}

/** O menu radial de um objeto: os estados da peça e as ações. */
function PieceMenu({ menu, map, onEdit, onClose }: { menu: { x: number; y: number; id: number }; map: PaintMap | null; onEdit: (e: { asset: string; state: string }) => void; onClose: () => void }) {
  const o = map?.objectById(menu.id);
  const def = o ? assetById(o.asset) : undefined;
  if (!map || !o || !def) return null;
  const current = pieceState(def, o.state).id;
  const states = stateList(def);
  const items = [
    ...(states.length > 1 ? states.map((st) => ({ id: `estado:${st.id}`, label: st.label, active: st.id === current, onSelect: () => map.setObjectState(o.id, st.id) })) : []),
    { id: "volumes", label: "Volumes e luz…", onSelect: () => onEdit({ asset: def.id, state: current }) },
    { id: "girar", label: "Girar 45°", onSelect: () => map.rotateSelected(45) },
    { id: "apagar", label: "Apagar", danger: true, onSelect: () => map.deleteSelected() },
  ];
  return <ObjectMenu x={menu.x} y={menu.y} title={def.label} items={items} onClose={onClose} />;
}
