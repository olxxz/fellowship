import type { Metadata } from "next";
import Link from "next/link";
import { FormulaTester, Try } from "@/components/help/FormulaTester";
import styles from "@/components/help/Help.module.sass";

export const metadata: Metadata = { title: "Fórmulas de dados" };

const Row = ({ f, children }: { f: string; children: React.ReactNode }) => (
  <tr>
    <td>
      <Try f={f} />
    </td>
    <td>{children}</td>
  </tr>
);

/** Ajuda: como escrever fórmulas de dados e onde usar (chat, Mesa, fichas, compêndio e itens). */
export default function AjudaDadosPage() {
  return (
    <main className={styles.page}>
      <article className={styles.article}>
        <header className={styles.header}>
          <p className={styles.kicker}>Ajuda</p>
          <h1 className={styles.title}>Fórmulas de dados</h1>
          <p className={styles.lead}>Tudo o que dá para escrever numa rolagem, com exemplos. Clique em qualquer fórmula para testar aqui embaixo (é só um teste: não vai para o chat).</p>
        </header>

        <FormulaTester />

        <section className={styles.section}>
          <h2>O básico</h2>
          <p>
            Um dado se escreve <code>XdY</code>: <strong>X</strong> é quantos dados, <strong>Y</strong> quantos lados. Sem o X, é um dado só.
          </p>
          <table className={styles.table}>
            <tbody>
              <Row f="1d20">um dado de 20 lados</Row>
              <Row f="d20">o mesmo (sem número na frente, é 1)</Row>
              <Row f="3d6">três dados de 6 lados, somados</Row>
              <Row f="d%">um dado de 100 lados (porcentagem)</Row>
              <Row f="2d10 + 1d4">dados diferentes na mesma rolagem</Row>
            </tbody>
          </table>
        </section>

        <section className={styles.section}>
          <h2>Contas</h2>
          <table className={styles.table}>
            <tbody>
              <Row f="1d20 + 5">soma</Row>
              <Row f="1d20 - 2">subtrai</Row>
              <Row f="1d6 * 3">multiplica (também vale x ou ×: 1d6 x 3)</Row>
              <Row f="1d20 / 2">divide e arredonda para baixo</Row>
              <Row f="(1d8 + 2) * 2">parênteses: faz a conta de dentro primeiro</Row>
              <Row f="-1d4 + 10">sinal de menos na frente</Row>
            </tbody>
          </table>
          <p className={styles.note}>
            Multiplicação e divisão vêm antes de soma e subtração, como na escola. Espaços não importam, mas dois números sem sinal entre eles (1d20 5) dão erro, para não virar 1d205 sem querer.
          </p>
        </section>

        <section className={styles.section}>
          <h2>Manter e descartar dados</h2>
          <p>Logo depois do dado, uma destas letras e quantos dados:</p>
          <table className={styles.table}>
            <tbody>
              <Row f="2d20kh1">
                <strong>kh</strong> (keep highest): mantém os maiores. Aqui, o maior de dois d20 (vantagem)
              </Row>
              <Row f="2d20kl1">
                <strong>kl</strong> (keep lowest): mantém os menores. Aqui, o menor de dois d20 (desvantagem)
              </Row>
              <Row f="4d6dl1">
                <strong>dl</strong> (drop lowest): descarta os menores. Aqui, 4d6 sem o menor (criar atributos)
              </Row>
              <Row f="4d6dh1">
                <strong>dh</strong> (drop highest): descarta os maiores
              </Row>
              <Row f="3d20k2">
                <strong>k</strong> sozinho é o mesmo que kh
              </Row>
              <Row f="5d10d2">
                <strong>d</strong> sozinho, depois dos lados, é o mesmo que dl
              </Row>
            </tbody>
          </table>
          <p className={styles.note}>Os dados descartados aparecem apagados no resultado e não entram na soma.</p>
        </section>

        <section className={styles.section}>
          <h2>Receitas comuns</h2>
          <table className={styles.table}>
            <tbody>
              <Row f="2d20kh1 + 4">teste com vantagem e bônus +4</Row>
              <Row f="2d20kl1 + 4">teste com desvantagem</Row>
              <Row f="1d8 + 3">dano de espada longa com Força +3</Row>
              <Row f="2d8 + 3">acerto crítico: dobra os dados, não o bônus</Row>
              <Row f="(1d6 + 2) * 2">dano dobrado inteiro</Row>
              <Row f="4d6dl1">um atributo (role seis vezes)</Row>
              <Row f="1d100">tabela de porcentagem</Row>
              <Row f="1d20 / 2 + 1">metade do d20, mais 1</Row>
            </tbody>
          </table>
        </section>

        <section className={styles.section}>
          <h2>Crítico e limites</h2>
          <ul>
            <li>
              Quando a rolagem tem um dado principal só (ou um que sobrou depois de kh/kl), o app avisa o crítico (o maior número dele, como o <strong>20 natural</strong>) e a falha (
              <strong>1 natural</strong>), e os dados 3D acendem ou racham. O dado principal é d20 por padrão; cada campanha escolhe o seu nos Ajustes (d6, d12…).
            </li>
            <li>Até 100 dados por rolagem, de 2 a 1000 lados, e fórmulas de até 120 caracteres.</li>
            <li>As rolagens de verdade (chat, Mesa e fichas) são sorteadas no servidor: ninguém consegue trapacear mudando a página.</li>
          </ul>
        </section>

        <section className={styles.section}>
          <h2>Onde escrever</h2>
          <dl className={styles.where}>
            <dt>No chat</dt>
            <dd>
              <code>/r 1d20+5 Percepção</code> rola e mostra o nome depois da fórmula (também vale <code>/rolar</code> e <code>/roll</code>). Para rolar escondido, use a rolagem rápida da Mesa.
            </dd>
            <dt>Na Mesa</dt>
            <dd>
              <kbd>Ctrl</kbd> + <kbd>D</kbd> abre a rolagem rápida; <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>D</kbd> rola escondido. Clique com o botão direito num token para “Rolar com” aquele
              personagem.
            </dd>
            <dt>Na paleta de comandos</dt>
            <dd>
              <kbd>Ctrl</kbd> + <kbd>K</kbd> e digite <code>r 2d6+1</code>.
            </dd>
            <dt>Na ficha (homebrew)</dt>
            <dd>
              A <strong>fórmula dos testes</strong> aceita variáveis entre chaves: <code>{"{total}"}</code> (o total do atributo) e <code>{"{nivel}"}</code> (o nível dele). Exemplo:{" "}
              <code>1d20 + {"{total}"}</code>. Nas habilidades, <code>{"{hab}"}</code> é o nível da habilidade e <code>{"{nivel}"}</code> o do personagem:{" "}
              <code>
                {"{hab}"}d6 + {"{nivel}"}
              </code>
              .
            </dd>
            <dt>No compêndio: armas e magias</dt>
            <dd>
              O campo <strong>Dano</strong> leva a fórmula (<code>1d8+2</code>) e o <strong>Tipo de dano</strong> vai à parte (cortante, fogo). No inventário da ficha, o botão de ataque rola esse
              dano.
            </dd>
            <dt>No compêndio: efeitos de itens</dt>
            <dd>
              Em itens, armas e armaduras, <strong>Efeitos</strong> podem ser:
              <ul>
                <li>
                  <strong>Bônus</strong> num atributo (+1 em Força enquanto equipado);
                </li>
                <li>
                  <strong>Dano extra</strong>, uma fórmula que soma ao dano da arma (<code>1d4</code> de fogo num brinco encantado);
                </li>
                <li>
                  <strong>Gatilho</strong>, algo que acontece ao acertar, ao atacar ou a cada turno, com chance e fórmula (50% de chance de queimar por <code>1d4</code> rodadas).
                </li>
              </ul>
              Ao atacar, o app junta tudo numa rolagem só: <code>1d8 + 2 + 1d4</code>, e depois rola os gatilhos.
            </dd>
            <dt>Versões específicas</dt>
            <dd>
              Um item específico (o martelo de guerra ancestral do Bjørn) é criado a partir do item base com “Criar versão específica”: copia a fórmula e os efeitos, e você muda o que for diferente.
            </dd>
          </dl>
        </section>

        <p className={styles.note}>
          Quer mudar como os dados aparecem? <Link href="/dados">Abra o editor de dados</Link>.
        </p>
      </article>
    </main>
  );
}
