"use client";

import { cx } from "@fellowship/ui";
import Link from "next/link";
import { DICE_STYLES, diceStyle } from "@/lib/dice3d";
import { usePref } from "@/lib/prefs";
import { DicePreview } from "./DicePreview";
import styles from "./Dice.module.sass";

// Ideias que ainda não dá para testar ao vivo (precisam de textura, som ou mudanças na biblioteca).
const PAPER: Array<{ nome: string; texto: string }> = [
  {
    nome: "ASCII nas faces",
    texto: "Números desenhados com vários caracteres (como as artes). Bonito de perto, ilegível numa face de d20 rolando: só vale para um d6 grande ou para o resultado final na tela.",
  },
  { nome: "Dado do personagem", texto: "Cada ficha escolhe cor, material e um símbolo no lugar do maior número (o 20 vira a âncora da Joana, o 6 vira o badalo)." },
  { nome: "Crítico e falha", texto: "No 20 natural o dado acende por um instante; no 1 natural ele racha. Só no resultado, sem animação de pular." },
  { nome: "Dados de saga", texto: "Cada aventura traz o seu estilo: o Sino de Vel com bronze e o badalo no 20; uma história futurista com néon." },
  { nome: "Dado do mestre", texto: "Rolagem escondida: o dado cai em fumaça cinza para todos e só o mestre vê o número." },
  { nome: "Texturas", texto: "Mármore, madeira, pedra e papel (a biblioteca aceita imagens de textura; falta hospedar os arquivos)." },
  { nome: "Som", texto: "Barulho de dado na mesa, desligado por padrão, com volume nas configurações." },
];

/** Todos os estilos de dados: os que já dá para escolher, os protótipos e as ideias. */
export function DiceGallery() {
  const [mine, setMine] = usePref<string>("dados", "classico");
  const current = diceStyle(mine);
  const ready = DICE_STYLES.filter((s) => s.status === "pronto");
  const ideas = DICE_STYLES.filter((s) => s.status === "ideia");

  return (
    <div className={styles.gallery}>
      <section className={styles.section}>
        <h2 className={styles.h2}>Antes e depois</h2>
        <p className={styles.help}>A mesma rolagem (17, 12, 7, 8, 5 e 3) nos dois estilos.</p>
        <div className={styles.compare}>
          {(["classico", "terminal"] as const).map((id, i) => (
            <figure key={id} className={styles.card}>
              <figcaption className={styles.cardHead}>
                <strong>{i === 0 ? "Antes" : "Depois"}</strong> · {diceStyle(id).nome}
              </figcaption>
              <DicePreview style={diceStyle(id)} color="#7a1e2b" />
            </figure>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>Para escolher</h2>
        <p className={styles.help}>
          Na Mesa, seus dados usam o estilo escolhido aqui (ou em Configurações → Aparência), sempre na cor de quem rolou. Agora: <strong>{current.nome}</strong>.
        </p>
        <div className={styles.grid}>
          {ready.map((s) => (
            <article key={s.id} className={cx(styles.card, mine === s.id && styles.cardOn)}>
              <header className={styles.cardHead}>
                <strong>{s.nome}</strong>
                <button type="button" className={styles.pick} aria-pressed={current.id === s.id} onClick={() => setMine(s.id)}>
                  {current.id === s.id ? "Em uso" : "Usar"}
                </button>
              </header>
              <p className={styles.help}>{s.descricao}</p>
              <DicePreview style={s} color="#3d6e8f" />
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>Protótipos</h2>
        <p className={styles.help}>Ideias que já rolam aqui. Se gostar de alguma, ela vira opção.</p>
        <div className={styles.grid}>
          {ideas.map((s) => (
            <article key={s.id} className={styles.card}>
              <header className={styles.cardHead}>
                <strong>{s.nome}</strong>
                <span className={styles.badge}>Ideia</span>
              </header>
              <p className={styles.help}>{s.descricao}</p>
              <DicePreview style={s} />
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.h2}>Ideias no papel</h2>
        <ul className={styles.paper}>
          {PAPER.map((p) => (
            <li key={p.nome} className={styles.card}>
              <strong>{p.nome}</strong>
              <p className={styles.help}>{p.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <p className={styles.help}>
        <Link href="/conta">Voltar às configurações</Link>
      </p>
    </div>
  );
}
