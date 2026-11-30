"use client";

import { Button, ColorPicker, cx, Icon } from "@fellowship/ui";
import { useEffect, useState } from "react";
import { readableOn } from "@fellowship/ui";
import {
  campaignDiceKey,
  DEFAULT_DICE,
  type DieStyle,
  prefsForDie,
  DICE_FONTS,
  diceFont,
  DIE_TYPES,
  DICE_PATTERNS,
  type DicePattern,
  type DiceView,
  parseDiceView,
  VIEW_KEY,
  prepareFaceUpload,
  type DieType,
  DICE_MATERIALS,
  DICE_PRESETS,
  DICE_SYMBOLS,
  DICE_TEXTURES,
  type DiceAdjust,
  type DicePrefs,
  NO_ADJUST,
  parseDicePrefs,
} from "@/lib/dice3d";
import { fetchMyDiceStyle, pushDiceStyle } from "@/lib/diceSync";
import { usePref } from "@/lib/prefs";
import { DicePreview } from "./DicePreview";
import { FacePreview } from "./FacePreview";
import styles from "./Dice.module.sass";

/** Cor de exemplo para "a cor de quem rolou" na prévia. */
const SAMPLE = "#3d6e8f";
const asset = (src: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${src}`;
const texUrl = (id?: string) => {
  const file = DICE_TEXTURES.find((t) => t.id === id)?.file;
  return file ? `url("${asset(`/dice/textures/${file}.webp`)}")` : undefined;
};

const TABS = [
  { id: "prontos", nome: "Prontos", icon: "sparkle" },
  { id: "numeros", nome: "Números", icon: "pencil" },
  { id: "cor", nome: "Cor e material", icon: "sun" },
  { id: "textura", nome: "Textura", icon: "layers" },
  { id: "extras", nome: "Símbolo, efeitos e som", icon: "star" },
] as const;

const SWATCHES = ["#7a1e2b", "#a8322c", "#d4a24c", "#a8762f", "#2f6b3a", "#3d6e8f", "#4b3f8f", "#6b5bd6", "#c06a9a", "#efe3c8", "#e8e6e1", "#2a2a2e", "#0d0f0c"];

/**
 * Editor de dados: à esquerda os dados rolando e as faces de perto (para acertar a posição dos números); à direita,
 * cada parte do estilo com amostras. Tudo fica salvo neste navegador e vale para os seus dados na Mesa.
 */
export function DiceStudio({ campaign }: { campaign?: { id: string; name: string } }) {
  // Estilo geral ou o de uma campanha (sobrepõe o geral só nela; vazio = usa o geral).
  const [generalRaw, setGeneral] = usePref<string>("dados", "");
  const [campaignRaw, setCampaign] = usePref<string>(campaign ? campaignDiceKey(campaign.id) : "dados:sem-campanha", "");
  const ownCampaign = !!campaign && !!campaignRaw;
  const raw = ownCampaign ? campaignRaw : generalRaw;
  const setRaw = ownCampaign ? setCampaign : setGeneral;
  const prefs = parseDicePrefs(raw || null);
  const set = (patch: Partial<DicePrefs>) => {
    const next = JSON.stringify({ ...prefs, ...patch });
    setRaw(next);
    // Também vai para a conta: os outros jogadores veem os seus dados assim.
    pushDiceStyle(next, ownCampaign ? campaign!.id : undefined);
  };
  // Outro aparelho: sem estilo neste navegador, traz o da conta.
  useEffect(() => {
    if (generalRaw) return;
    void fetchMyDiceStyle().then((r) => r && setGeneral(r));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Cor, material e textura: de todos os dados ou de um tipo só.
  const [styleDie, setStyleDie] = useState<string>("todos");
  const eff = styleDie === "todos" ? prefs : prefsForDie(prefs, styleDie);
  const setStyle = (patch: DieStyle) => (styleDie === "todos" ? set(patch) : set({ porDado: { ...prefs.porDado, [styleDie]: { ...prefs.porDado?.[styleDie], ...patch } } }));
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("numeros");
  // Ajuste da fonte inteira ("todos") ou de um dado só (soma ao da fonte).
  const [die, setDie] = useState<DieType | "todos">("todos");
  const adjKey = die === "todos" ? prefs.fonte : `${prefs.fonte}:${die}`;
  const adj: DiceAdjust = { ...NO_ADJUST, ...prefs.ajustes[adjKey] };
  const setAdj = (patch: Partial<DiceAdjust>) => set({ ajustes: { ...prefs.ajustes, [adjKey]: { ...adj, ...patch } } });
  const bodyColor = eff.cor ?? SAMPLE;
  const [setName, setSetName] = useState("");
  const [viewRaw, setViewRaw] = usePref<string>(VIEW_KEY, "");
  const view = parseDiceView(viewRaw || null);
  const setView = (patch: Partial<DiceView>) => setViewRaw(JSON.stringify({ ...view, ...patch }));
  const dieChips = (
    <div className={styles.chips} role="radiogroup" aria-label="Para quais dados">
      {["todos", ...DIE_TYPES, "d100"].map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={styleDie === d}
          className={cx(styles.chip, styleDie === d && styles.chipOn, d !== "todos" && prefs.porDado?.[d] && styles.chipMark)}
          onClick={() => setStyleDie(d)}
        >
          {d === "todos" ? "Todos os dados" : d}
        </button>
      ))}
      {styleDie !== "todos" && prefs.sets.length > 0 && (
        <select
          className={styles.setSelect}
          value={prefs.porDado?.[styleDie]?.set ?? ""}
          aria-label={`Set do ${styleDie}`}
          onChange={(e) => set({ porDado: { ...prefs.porDado, [styleDie]: { ...prefs.porDado?.[styleDie], set: e.target.value || undefined } } })}
        >
          <option value="">Sem set (ajustar à mão)</option>
          {prefs.sets.map((x) => (
            <option key={x.id} value={x.id}>
              Set: {x.nome}
            </option>
          ))}
        </select>
      )}
      {styleDie !== "todos" && prefs.porDado?.[styleDie] && (
        <button type="button" className={styles.chip} onClick={() => set({ porDado: Object.fromEntries(Object.entries(prefs.porDado).filter(([k]) => k !== styleDie)) })}>
          Usar o de todos no {styleDie}
        </button>
      )}
    </div>
  );

  return (
    <div className={styles.studio}>
      <div className={styles.studioPreview}>
        <DicePreview prefs={prefs} color={SAMPLE} big tests />
        <FacePreview prefs={prefs} color={SAMPLE} die={tab === "numeros" ? die : "todos"} />
        <p className={styles.help}>
          Como escrever fórmulas (kh, kl, contas)? <a href="/ajuda/dados">Veja a ajuda das fórmulas</a>.
        </p>
        <p className={styles.help}>Em cima, os dados rolando como na Mesa. Embaixo, as faces de perto: a cruz marca o centro, para conferir se o número está no meio.</p>
      </div>

      <div className={styles.studioControls}>
        {campaign && (
          <div className={styles.scope}>
            <strong>Campanha {campaign.name}</strong>
            {ownCampaign ? (
              <>
                <span className={styles.help}>Estes dados valem só nesta campanha.</span>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    setCampaign("");
                    pushDiceStyle("", campaign.id);
                  }}
                >
                  Voltar a usar o meu estilo geral
                </button>
              </>
            ) : (
              <>
                <span className={styles.help}>Esta campanha usa o seu estilo geral.</span>
                <button
                  type="button"
                  className={cx(styles.chip, styles.chipOn)}
                  onClick={() => {
                    const start = generalRaw || JSON.stringify(DEFAULT_DICE);
                    setCampaign(start);
                    pushDiceStyle(start, campaign.id);
                  }}
                >
                  Personalizar só para esta campanha
                </button>
              </>
            )}
          </div>
        )}
        <nav className={styles.tabs} role="tablist" aria-label="Partes do dado">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={cx(styles.tab, tab === t.id && styles.tabOn)} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} size={16} /> {t.nome}
            </button>
          ))}
        </nav>

        {tab === "prontos" && (
          <section className={styles.group}>
            <h2 className={styles.h2}>Seus sets</h2>
            <p className={styles.help}>Guarde o estilo de agora com um nome. Depois, em Cor e material, cada tipo de dado pode usar um set (o seu d20 de um, o resto de outro).</p>
            <div className={styles.setRow}>
              <input className={styles.setInput} value={setName} maxLength={40} placeholder="Nome do set" onChange={(e) => setSetName(e.target.value)} />
              <Button
                icon="plus"
                onClick={() => {
                  const nome = setName.trim() || `Set ${prefs.sets.length + 1}`;
                  const { sets: _s, porDado: _p, ...estilo } = prefs;
                  void _s;
                  void _p;
                  set({ sets: [...prefs.sets, { id: `${Date.now().toString(36)}`, nome, estilo }] });
                  setSetName("");
                }}
              >
                Guardar como set
              </Button>
            </div>
            {prefs.sets.length > 0 && (
              <ul className={styles.setList}>
                {prefs.sets.map((x) => (
                  <li key={x.id}>
                    <span
                      className={styles.setSwatch}
                      style={{ background: patternCss(x.estilo.padrao ?? "liso", x.estilo.cor ?? SAMPLE, x.estilo.cor2 ?? "#d4a24c"), fontFamily: diceFont(x.estilo.fonte ?? "classica").family() }}
                    >
                      20
                    </span>
                    <strong>{x.nome}</strong>
                    <button type="button" className={styles.chip} onClick={() => set({ ...x.estilo })}>
                      Usar em todos
                    </button>
                    <button
                      type="button"
                      className={styles.chip}
                      onClick={() => set({ sets: prefs.sets.filter((y) => y.id !== x.id), porDado: Object.fromEntries(Object.entries(prefs.porDado).filter(([, v]) => v?.set !== x.id)) })}
                    >
                      Apagar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <h2 className={styles.h2}>Prontos</h2>
            <p className={styles.help}>Combinações prontas. Escolher uma preenche tudo; dá para mexer depois.</p>
            <div className={styles.tiles}>
              {DICE_PRESETS.map((p) => (
                <button key={p.id} type="button" className={styles.tile} onClick={() => set(p.prefs)}>
                  <span
                    className={styles.tileArt}
                    data-texture={p.prefs.textura !== "none" ? "" : undefined}
                    style={{
                      ["--die" as string]: p.prefs.cor ?? SAMPLE,
                      color: p.prefs.numeros ?? "#fff",
                      fontFamily: diceFont(p.prefs.fonte ?? "classica").family(),
                      backgroundImage: texUrl(p.prefs.textura),
                    }}
                  >
                    <span className={styles.miniD20}>{p.prefs.simbolo || "20"}</span>
                  </span>
                  <strong>{p.nome}</strong>
                  {p.saga && <span className={styles.badge}>Saga</span>}
                  <span className={styles.help}>{p.descricao}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === "numeros" && (
          <>
            <section className={styles.group}>
              <h2 className={styles.h2}>Fonte</h2>
              <div className={styles.fontGrid}>
                {DICE_FONTS.map((f) => (
                  <button key={f.id} type="button" className={cx(styles.fontTile, prefs.fonte === f.id && styles.tileOn)} onClick={() => set({ fonte: f.id })} aria-pressed={prefs.fonte === f.id}>
                    <span className={styles.fontSample} style={{ fontFamily: f.family() }}>
                      20
                    </span>
                    <span className={styles.fontName}>{f.nome}</span>
                    <span className={styles.help}>{f.estilo}</span>
                  </button>
                ))}
              </div>
              <div className={styles.chips}>
                <button type="button" className={cx(styles.chip, prefs.numerais === "normal" && styles.chipOn)} onClick={() => set({ numerais: "normal" })}>
                  Números normais
                </button>
                <button type="button" className={cx(styles.chip, prefs.numerais === "ascii" && styles.chipOn)} onClick={() => set({ numerais: "ascii" })}>
                  Números em ASCII
                </button>
              </div>
              {prefs.numerais === "ascii" && (
                <p className={styles.help}>Cada número desenhado com traços, como num visor de sete segmentos (sempre na fonte de terminal). Fica melhor nos dados grandes.</p>
              )}
            </section>

            <section className={styles.group}>
              <h2 className={styles.h2}>Posição dos números</h2>
              <label className={styles.switchRow}>
                <input type="checkbox" role="switch" checked={prefs.auto} onChange={(e) => set({ auto: e.target.checked })} />
                <span>
                  Centralizar sozinho <span className={styles.help}>Mede o número em cada fonte e põe no meio da face, com a altura dos números da Arial.</span>
                </span>
              </label>
              <label className={styles.switchRow}>
                <input type="checkbox" role="switch" checked={prefs.dentro} onChange={(e) => set({ dentro: e.target.checked })} />
                <span>
                  Manter dentro da face <span className={styles.help}>Encolhe o número que passaria da borda (desligue se quiser números grandes, saindo da face).</span>
                </span>
              </label>
              <p className={styles.help}>
                Ajuste fino da fonte {DICE_FONTS.find((f) => f.id === prefs.fonte)?.nome}. Em “Todos” vale para todos os dados; escolha um dado para acertar só ele (soma ao de todos).
              </p>
              <div className={styles.chips} role="radiogroup" aria-label="Dado">
                {(["todos", ...DIE_TYPES] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={die === d}
                    className={cx(styles.chip, die === d && styles.chipOn, d !== "todos" && prefs.ajustes[`${prefs.fonte}:${d}`] && styles.chipMark)}
                    onClick={() => setDie(d)}
                  >
                    {d === "todos" ? "Todos" : d}
                  </button>
                ))}
              </div>
              <Slider label="Para os lados" value={adj.x} min={-20} max={20} step={0.5} unit="%" onChange={(x) => setAdj({ x })} />
              <Slider label="Para cima e para baixo" value={adj.y} min={-20} max={20} step={0.5} unit="%" onChange={(y) => setAdj({ y })} />
              <Slider label="Tamanho" value={Math.round(adj.escala * 100)} min={50} max={160} step={1} unit="%" onChange={(v) => setAdj({ escala: v / 100 })} />
              <div>
                <Button icon="close" onClick={() => setAdj(NO_ADJUST)}>
                  {die === "todos" ? "Zerar ajuste desta fonte" : `Zerar ajuste do ${die}`}
                </Button>
              </div>
            </section>
          </>
        )}

        {tab === "cor" && (
          <>
            <section className={styles.group}>
              <h2 className={styles.h2}>Cor do dado</h2>
              <div className={styles.swatches}>
                <button type="button" className={cx(styles.swatchBtn, styles.swatchAuto, eff.cor === null && styles.tileOn)} onClick={() => setStyle({ cor: null })} title="Cor de quem rolou">
                  <Icon name="users" size={16} />
                </button>
                {SWATCHES.map((c) => (
                  <button key={c} type="button" className={cx(styles.swatchBtn, eff.cor === c && styles.tileOn)} style={swatch(c)} onClick={() => setStyle({ cor: c })} aria-label={c} />
                ))}
              </div>
              <p className={styles.help}>{eff.cor === null ? "Cada personagem rola na própria cor." : "Uma cor só, para todos os seus dados."}</p>
              {eff.cor !== null && <ColorPicker label="Outra cor" value={eff.cor} onChange={(cor) => setStyle({ cor })} />}
            </section>
            <section className={styles.group}>
              <h2 className={styles.h2}>Cor dos números</h2>
              <div className={styles.swatches}>
                <button type="button" className={cx(styles.swatchBtn, styles.swatchAuto, eff.numeros === null && styles.tileOn)} onClick={() => setStyle({ numeros: null })} title="Automática">
                  A
                </button>
                {["#ffffff", "#fff1c9", "#f2e28b", "#7fd18b", "#e8e6e1", "#2a2a2e", "#4a3218", "#0d0f0c"].map((c) => (
                  <button key={c} type="button" className={cx(styles.swatchBtn, eff.numeros === c && styles.tileOn)} style={swatch(c)} onClick={() => setStyle({ numeros: c })} aria-label={c} />
                ))}
              </div>
              {eff.numeros !== null && <ColorPicker label="Outra cor" value={eff.numeros} onChange={(numeros) => setStyle({ numeros })} />}
            </section>
            <section className={styles.group}>
              <h2 className={styles.h2}>Contorno dos números</h2>
              <div className={styles.swatches}>
                <button
                  type="button"
                  className={cx(styles.swatchBtn, styles.swatchNone, prefs.contorno === "nenhum" && styles.tileOn)}
                  onClick={() => set({ contorno: "nenhum" })}
                  title="Sem contorno"
                >
                  <Icon name="close" size={14} />
                </button>
                <button
                  type="button"
                  className={cx(styles.swatchBtn, styles.swatchAuto, prefs.contorno === "auto" && styles.tileOn)}
                  onClick={() => set({ contorno: "auto" })}
                  title="Automático: contrasta com o número"
                >
                  A
                </button>
                {["#000000", "#ffffff", "#2a1a08", "#fff1c9", "#7a1e2b", "#1d3b52"].map((c) => (
                  <button key={c} type="button" className={cx(styles.swatchBtn, prefs.contorno === c && styles.tileOn)} style={swatch(c)} onClick={() => set({ contorno: c })} aria-label={c} />
                ))}
              </div>
              <p className={styles.help}>{prefs.contorno === "auto" ? "Escuro em número claro e claro em número escuro: ajuda a ler em dados com textura." : "Uma borda em volta de cada número."}</p>
              {prefs.contorno !== "nenhum" && prefs.contorno !== "auto" && <ColorPicker label="Outra cor" value={prefs.contorno} onChange={(contorno) => set({ contorno })} />}
            </section>
            <section className={styles.group}>
              <h2 className={styles.h2}>Padrão em duas cores</h2>
              <div className={styles.texGrid}>
                {DICE_PATTERNS.map((pt) => (
                  <button key={pt.id} type="button" className={cx(styles.texTile, eff.padrao === pt.id && styles.tileOn)} onClick={() => setStyle({ padrao: pt.id })}>
                    <span className={styles.texArt} style={{ background: patternCss(pt.id, bodyColor, eff.cor2), backgroundBlendMode: "normal" }} />
                    {pt.nome}
                  </button>
                ))}
              </div>
              {eff.padrao !== "liso" && (
                <>
                  <div className={styles.swatches}>
                    {SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={cx(styles.swatchBtn, eff.cor2 === c && styles.tileOn)}
                        style={swatch(c)}
                        onClick={() => setStyle({ cor2: c })}
                        aria-label={`Segunda cor ${c}`}
                      />
                    ))}
                  </div>
                  <ColorPicker label="Segunda cor" value={eff.cor2} onChange={(cor2) => setStyle({ cor2 })} />
                </>
              )}
            </section>
            <section className={styles.group}>
              <h2 className={styles.h2}>Material</h2>
              <div className={styles.tiles4}>
                {DICE_MATERIALS.map((m) => (
                  <button key={m.id} type="button" className={cx(styles.matTile, eff.material === m.id && styles.tileOn)} onClick={() => setStyle({ material: m.id })}>
                    <span className={styles.matArt} data-material={m.id} style={{ ["--mat" as string]: bodyColor }} />
                    {m.nome}
                  </button>
                ))}
              </div>
              <p className={styles.help}>Vidro e metal refletem um estúdio de luz; o vidro também fica translúcido.</p>
            </section>
          </>
        )}

        {tab === "textura" && (
          <section className={styles.group}>
            {dieChips}
            <div className={styles.texGrid}>
              {DICE_TEXTURES.map((t) => (
                <button key={t.id} type="button" className={cx(styles.texTile, eff.textura === t.id && styles.tileOn)} onClick={() => setStyle({ textura: t.id })}>
                  <span className={styles.texArt} style={{ backgroundColor: bodyColor, backgroundImage: texUrl(t.id) }} />
                  {t.nome}
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === "extras" && (
          <>
            <SymbolPicker
              title="No maior número"
              help="O maior de cada dado (o 20 do d20, o 6 do d6, o 12 do d12): o símbolo bom."
              value={prefs.simbolo}
              none="20"
              image={prefs.imagemMax}
              onChange={(simbolo) => set({ simbolo })}
              onImage={(imagemMax) => set({ imagemMax })}
            />
            <SymbolPicker
              title="No 1"
              help="O 1 de cada dado: o símbolo ruim."
              value={prefs.simboloMin}
              none="1"
              image={prefs.imagemMin}
              onChange={(simboloMin) => set({ simboloMin })}
              onImage={(imagemMin) => set({ imagemMin })}
            />
            {(prefs.imagemMax || prefs.imagemMin) && (
              <label className={styles.switchRow}>
                <input type="checkbox" role="switch" checked={prefs.imagemCor} onChange={(e) => set({ imagemCor: e.target.checked })} />
                <span>
                  Pintar as imagens na cor dos números <span className={styles.help}>Vira uma silhueta, como os símbolos. Desligado, a imagem fica com as cores dela.</span>
                </span>
              </label>
            )}
            <p className={styles.help}>Emoji também vale: ele vira uma silhueta na cor dos números, para destacar no dado.</p>
            <section className={styles.group}>
              <h2 className={styles.h2}>Na sua tela</h2>
              <p className={styles.help}>Só para você (acessibilidade): não muda as rolagens nem o que os outros veem.</p>
              <Slider label="Tamanho dos dados" value={view.tamanho} min={50} max={200} step={5} unit="%" onChange={(tamanho) => setView({ tamanho })} />
              <Slider label="Tempo na mesa depois de parar" value={view.permanencia} min={0} max={30} step={1} unit="s" onChange={(permanencia) => setView({ permanencia })} />
              <p className={styles.help}>{view.permanencia === 0 ? "Os dados ficam até 10 minutos, ou até a mesa ser limpa." : `Somem ${view.permanencia} s depois da última rolagem parar.`}</p>
            </section>
            <section className={styles.group}>
              <h2 className={styles.h2}>Efeitos e som</h2>
              <label className={styles.switchRow}>
                <input type="checkbox" role="switch" checked={prefs.criticos} onChange={(e) => set({ criticos: e.target.checked })} />
                <span>
                  Crítico e falha <span className={styles.help}>O dado acende no 20 natural e racha no 1 natural.</span>
                </span>
              </label>
              <label className={styles.switchRow}>
                <input type="checkbox" role="switch" checked={prefs.som} onChange={(e) => set({ som: e.target.checked })} />
                <span>
                  Som <span className={styles.help}>Barulho dos dados na mesa.</span>
                </span>
              </label>
              {prefs.som && <Slider label="Volume" value={prefs.volume} min={0} max={100} step={1} unit="%" onChange={(volume) => set({ volume })} />}
            </section>
          </>
        )}

        <div className={styles.footer}>
          <Button icon="close" onClick={() => set({ ...DEFAULT_DICE, sets: prefs.sets })}>
            Voltar tudo ao padrão
          </Button>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className={styles.slider}>
      <span className={styles.sliderHead}>
        {label}
        <output>
          {value > 0 && unit === "%" && min < 0 ? "+" : ""}
          {value}
          {unit}
        </output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Amostra de cor com a borda contrastando (amostra escura em fundo escuro não some). */
function swatch(c: string) {
  return { background: c, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${readableOn(c)} 45%, transparent)` };
}

function SymbolPicker({
  title,
  help,
  value,
  none,
  image,
  onChange,
  onImage,
}: {
  title: string;
  help: string;
  value: string;
  none: string;
  image: string | null;
  onChange: (v: string) => void;
  onImage: (v: string | null) => void;
}) {
  const custom = value && !DICE_SYMBOLS.includes(value);
  return (
    <section className={styles.group}>
      <h2 className={styles.h2}>{title}</h2>
      <p className={styles.help}>{help}</p>
      <div className={styles.symbols}>
        {DICE_SYMBOLS.map((s) => (
          <button key={s || "nenhum"} type="button" className={cx(styles.symbolTile, value === s && styles.tileOn)} onClick={() => onChange(s)}>
            {s || <span className={styles.symbolNone}>{none}</span>}
          </button>
        ))}
        <input
          className={cx(styles.symbolTile, styles.symbolInput, custom && styles.tileOn)}
          value={custom ? value : ""}
          placeholder="🙂"
          aria-label={`${title}: outro símbolo ou emoji`}
          onChange={(e) => onChange([...e.target.value].slice(-2).join(""))}
        />
      </div>
      <div className={styles.imageRow}>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.imageThumb} src={image} alt="" />
        )}
        <label className={styles.chip}>
          <input
            type="file"
            accept="image/png,image/webp,image/svg+xml,image/jpeg,image/gif"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onImage(await prepareFaceUpload(file));
            }}
          />
          {image ? "Trocar imagem" : "Enviar imagem ou ícone"}
        </label>
        {image && (
          <button type="button" className={styles.chip} onClick={() => onImage(null)}>
            Tirar imagem
          </button>
        )}
      </div>
      <p className={styles.help}>Melhor: PNG ou SVG quadrado, com fundo transparente, de 128×128 px ou mais. Imagens que não forem quadradas são cortadas no meio.</p>
    </section>
  );
}

/** Amostra do padrão em CSS (o dado usa um desenho igual, feito em canvas). */
function patternCss(kind: DicePattern, c1: string, c2: string) {
  switch (kind) {
    case "gradiente":
      return `linear-gradient(135deg, ${c1}, ${c2})`;
    case "metade":
      return `linear-gradient(135deg, ${c1} 50%, ${c2} 50%)`;
    case "manchas":
      return `radial-gradient(circle at 25% 30%, ${c2} 0 14%, transparent 15%), radial-gradient(circle at 70% 65%, ${c2} 0 18%, transparent 19%), radial-gradient(circle at 80% 20%, ${c2} 0 8%, transparent 9%), ${c1}`;
    case "listras":
      return `repeating-linear-gradient(135deg, ${c1} 0 14px, ${c2} 14px 22px)`;
    case "veios":
      return `linear-gradient(100deg, transparent 40%, ${c2} 42%, transparent 46%), linear-gradient(70deg, transparent 62%, ${c2} 63%, transparent 66%), ${c1}`;
    default:
      return c1;
  }
}
