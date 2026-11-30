# Ideias para depois

Anotações para não esquecer. Nada aqui está decidido.

## Voz (e câmera) por proximidade na Mesa

- O volume de cada pessoa depende da distância entre os tokens no mapa da Mesa: perto se ouve bem, longe some
  (como os escritórios virtuais em que você "anda" até alguém para falar).
- O mestre liga numa cena específica e pode separar um jogador do grupo (ele deixa de ouvir os outros e vice-versa).
  Cenas de terror ficam muito melhores.
- Testar também a câmera por proximidade: o vídeo de quem está longe esmaece ou some.
- Base técnica: já temos volume por pessoa no LiveKit (`setVolume`); falta a posição dos tokens em tempo real e uma curva de
  atenuação (ex.: linear até um raio, zero depois). Separar alguém = assinar/desassinar faixas no servidor (permissões por sala).

## Chat

- Divisor "Novas mensagens" na última leitura de cada canal.
- Lista virtualizada para canais com dezenas de milhares de mensagens (só desenha o que está na tela).
- Busca nas mensagens (texto, autor, com anexos, por data).
- Mensagens fixadas no canal.
- Threads (conversa paralela a partir de uma mensagem).

## Canais

- Canal funcional: regras da casa, agenda de sessões com confirmação de presença, enquete de data.
- Voz dinâmica: salas que nascem quando alguém entra e somem quando ficam vazias.

## One-shots, aventuras da comunidade e jogo solo

- Campanha avulsa (one-shot) sem precisar de um Cenário: um Cenário pessoal escondido por baixo, criado na hora.
- Aventura como módulo: cenas, NPCs, mapas, handouts, modelo de ficha e personagens prontos. Quem joga cria uma cópia
  (a campanha) e o original fica intacto. Exportar uma campanha própria como aventura.
- Vitrine de aventuras da comunidade (no Explorar): busca, sistema, duração, nº de jogadores, avaliações; denúncia e
  moderação. Pago só depois, se fizer sentido. Conteúdo de D&D só pelo SRD 5.2 (CC-BY).
- Solo só com código: aventura-livro-jogo (cenas ligadas por escolhas e testes: rolou ≥ CD vai para a cena X) e
  oráculos/tabelas aleatórias para inventar o resto. Tudo determinístico, sem custo por sessão.
- Narrador de IA (depois, opcional): narra dentro da aventura escrita, pede as rolagens e o servidor rola; regras e
  estado continuam no código. Custo por sessão, então provavelmente recurso pago.
- Editor de aventura visual dentro do app (por trás é JSON): cenas como cartões ligados por setas (escolhas e testes),
  painel da cena (texto, imagem, efeitos), validação ao vivo (cena sem saída, cena inalcançável, item que ninguém dá).
  Mapa simples opcional (imagem plana com pontos clicáveis ligados às cenas).

## Atalhos (hotkeys)

- Paleta de comandos (Ctrl/⌘ K): ir para canal, Cenário, campanha, pessoa; rolar dados ("r 1d20+5").
- Alt+↑/↓ canal anterior/próximo; Ctrl+/ lista de atalhos; M mutar; Esc fecha; na Mesa: D dados, F ficha, C chat.
- Música junto com a chamada no iPhone: o Safari não deixa um site tocar junto com Spotify/YouTube Music enquanto o
  microfone está ligado; só o app nativo (sessão de áudio "mix with others"), como faz o Discord.

## Aventuras: universo, modo narrado e arte

- **Várias histórias no mesmo universo:** um "universo" agrupa aventuras e guarda o que é comum (lugares, personagens,
  facções, itens, linha do tempo), como um compêndio. Cada aventura aponta para o universo e pode ler marcas de outra
  ("ajudou a Ilda em O Farol de Vel"), para continuidade entre histórias. Vel pode ser o primeiro universo.
- **Solo e narrada a partir do mesmo material:** a aventura vira módulo para mestre. No modo narrado não há texto pronto
  para ler; há para cada cena: um quadro "leia em voz alta" curto (opcional), o que é verdade e está escondido (segredos),
  NPCs com ficha e voz, testes sugeridos com CD, consequências, mapa e imagens para revelar aos jogadores (handouts).
  Na tela: o mestre vê as cenas e a árvore de escolhas como roteiro (marca por onde o grupo passou), as fichas dos
  NPCs, e manda imagens e cenas para a Mesa; os jogadores veem a Mesa normal. O formato atual já serve de base: falta
  `notasDoMestre`, `segredos` e NPCs com ficha por cena.
- **Itens e personagens com ficha:** item com descrição, raridade, efeito mecânico e imagem; NPC com retrato, atributos
  e o que sabe. Na aventura solo aparecem num painel ("O que você carrega", "Quem você conheceu").
- **ASCII detalhado:** dá para gerar a partir de imagens com ferramentas prontas (em Python: `ascii-magic`,
  `pillow` + mapa de caracteres; fora do Python: `jp2a`, `img2txt` do libcaca, `ascii-image-converter`). O melhor
  resultado em telas pequenas costuma ser ASCII desenhado à mão ou braille (⣿) gerado de uma imagem com contraste alto.
  Fluxo sugerido: criar a ilustração, converter num script, revisar à mão e colar em `arte`.

## Aventuras, sagas e pacotes (conversa de 29/11)

**Ideia central:** uma aventura é um pacote. Ela junta história (cenas), personagens, locais, itens e, mais tarde, mapas e assets.

**Pacotes avulsos:** podem existir pacotes só de itens, só de personagens, só de criaturas ou só de história. Uma aventura é um pacote que tem história.

**Modos de uma aventura:**
1. **Jogar sozinho:** como o Farol de Vel hoje. Cada pessoa tem a sua cópia.
2. **Mestrar para os amigos, criando um Cenário novo com a história embutida.** É o caminho mais simples para jogar em grupo: Cenário, campanha, personagens da história, locais e mapas já prontos.
3. **Levar para um Cenário que já existe.**
   - Funciona bem com histórias "esqueleto", que não dependem de um universo fechado. O Farol de Vel serve: só pede um litoral e um farol.
   - O mestre escolhe o que entra: a história, os personagens, os locais, um item só.
   - Depois edita à vontade: troca nomes, tira e põe personagens.
   - O que for único da ficha do sistema fica em branco para preencher.
   - Histórias presas a um universo (ex.: Senhor dos Anéis) ficam só nos modos 1 e 2.

**Sagas:** aventuras conectadas. Exemplo: um prelúdio do Farol de Vel no tempo do *Santa Ifigênia*, explicando o que afundou o navio, por que o sino badala no fundo do mar e por que o farol tem que responder.
- Quando sai uma aventura nova da mesma saga, quem jogou a anterior recebe um aviso: "Uma aventura conectada foi lançada. Adicionar ao seu Cenário?"
- A pessoa escolhe o Cenário em que jogou a primeira ou um que já tinha.

**Comunidade:**
- uma vitrine visual (com capas) de pacotes, aventuras e sagas;
- dá para pegar só uma espada que alguém criou e pôr na sua campanha.

**Editor de aventuras:** criar e editar aventuras no app, com banner, capa e ícone (como os Cenários e as campanhas), cenas, escolhas, testes, itens e personagens.

**Assets globais:** ao pôr um "lobo" na mesa sem ter um na campanha, o app oferece um lobo compatível com a ficha do sistema da campanha. Se não houver, oferece:
- pôr sem ficha;
- copiar o que já existe e deixar em branco o que é único.

**Símbolos:** aventuras também ganham símbolos no ícone (os Cenários já têm).

## Sessões

- **Chamar o grupo** (feito): avisa todo mundo que a sessão está começando, sem abrir a sessão. Nada conta nem é gravado até o mestre abrir.
  - Ideia para a transcrição: opção de gravar também esse "antes" (conversas e risadas de lembrança), desligada por padrão.
- **Sessões presenciais:**
  - um celular na mesa ouve e transcreve;
  - depois alguém refina a transcrição;
  - durante a sessão dá para escrever notas, e as transcrições são editáveis.

## Ficha: atributos, itens com efeitos e rolagens rápidas (conversa de 29/11)

- **Atributos como o Bjørn usa:**
  - valor inicial (distribuição no nível 1);
  - valor atual (com os pontos ganhos ao subir de nível);
  - bônus. Ex.: 4 e 4 = nunca pôs ponto ali; 4 e 8 = pôs 4.
- **Bônus com origem:**
  - passar o mouse no bônus mostra de onde vem: perícia, item equipado, artefato;
  - desequipar tira o bônus; subir a perícia aumenta.
- **Itens e artefatos com efeitos:**
  - Somam bônus em atributos, valendo enquanto equipados ou só por estarem na mochila.
  - Ao criar, o app pergunta se já soma.
  - Podem disparar outro efeito. Ex.: brinco de fogo + martelo. Quando o martelo acerta, o brinco rola a chance de queimar (porcentagem); se queimar, rola 1d4 rodadas e o dano do fogo.
  - Tudo com os dados 3D.
  - Pode haver efeitos que disparam mesmo errando.
- **Armas com fórmula de dano:** um clique rola o dano com os dados aparecendo.
- **Rolagens rápidas da ficha:**
  - para o jogador (uma ficha): atalho para os testes de atributo e perícia sem abrir a ficha;
  - para o mestre, quando houver turnos: a ficha da vez.
- **Dados com estilo por jogador:**
  - a biblioteca atual (dice-box-threejs) aceita cor e textura por rolagem;
  - hoje usa a cor do personagem;
  - dá para ter "conjuntos de dados" escolhidos por cada um (e mais bonitos depois).
- **Pegar itens do mapa:** um item solto perto de um personagem pode ser clicado pelo jogador e vai para a mochila.

## Mapa: cenas sem limite de tamanho (conversa de 29/11)

**Hoje** a cena tem o tamanho da imagem e as fichas guardam a posição relativa a ela (0 a 1). Por isso não dá para aumentar a cena nem montar mapas grandes.

**Proposta (próximo passo do mapa):**
- **Cena = tela infinita.** As posições passam a ser em quadrados, sem limite, e a grade continua para todos os lados.
- **Imagens de mapa viram peças:**
  - a cena pode ter várias, cada uma posicionada, redimensionada e girada;
  - dá para montar uma cidade com vários mapas lado a lado ou um mapa grande de cidade inteira;
  - ficam numa camada abaixo das fichas e dos objetos, e só o mestre mexe.
- **Andares e grupo dividido = cenas diferentes,** cada uma só com quem está nela.
  - O mestre pode mostrar duas cenas ao mesmo tempo, com a tela dividida.
  - Cada jogador vê a cena onde o personagem dele está.
- **Iniciativa:**
  - **por cena:** só quem está naquela briga;
  - **conjunta:** duas brigas ao mesmo tempo, numa ordem só.

## Marcadores na sessão (conversa de 30/11)

Marcar momentos da sessão com um toque, como capítulos de vídeo, para organizar gravação, transcrição e resumo.

- **Um toque, sem escrever:** atalho na Mesa (ex.: Ctrl/⌘ B) ou botão. O texto é opcional e pode ser posto depois.
- **"Começou de verdade"** é o primeiro marcador. Tudo antes vira o "antes da sessão": dá para excluir de uma vez, ou guardar de lembrança. O resumo ignora esse trecho por padrão.
- **Tipos rápidos:**
  - início;
  - pausa / volta;
  - combate;
  - momento épico;
  - piada interna;
  - "cortar isto";
  - fim.
- **Os jogadores também marcam** ("isso foi incrível"). Os marcadores deles viram destaques sugeridos ao mestre.
- **Na transcrição:**
  - os marcadores dividem o texto em capítulos;
  - clicar num marcador leva àquele ponto do áudio e do texto;
  - "cortar isto" esconde o trecho do resumo e da IA.
- **Na linha do tempo da sessão:** marcadores, rolagens, trocas de cena e de mapa, todos no mesmo eixo.

## Sagas e aventuras em campanha (feito)

- Saga "O Sino de Vel": "O Santa Ifigênia" (prelúdio, cem anos antes) e "O Farol de Vel". A vitrine agrupa por saga.
- Em aberto para uma terceira história: por que o mestre Valério usou bronze afogado, os sete navios (um nome riscado) e o "perdoe-me" da carta.
- Motor: condições compostas e recursivas (`item`, `flag`, `conhece`, `vida`, `nao`, `todas`, `alguma`) em `se` nas escolhas, e destinos que bifurcam (`ir: { se, entao, senao }`, aninháveis). O editor visual vai montar essas árvores com blocos.
- "Mestrar com o grupo": cria a campanha, importa personagens, itens e lugares para o compêndio (escondidos, com ou sem a arte em ASCII) e abre o Roteiro (verdade, dicas, lugares, cenas na ordem com texto para ler em voz alta, testes e destinos).
- Próximos: cenas do mapa a partir dos lugares, dados com números em fonte de terminal, terceira história da saga.
