"use client";

import { choose, itemInfo, knownNpcs, startAdventure, visibleChoices, type Adventure, type AdventureChoice } from "@fellowship/core";
import { Button, Icon, Popover } from "@fellowship/ui";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { DiceStage, type DiceStageHandle } from "@/components/campaign/mesa/DiceStage";
import { adventuresVersion, loadSave, storeSave, subscribeAdventures, type AdventureSave, markPlayed } from "@/lib/adventures/progress";
import { asset } from "@/lib/adventures/asset";
import { carriedItemNames, carryFor } from "@/lib/adventures/chapters";
import styles from "./Adventure.module.sass";
import { AsciiArt } from "./AsciiArt";
import { useHotkey } from "@/lib/hotkeys";

/** d20 do navegador (aventura solo: não há com quem trapacear, então não precisa do servidor). */
function rollD20() {
  return 1 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 20);
}

/** Endereço de imagem da aventura: arquivos de public/ ganham o prefixo do site estático. */

const ENDING = {
  vitoria: { title: "Vitória", text: "Você chegou ao melhor final." },
  parcial: { title: "Fim, por enquanto", text: "Há um final melhor. Que tal tentar outro caminho?" },
  derrota: { title: "Derrota", text: "A história acabou mal desta vez." },
} as const;

/**
 * Jogar uma aventura solo: lê a cena, escolhe; nos testes, o d20 cai na tela. O progresso fica salvo neste
 * aparelho e alimenta a árvore de escolhas. `embedded`: dentro da casca do app (sem o cabeçalho próprio).
 */
export function AdventurePlayer({ adventure: a, embedded, treeHref }: { adventure: Adventure; embedded?: boolean; treeHref?: string }) {
  // Lê o progresso salvo (relê quando ele muda, inclusive em outra aba).
  const saved = useSyncExternalStore(
    subscribeAdventures,
    () => `${adventuresVersion()}:${typeof localStorage === "undefined" ? "" : (localStorage.getItem(`fellowship:aventura:${a.id}`) ?? "")}`,
    () => "",
  );
  // Rolando: o dado do teste ou o de dano (o resultado aparece quando ele para).
  const [rolling, setRolling] = useState<false | true | "teste" | "dano">(false);
  // Resultado em destaque sobre os dados, depois que eles param (dá tempo de ver o que aconteceu).
  const [reveal, setReveal] = useState<{ text: string; tone: "ok" | "fail" } | null>(null);
  const [introDone, setIntroDone] = useState(false);
  const dice = useRef<DiceStageHandle>(null);
  const top = useRef<HTMLDivElement>(null);

  const stored = saved ? loadSave(a.id) : null;
  // Capítulo de uma história: começa com o que você trouxe do capítulo anterior.
  const client = useSyncExternalStore(
    subscribeAdventures,
    () => true,
    () => false,
  );
  const chapter: ReturnType<typeof carryFor> = client ? carryFor(a) : { carry: {}, finished: false };
  const fresh = () => startAdventure(a, chapter.carry);
  const current: AdventureSave = stored && a.cenas[stored.state.cena] ? stored : { state: fresh(), check: null };
  const { state, check, danos = [] } = current;
  const lost = danos.reduce((t, d) => t + d.total, 0);
  const scene = a.cenas[state.cena]!;
  const choices = visibleChoices(a, state);
  const statName = (key: string) => a.stats.find((s) => s.key === key)?.nome ?? key;

  function go(next: AdventureSave) {
    storeSave(a.id, next);
    const end = a.cenas[next.state.cena]?.fim;
    if (end) markPlayed(a.id, end);
    if (embedded) top.current?.scrollTo({ top: 0 });
    else top.current?.scrollIntoView({ block: "start" });
  }

  function pick(c: AdventureChoice) {
    if (rolling) return;
    // O resultado já sai calculado (d20 e danos); a tela mostra os dados caindo e o resultado antes de seguir.
    const d20 = c.teste ? rollD20() : undefined;
    const r = choose(a, state, c, d20);
    const next: AdventureSave = { state: r.state, check: r.check, danos: r.danos };
    const damageDice = r.danos.flatMap((d) => d.dice);
    if (d20 === undefined && !damageDice.length) return go(next);
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    void (async () => {
      setRolling(true);
      if (d20 !== undefined && r.check) {
        setRolling("teste");
        // Espera o dado parar de verdade (com o tamanho e a física de cada tela, o tempo muda).
        await (dice.current?.show({ formula: "1d20", total: d20, modifier: 0, dice: [{ value: d20, sides: 20 }] }, a.cor) ?? wait(2700));
        await wait(300);
        setReveal({ text: `${statName(r.check.stat)}: ${r.check.total} · ${r.check.ok ? "passou" : "não passou"}`, tone: r.check.ok ? "ok" : "fail" });
        await wait(1700);
        setReveal(null);
      }
      if (damageDice.length) {
        setRolling("dano");
        await (dice.current?.show({ formula: "", total: 0, modifier: 0, dice: damageDice }, "#a8322c") ?? wait(2700));
        await wait(300);
        setReveal({ text: `−${r.danos.reduce((t, d) => t + d.total, 0)} de vida`, tone: "fail" });
        await wait(1600);
        setReveal(null);
      }
      go(next);
      setRolling(false);
    })();
  }

  // 1–9 escolhem a opção da cena; Enter começa na abertura.
  useHotkey(["1", "2", "3", "4", "5", "6", "7", "8", "9"], (e) => {
    const c = choices[Number(e.key) - 1];
    if (c && !scene.fim && !rolling) pick(c);
  });

  // Abertura: aparece antes da primeira cena de quem ainda não começou esta aventura.
  const showIntro = !stored && !introDone;
  // Capítulos em ordem: o seguinte só abre depois de terminar o anterior (com qualquer final, menos a derrota).
  const locked = !!chapter.from && !chapter.finished && !stored;
  const intro = (
    <main className={styles.wrap}>
      <section className={styles.intro}>
        {a.capaImagem ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.coverImage} src={asset(a.capaImagem)} alt="" />
        ) : (
          a.capa && <AsciiArt art={a.capa} layers={a.capaCamadas} size="cover" />
        )}
        <h1 className={styles.introTitle}>{a.titulo}</h1>
        <p className={styles.introMeta}>
          {a.genero} · solo · ~{a.duracao} min · {a.autor}
        </p>
        <p className={styles.paragraph}>{a.resumo}</p>
        {chapter.from && (
          <div className={styles.introBlock}>
            <span className={styles.statusLabel}>{chapter.finished ? `Do capítulo anterior (${chapter.from.titulo})` : "Capítulo anterior"}</span>
            {chapter.finished ? (
              <p>
                Suas escolhas seguem com você
                {carriedItemNames(chapter.from, chapter.carry).length ? `, e você traz: ${carriedItemNames(chapter.from, chapter.carry).join(", ")}` : ""}. Elas podem abrir (ou fechar) caminhos aqui.
              </p>
            ) : (
              <p>
                <Icon name="lock" size={14} /> Este capítulo abre depois de <Link href={`/a/${chapter.from.id}`}>{chapter.from.titulo}</Link>. Termine o anterior: o que você fizer lá segue para cá.
              </p>
            )}
          </div>
        )}
        {a.personagem && (
          <div className={styles.introBlock}>
            <span className={styles.statusLabel}>{a.personagem.nome ?? "Quem é você"}</span>
            <p>{a.personagem.descricao}</p>
          </div>
        )}
        <div className={styles.introBlock}>
          <span className={styles.statusLabel}>Como jogar</span>
          <p>
            {a.prologo ?? "Leia a cena e escolha o que fazer."} Algumas escolhas pedem um teste: rola-se 1d20, soma-se o atributo e é preciso alcançar a dificuldade (CD). Começa com {a.vida} de vida.
          </p>
        </div>
        <div>
          <Button
            variant="primary"
            icon={locked ? "lock" : "book"}
            disabled={locked}
            onClick={() => {
              setIntroDone(true);
              go({ state: fresh(), check: null });
            }}
          >
            Começar
          </Button>
        </div>
      </section>
    </main>
  );

  const body = showIntro ? (
    intro
  ) : (
    <main className={`${styles.wrap} ${styles.play}`}>
      {!embedded && <h1 className={styles.heading}>{a.titulo}</h1>}

      <div className={styles.status} aria-label="Seu personagem">
        <div className={styles.lifeBlock} aria-label={`Vida ${Math.max(0, state.vida)} de ${a.vida}`}>
          <span className={styles.statusLabel}>Vida</span>
          <span className={styles.hearts} aria-hidden="true">
            {Array.from({ length: a.vida }, (_, i) => (
              <span key={i} className={i < Math.max(0, state.vida) ? styles.heartOn : styles.heartOff} />
            ))}
          </span>
          <strong className={styles.lifeValue}>
            {Math.max(0, state.vida)}
            <small>/{a.vida}</small>
          </strong>
        </div>
        <div className={styles.attrs}>
          {a.stats.map((s) => (
            <span key={s.key} className={styles.attr}>
              <span className={styles.attrName}>{s.nome}</span>
              <strong className={styles.attrValue}>{s.valor >= 0 ? `+${s.valor}` : s.valor}</strong>
            </span>
          ))}
        </div>
        <div className={styles.inventory}>
          <span className={styles.statusLabel}>Itens</span>
          {state.itens.length === 0 ? (
            <span className={styles.emptyItems}>Nada nas mãos</span>
          ) : (
            <span className={styles.items}>
              {state.itens.map((i) => {
                const info = itemInfo(a, i);
                return (
                  <Popover.Root key={i}>
                    <Popover.Trigger className={styles.itemCard} aria-label={`${info.nome}: ver descrição`}>
                      <Icon name="sparkle" size={14} />
                      {info.nome}
                    </Popover.Trigger>
                    <Popover.Popup side="bottom" title={info.nome}>
                      {info.imagem ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className={styles.popImage} src={asset(info.imagem)} alt="" />
                      ) : (
                        info.arte && <AsciiArt art={info.arte} layers={info.arteCamadas} size="mini" />
                      )}
                      <p className={styles.itemText}>{info.descricao ?? "Sem descrição."}</p>
                    </Popover.Popup>
                  </Popover.Root>
                );
              })}
            </span>
          )}
        </div>
        {knownNpcs(a, state).length > 0 && (
          <div className={`${styles.inventory} ${styles.npcs}`}>
            <span className={styles.statusLabel}>Quem você conheceu</span>
            <span className={styles.items}>
              {knownNpcs(a, state).map((n) => (
                <Popover.Root key={n.id}>
                  <Popover.Trigger className={`${styles.itemCard} ${styles.npcCard}`} aria-label={`${n.nome}: ver ficha`}>
                    <Icon name="users" size={14} />
                    {n.nome}
                  </Popover.Trigger>
                  <Popover.Popup side="bottom" title={n.nome}>
                    {n.imagem ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className={styles.popImage} src={asset(n.imagem)} alt="" />
                    ) : (
                      n.arte && <AsciiArt art={n.arte} layers={n.arteCamadas} size="mini" />
                    )}
                    <p className={styles.itemText}>{n.descricao}</p>
                  </Popover.Popup>
                </Popover.Root>
              ))}
            </span>
          </div>
        )}
      </div>

      <section className={styles.scene} key={`${state.cena}-${state.caminho.length}`} aria-live="polite">
        {(scene.imagem || scene.arte) && (
          <div className={styles.sceneArt}>
            {scene.imagem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.sceneImage} src={asset(scene.imagem)} alt="" />
            ) : (
              scene.arte && <AsciiArt art={scene.arte} layers={scene.arteCamadas} />
            )}
          </div>
        )}
        <div className={styles.sceneText}>
          <h2 className={styles.sceneTitle}>{scene.titulo}</h2>
          {check && (
            <p className={styles.check}>
              Teste de {statName(check.stat)}: <strong className={check.ok ? styles.ok : styles.fail}>{check.total}</strong>
              <span>
                (d20 {check.roll} {check.bonus >= 0 ? "+" : "−"} {Math.abs(check.bonus)}, precisava de {check.cd}) · {check.ok ? "passou" : "não passou"}
              </span>
            </p>
          )}
          {lost > 0 && (
            <p className={`${styles.check} ${styles.damage}`}>
              Você perdeu <strong className={styles.fail}>{lost}</strong> de vida
              <span>({danos.map((d) => `${d.formula}: ${d.dice.map((x) => x.value).join(" + ")}${d.total !== d.dice.reduce((t, x) => t + x.value, 0) ? ` → ${d.total}` : ""}`).join(", ")})</span>
            </p>
          )}
          {scene.texto.split(/\n\n+/).map((p, i) => (
            <p key={i} className={styles.paragraph}>
              {p}
            </p>
          ))}
        </div>
      </section>

      {scene.fim ? (
        <div className={styles.ending}>
          <span className={styles.endingTitle}>{ENDING[scene.fim].title}</span>
          <span className={styles.lead}>
            {ENDING[scene.fim].text} Você passou por {new Set(state.caminho).size} de {Object.keys(a.cenas).length} cenas.
          </span>
          <div className={styles.endingActions}>
            <Button variant="primary" icon="dice" onClick={() => go({ state: fresh(), check: null })}>
              Jogar de novo
            </Button>
            {treeHref && (
              <Link href={treeHref} className={styles.textLink}>
                Ver a árvore de escolhas
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.choices} role="group" aria-label="O que você faz?">
          {rolling && (
            <p className={styles.rolling} role="status">
              {rolling === "dano" ? "Rolando o dano…" : "Rolando o teste…"}
            </p>
          )}
          {choices.map((c, i) => (
            <button key={i} type="button" className={styles.choice} disabled={!!rolling} onClick={() => pick(c)}>
              <span>
                <kbd className={styles.choiceKey} aria-hidden="true">
                  {i + 1}
                </kbd>
                {c.texto}
              </span>
              {c.teste && (
                <span className={styles.choiceHint}>
                  <Icon name="dice" size={14} /> {statName(c.teste.stat)} · CD {c.teste.cd}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className={styles.diceLayer}>
        <DiceStage ref={dice} />
        {reveal && (
          <p className={`${styles.reveal} ${reveal.tone === "ok" ? styles.revealOk : styles.revealFail}`} role="status">
            {reveal.text}
          </p>
        )}
      </div>
    </main>
  );

  if (embedded) {
    return (
      <div className={styles.embedded} ref={top}>
        {body}
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <div className={styles.top} ref={top}>
        <Link href="/aventuras" className={styles.back}>
          <Icon name="back" size={16} /> Aventuras
        </Link>
      </div>
      {body}
    </div>
  );
}
