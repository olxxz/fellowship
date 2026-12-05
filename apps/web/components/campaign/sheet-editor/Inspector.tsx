"use client";

import { IconButton, cx, toast } from "@fellowship/ui";
import { useRef, useState, type ReactNode } from "react";
import { kindInfo } from "@/lib/compendium";
import { normKey } from "@/lib/sheets/expr";
import { COMPENDIUM_SOURCES, NODE_TYPES, hasKey, type AnyNode, type Appearance, type ElementNode, type IconRef, type Overflow, type RollBand, type SheetNode, type SheetTemplate } from "@/lib/sheets/ficha/model";
import { findNode, keysInScope, scopeNodes } from "@/lib/sheets/ficha/tree";
import { LOCALS, numericRootKeys, variablesAt } from "@/lib/sheets/ficha/variables";
import { prepareObjectImage, uploadPublic } from "@/lib/upload";
import { ShapeIcon } from "@/components/sheet/tree/Meter";
import { SHAPES } from "@/components/sheet/tree/shapes";
import { FormulaInput } from "./FormulaInput";
import styles from "./SheetEditor.module.sass";

type Patch = (p: Partial<AnyNode>) => void;

// ─────────────────────────────── Peças ───────────────────────────────

export function Field({ label, children, help, wide }: { label: string; children: ReactNode; help?: string; wide?: boolean }) {
  return (
    <label className={cx(styles.field, wide && styles.wide)}>
      <span className={styles.fieldLabel}>{label}</span>
      {children}
      {help && <span className={styles.fieldHelp}>{help}</span>}
    </label>
  );
}

export function TextIn({ value, onChange, placeholder, max = 80, label }: { value: string; onChange: (v: string) => void; placeholder?: string; max?: number; label?: string }) {
  return <input className={styles.input} value={value} placeholder={placeholder} maxLength={max} aria-label={label} onChange={(e) => onChange(e.target.value)} />;
}

function NumIn({ value, onChange, min, max, label }: { value: number | undefined; onChange: (v: number | undefined) => void; min?: number; max?: number; label?: string }) {
  return (
    <input
      className={cx(styles.input, styles.numberInput)}
      type="number"
      value={value ?? ""}
      min={min}
      max={max}
      aria-label={label}
      onChange={(e) => {
        if (e.target.value === "") return onChange(undefined);
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n)));
      }}
    />
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={styles.check}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div className={styles.segmented} role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={styles.segment} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

const COLORS = ["#e5534b", "#e08a2c", "#d4a72c", "#3fb950", "#2fb5a5", "#5b8def", "#8e8cd8", "#c46bd6", "#9b9ba5"];

function ColorIn({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className={styles.colors} role="radiogroup" aria-label="Cor">
      {COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value.toLowerCase() === c} aria-label={c} className={styles.swatch} style={{ background: c }} onClick={() => onChange(c)} />
      ))}
      <input type="color" className={styles.colorPick} value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#e5534b"} aria-label="Outra cor" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// ─────────────────────────────── Aparência ───────────────────────────────

function IconPicker({ value, onChange, color, meId }: { value: IconRef; onChange: (v: IconRef) => void; color: string; meId: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function upload(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const blob = await prepareObjectImage(f);
      // Na pasta da própria pessoa: vale para o modelo em qualquer campanha.
      const url = await uploadPublic("perfis", meId, "ficha-icone", blob);
      onChange({ url });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  return (
    <div className={styles.iconGrid} role="radiogroup" aria-label="Forma" style={{ ["--meter" as string]: color }}>
      {SHAPES.map((s) => (
        <button key={s.nome} type="button" role="radio" aria-checked={"nome" in value && value.nome === s.nome} aria-label={s.rotulo} title={s.rotulo} className={styles.iconChoice} onClick={() => onChange({ nome: s.nome })}>
          <ShapeIcon icon={{ nome: s.nome }} fill={1} />
        </button>
      ))}
      {"url" in value && (
        <button type="button" role="radio" aria-checked className={styles.iconChoice} aria-label="Imagem enviada">
          <ShapeIcon icon={value} fill={1} />
        </button>
      )}
      <button type="button" className={styles.iconUpload} disabled={busy} onClick={() => file.current?.click()} title="A imagem vira um molde pintado na cor (PNG com fundo transparente)">
        {busy ? "Enviando…" : "Enviar forma"}
      </button>
      <input ref={file} type="file" accept="image/png,image/webp,image/gif" hidden onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}

function AppearanceEditor({ value, onChange, color, kinds, meId }: { value: Appearance; onChange: (v: Appearance) => void; color: string; kinds: Array<Appearance["tipo"]>; meId: string }) {
  const names: Record<Appearance["tipo"], string> = { barra: "Barra", icones: "Ícones", enche: "Um que enche", numero: "Número" };
  const icon: IconRef = value.tipo === "icones" || value.tipo === "enche" ? value.icone : { nome: "coracao" };
  return (
    <div className={styles.stack}>
      <Segmented
        label="Aparência"
        value={value.tipo}
        options={kinds.map((k) => [k, names[k]])}
        onChange={(tipo) => onChange(tipo === "icones" ? { tipo, icone: icon } : tipo === "enche" ? { tipo, icone: icon } : { tipo })}
      />
      {(value.tipo === "icones" || value.tipo === "enche") && <IconPicker value={value.icone} color={color} meId={meId} onChange={(icone) => onChange({ ...value, icone })} />}
      {value.tipo === "icones" && (
        <Field label="Cada ícone vale" help="Vida 120 com 10 por ícone: 12 corações.">
          <NumIn value={value.porIcone ?? 1} min={0.5} max={1000} label="Cada ícone vale" onChange={(n) => onChange({ ...value, porIcone: n && n !== 1 ? n : undefined })} />
        </Field>
      )}
    </div>
  );
}

// ─────────────────────────────── Regras e faixas ───────────────────────────────

function OverflowEditor({ value, onChange, t, selfKey }: { value?: Overflow; onChange: (v: Overflow | undefined) => void; t: SheetTemplate; selfKey: string }) {
  const targets = numericRootKeys(t).filter((k) => normKey(k.key) !== normKey(selfKey));
  return (
    <div className={styles.rule}>
      <Check checked={!!value} onChange={(on) => onChange(on ? { alvo: targets[0]?.key ?? "nivel", passo: 1 } : undefined)}>
        Ao chegar no máximo, sobe outra variável
      </Check>
      {value && (
        <>
          <div className={styles.row}>
            <Field label="Sobe">
              <select className={styles.input} value={normKey(value.alvo)} onChange={(e) => onChange({ ...value, alvo: e.target.value })}>
                {!targets.some((k) => normKey(k.key) === normKey(value.alvo)) && <option value={normKey(value.alvo)}>{value.alvo} (não existe)</option>}
                {targets.map((k) => (
                  <option key={k.key} value={normKey(k.key)}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Em">
              <NumIn value={value.passo} label="Passo" onChange={(n) => onChange({ ...value, passo: n ?? 1 })} />
            </Field>
          </div>
          <Check checked={value.sobra !== false} onChange={(v) => onChange({ ...value, sobra: v ? undefined : false })}>
            Guardar a sobra (350 de 100 → sobe e fica com 250)
          </Check>
          <Check checked={!!value.desce} onChange={(v) => onChange({ ...value, desce: v || undefined })}>
            Abaixo de zero, desce a outra variável
          </Check>
        </>
      )}
    </div>
  );
}

function BandsEditor({ value, onChange, t, parentId }: { value?: RollBand[]; onChange: (v: RollBand[] | undefined) => void; t: SheetTemplate; parentId: string | null }) {
  const bands = value ?? [];
  const vars = variablesAt(t, parentId, LOCALS.faixa).vars;
  const set = (list: RollBand[]) => onChange(list.length ? list : undefined);
  return (
    <div className={styles.stack}>
      <span className={styles.fieldHelp}>Nomes para o resultado (PbtA: até 6 falha, 7 a 9 &quot;sim, mas&quot;, 10 ou mais sucesso). Limites podem ser fórmulas com {"{resultado}"}.</span>
      {bands.map((b, i) => (
        <div key={i} className={styles.band}>
          <div className={styles.bandRange}>
            <FormulaInput label="De" value={b.de ?? ""} vars={vars} placeholder="sem limite" onChange={(de) => set(bands.map((x, j) => (j === i ? { ...x, de: de || undefined } : x)))} />
            <FormulaInput label="Até" value={b.ate ?? ""} vars={vars} placeholder="sem limite" onChange={(ate) => set(bands.map((x, j) => (j === i ? { ...x, ate: ate || undefined } : x)))} />
          </div>
          <div className={styles.row}>
            <Field label="Nome">
              <TextIn value={b.nome} max={60} onChange={(nome) => set(bands.map((x, j) => (j === i ? { ...x, nome } : x)))} />
            </Field>
            <IconButton icon="close" variant="ghost" label="Tirar a faixa" onClick={() => set(bands.filter((_, j) => j !== i))} />
          </div>
        </div>
      ))}
      <button type="button" className={styles.addSmall} onClick={() => set([...bands, { nome: bands.length ? "Sucesso" : "Falha", ...(bands.length ? {} : { ate: "6" }) }])}>
        + faixa
      </button>
    </div>
  );
}

function ListEditor({ items, onChange, placeholder }: { items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState(items.join("\n"));
  return (
    <textarea
      className={cx(styles.input, styles.textarea)}
      value={text}
      rows={Math.min(10, Math.max(3, items.length + 1))}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        );
      }}
    />
  );
}

// ─────────────────────────────── Inspetor ───────────────────────────────

/**
 * Propriedades do nó escolhido: nome e variável, onde aparece (condição, só o mestre, largura) e o que é próprio do
 * tipo (fórmulas com as variáveis que existem ali, aparência, regras, faixas).
 */
export function Inspector({ t, node, patch, meId }: { t: SheetTemplate; node: AnyNode; patch: Patch; meId: string }) {
  const visit = findNode(t, node.id);
  const parentId = visit?.parent?.id ?? null;
  const parent = visit?.parent;
  const { vars, lists } = variablesAt(t, parentId);
  const p = patch as (x: Record<string, unknown>) => void;

  if (node.tipo === "aba")
    return (
      <div className={styles.inspector}>
        <Field label="Nome da aba">
          <TextIn value={node.label} max={40} onChange={(label) => p({ label })} />
        </Field>
        <FormulaInput label="Mostrar só quando" condition value={node.visivelSe ?? ""} vars={vars} placeholder={'{classe} = "Mago"'} onChange={(v) => p({ visivelSe: v || undefined })} />
      </div>
    );

  const n = node as SheetNode;
  const taken = keysInScope(t, parentId);
  const keyClash = hasKey(n) && [...scopeNodes(parent && parent.tipo === "repetidor" ? parent.filhos : t.raiz)].filter((x) => hasKey(x) && normKey(x.key) === normKey(n.key)).length > 1;
  const setLabel = (label: string) => {
    // A variável acompanha o nome enquanto ninguém a escreveu à mão.
    if (hasKey(n) && normKey(n.key) === normKey(n.label)) {
      let k = normKey(label) || "campo";
      const base = k;
      taken.delete(normKey(n.key));
      for (let i = 2; taken.has(k); i++) k = `${base}${i}`;
      p({ label, key: k });
    } else p({ label });
  };
  const parentCols = parent && parent.tipo === "grupo" ? parent.colunas : 1;

  return (
    <div className={styles.inspector}>
      <div className={styles.row}>
        <Field label="Nome">
          <TextIn value={n.label} onChange={setLabel} />
        </Field>
        {hasKey(n) && (
          <Field label="Variável" help={keyClash ? "Já existe outra com este nome aqui: ao salvar ganha um número." : undefined}>
            <span className={styles.keyInput}>
              <span aria-hidden="true">{"{"}</span>
              <input className={cx(styles.input, styles.mono)} value={n.key} maxLength={40} aria-label="Variável" onChange={(e) => p({ key: e.target.value.replace(/[{}\s]/g, "") })} />
              <span aria-hidden="true">{"}"}</span>
            </span>
          </Field>
        )}
      </div>

      <TypeFields n={n} p={p} t={t} parentId={parentId} vars={vars} lists={lists} meId={meId} />

      <details className={styles.more}>
        <summary>Onde e para quem aparece</summary>
        <div className={styles.stack}>
          {parentCols > 1 && (
            <Field label="Largura no grupo">
              <Segmented label="Largura" value={Math.min(n.largura ?? 1, parentCols)} options={Array.from({ length: parentCols }, (_, i) => [i + 1, i + 1 === parentCols ? "Linha toda" : `${i + 1} col.`] as [number, string])} onChange={(v) => p({ largura: v > 1 ? v : undefined })} />
            </Field>
          )}
          <FormulaInput label="Mostrar só quando" condition value={n.visivelSe ?? ""} vars={vars} placeholder={'{nivel} >= 5 e {classe} = "Mago"'} onChange={(v) => p({ visivelSe: v || undefined })} />
          <Check checked={!!n.soMestre} onChange={(v) => p({ soMestre: v || undefined })}>
            Só o mestre muda (o jogador vê)
          </Check>
          <Field label="Dica para quem preenche">
            <TextIn value={n.dica ?? ""} max={200} placeholder="Opcional" onChange={(dica) => p({ dica: dica || undefined })} />
          </Field>
        </div>
      </details>
    </div>
  );
}

function TypeFields({
  n,
  p,
  t,
  parentId,
  vars,
  lists,
  meId,
}: {
  n: SheetNode;
  p: (x: Record<string, unknown>) => void;
  t: SheetTemplate;
  parentId: string | null;
  vars: ReturnType<typeof variablesAt>["vars"];
  lists: ReturnType<typeof variablesAt>["lists"];
  meId: string;
}) {
  const appearance = (kinds: Array<Appearance["tipo"]>) =>
    "aparencia" in n && "cor" in n ? (
      <>
        <Field label="Cor">
          <ColorIn value={n.cor} onChange={(cor) => p({ cor })} />
        </Field>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>Como aparece</span>
          <AppearanceEditor value={n.aparencia} color={n.cor} kinds={kinds} meId={meId} onChange={(aparencia) => p({ aparencia })} />
        </div>
      </>
    ) : null;
  const withLocals = (locals: Array<{ key: string; de: string }>) => variablesAt(t, parentId, locals).vars;

  switch (n.tipo) {
    case "grupo":
      return (
        <>
          <Field label="Colunas">
            <Segmented label="Colunas" value={n.colunas} options={[[1, "1"], [2, "2"], [3, "3"], [4, "4"]]} onChange={(colunas) => p({ colunas })} />
          </Field>
          <span className={styles.fieldHelp}>No celular, 3 e 4 colunas viram 2 (e 1 em telas bem estreitas).</span>
          <Check checked={!!n.recolhivel} onChange={(v) => p({ recolhivel: v || undefined })}>
            Dá para recolher
          </Check>
          <Check checked={!!n.semMoldura} onChange={(v) => p({ semMoldura: v || undefined })}>
            Sem título nem moldura (só arruma o que está dentro)
          </Check>
        </>
      );
    case "repetidor":
      return (
        <>
          <Field label="Nome de uma entrada" help='Para o botão de acrescentar: "Habilidade", "Magia".'>
            <TextIn value={n.item} max={40} onChange={(item) => p({ item })} />
          </Field>
          <Field label="Mostrar como">
            <Segmented label="Mostrar como" value={n.exibir} options={[["cartoes", "Cartões"], ["linhas", "Linhas"]]} onChange={(exibir) => p({ exibir })} />
          </Field>
          <span className={styles.fieldHelp}>
            Dentro da lista, as variáveis valem só na entrada. Fora, use <code>{`soma(${n.key}.campo)`}</code> ou <code>{`contar(${n.key})`}</code>.
          </span>
          <Field label="Puxa do compêndio" help="Quem joga acrescenta uma entrada a partir do compêndio do Cenário. Cada campo pega o dado de mesmo nome (nome, custo, nível, rolagem, descrição…).">
            <div className={styles.checkGrid}>
              {COMPENDIUM_SOURCES.map((k) => (
                <Check
                  key={k}
                  checked={!!n.fonte?.includes(k)}
                  onChange={(on) => {
                    const next = on ? [...(n.fonte ?? []), k] : (n.fonte ?? []).filter((x) => x !== k);
                    p({ fonte: next.length ? next : undefined });
                  }}
                >
                  {kindInfo(k).plural}
                </Check>
              ))}
            </div>
          </Field>
        </>
      );
    case "texto":
      return (
        <>
          <Check checked={!!n.varias} onChange={(v) => p({ varias: v || undefined })}>
            Várias linhas
          </Check>
          <Field label="Exemplo dentro do campo">
            <TextIn value={n.placeholder ?? ""} max={120} placeholder="Opcional" onChange={(v) => p({ placeholder: v || undefined })} />
          </Field>
        </>
      );
    case "numero":
      return (
        <>
          <div className={styles.row}>
            <Field label="Começa em">
              <NumIn value={n.padrao} label="Começa em" onChange={(padrao) => p({ padrao })} />
            </Field>
          </div>
          <div className={styles.row}>
            <FormulaInput label="Mínimo" value={n.min ?? ""} vars={vars} placeholder="sem" onChange={(v) => p({ min: v || undefined })} />
            <FormulaInput label="Máximo" value={n.max ?? ""} vars={vars} placeholder="sem" onChange={(v) => p({ max: v || undefined })} />
          </div>
          {n.max?.trim() && <OverflowEditor value={n.regra} t={t} selfKey={n.key} onChange={(regra) => p({ regra })} />}
        </>
      );
    case "formula":
      return <FormulaInput label="Fórmula" value={n.formula} vars={vars} lists={lists} placeholder="{nivel} * 100" help="Calcula sozinha (com a ficha automática). Tem floor, ceil, round, min, max, se(cond; a; b), soma(lista.campo)." onChange={(formula) => p({ formula })} />;
    case "opcoes":
      return (
        <Field label="Opções (uma por linha)">
          <ListEditor items={n.opcoes} placeholder={"Guerreiro\nMago\nLadino"} onChange={(opcoes) => p({ opcoes })} />
        </Field>
      );
    case "rolagem":
      return (
        <>
          <FormulaInput label="Fórmula" dice value={n.formula} vars={vars} placeholder="1d20 + {forca_mod}" help="Vazia: cada ficha escreve a sua. Dados: 1d20, 4d6kh3 (fica com os 3 maiores), 2d20kl1 (desvantagem), 1d6! (explode no máximo), {dados}d10>=8 (conta quantos passaram)." onChange={(formula) => p({ formula })} />
          <details className={styles.more}>
            <summary>Faixas de resultado</summary>
            <BandsEditor value={n.faixas} t={t} parentId={parentId} onChange={(faixas) => p({ faixas })} />
          </details>
        </>
      );
    case "recurso":
      return (
        <>
          <FormulaInput label="Máximo" value={n.max ?? ""} vars={vars} lists={lists} placeholder="vazio: cada ficha escreve o seu" help={n.max?.trim() ? "Vale para todas as fichas (o jogador não muda)." : "Vazio: cada ficha escreve o seu (número ou fórmula)."} onChange={(max) => p({ max: max || undefined })} />
          {appearance(["barra", "icones", "enche", "numero"])}
          <OverflowEditor value={n.regra} t={t} selfKey={n.key} onChange={(regra) => p({ regra })} />
        </>
      );
    case "trilha":
      return (
        <>
          <FormulaInput label="Quantas marcas" value={n.max} vars={vars} placeholder="3" onChange={(max) => p({ max })} />
          {appearance(["icones", "barra", "numero"])}
        </>
      );
    case "contador":
      return (
        <>
          <div className={styles.row}>
            <FormulaInput label="Mínimo" value={n.min ?? ""} vars={vars} placeholder="sem" onChange={(v) => p({ min: v || undefined })} />
            <FormulaInput label="Máximo" value={n.max ?? ""} vars={vars} placeholder="sem" onChange={(v) => p({ max: v || undefined })} />
          </div>
          {appearance(["numero", "icones", "barra"])}
          {n.max?.trim() && <OverflowEditor value={n.regra} t={t} selfKey={n.key} onChange={(regra) => p({ regra })} />}
        </>
      );
    case "relogio":
      return (
        <>
          <Field label="Segmentos">
            <NumIn value={n.segmentos} min={2} max={24} label="Segmentos" onChange={(v) => p({ segmentos: v ?? 4 })} />
          </Field>
          <Field label="Cor">
            <ColorIn value={n.cor} onChange={(cor) => p({ cor })} />
          </Field>
        </>
      );
    case "dadoUso":
      return (
        <>
          <Field label="Dados, do primeiro ao último" help="Ao rolar 1 ou 2, desce para o próximo. Depois do último, acabou.">
            <TextIn
              value={n.faces.map((f) => `d${f}`).join(", ")}
              max={80}
              onChange={(v) => {
                const faces = (v.match(/\d+/g) ?? []).map(Number).filter((f) => f >= 2 && f <= 100);
                if (faces.length) p({ faces: faces.slice(0, 10) });
              }}
            />
          </Field>
          <Field label="Cor">
            <ColorIn value={n.cor} onChange={(cor) => p({ cor })} />
          </Field>
        </>
      );
    case "atributo":
      return (
        <>
          <div className={styles.row}>
            <Field label="Começa em">
              <NumIn value={n.padrao} label="Começa em" onChange={(padrao) => p({ padrao })} />
            </Field>
          </div>
          <Check checked={!!n.bonus} onChange={(v) => p({ bonus: v || undefined })}>
            Campo de bônus à mão
          </Check>
          <FormulaInput label="Modificador" value={n.mod ?? ""} vars={withLocals(LOCALS.atributoMod)} placeholder="floor(({valor} - 10) / 2)" help="Opcional. Com ele, a ficha mostra o modificador em destaque." onChange={(mod) => p({ mod: mod || undefined })} />
          <FormulaInput label="Teste" dice value={n.teste ?? ""} vars={withLocals(LOCALS.atributoTeste)} placeholder="1d20 + {total}" onChange={(teste) => p({ teste: teste || undefined })} />
          <details className={styles.more}>
            <summary>Faixas de resultado</summary>
            <BandsEditor value={n.faixas} t={t} parentId={parentId} onChange={(faixas) => p({ faixas })} />
          </details>
        </>
      );
    case "pericia": {
      const attrs = scopeNodes(t.raiz as SheetNode[]).filter((x): x is Extract<ElementNode, { tipo: "atributo" }> => x.tipo === "atributo");
      return (
        <>
          <div className={styles.row}>
            <Field label="Atributo">
              <select className={styles.input} value={n.atributo ? normKey(n.atributo) : ""} onChange={(e) => p({ atributo: e.target.value || undefined })}>
                <option value="">Nenhum</option>
                {attrs.map((a) => (
                  <option key={a.id} value={normKey(a.key)}>
                    {a.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Níveis de marca">
              <NumIn value={n.niveis} min={0} max={5} label="Níveis de marca" onChange={(v) => p({ niveis: v ?? 0 })} />
            </Field>
          </div>
          {n.niveis > 0 && (
            <Field label="O que a marca significa">
              <TextIn value={n.rotuloMarca ?? ""} max={60} placeholder="Proficiente (2: especialista)" onChange={(v) => p({ rotuloMarca: v || undefined })} />
            </Field>
          )}
          <FormulaInput label="Rolagem" dice value={n.formula} vars={withLocals(LOCALS.pericia)} placeholder="1d20 + {mod} + {marca} * {proficiencia}" onChange={(formula) => p({ formula })} />
          <details className={styles.more}>
            <summary>Faixas de resultado</summary>
            <BandsEditor value={n.faixas} t={t} parentId={parentId} onChange={(faixas) => p({ faixas })} />
          </details>
        </>
      );
    }
    case "imagem":
      return <span className={styles.fieldHelp}>Cada ficha põe a sua imagem (retrato extra, brasão, mapa).</span>;
    case "aviso":
      return (
        <Field label="Texto">
          <textarea className={cx(styles.input, styles.textarea)} value={n.texto} rows={4} maxLength={2000} onChange={(e) => p({ texto: e.target.value })} />
        </Field>
      );
    default:
      return <span className={styles.fieldHelp}>{NODE_TYPES[n.tipo].descricao}</span>;
  }
}
