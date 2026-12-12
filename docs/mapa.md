# Mapa da Mesa

O mapa é o palco da Mesa: ocupa a tela toda, e o resto (câmeras, botões) flutua por cima.

## Organização da tela (HUD)

- **Mapa:** a área inteira da Mesa é jogável.
- **Câmeras / retratos:** faixa no topo, à esquerda.
- **Ações do app** (chat, retratos, imersivo, tela cheia): canto superior direito.
- **Ações do jogo:**
  - embaixo, no centro: voz, dados, falar, ficha, sair;
  - zoom no canto inferior direito.
- **Ferramentas do mestre:** coluna à esquerda (cenas, fichas, grade, sessão, fundo, rolagem oculta).
- **Modo imersivo:**
  - esconde as barras do app e o cabeçalho;
  - encostar o mouse no topo mostra uma barra para sair;
  - não depende do F11, que continua funcionando como tela cheia do navegador.

## Funcionalidades

Legenda: ✅ feita, 🔜 próxima, 💭 depois, ⏸️ desligada (o código continua funcionando, mas nada o usa; religar à mão na Mesa 1.0).

### Mapa e cenas
- ✅ Cenas salvas:
  - cada uma tem imagem, grade e fichas;
  - o mestre troca de cena com um clique.
- ✅ Preparar sem mostrar: o mestre abre e edita uma cena que os jogadores não veem, e depois clica em "Mostrar para todos".
- ✅ Zoom e arrastar a vista:
  - roda do mouse;
  - pinça no celular;
  - arrastar o fundo;
  - botões +/−/encaixar.
- ✅ Grade:
  - detecção automática na imagem (mapas que já vêm com grade);
  - ajuste manual de tamanho e deslocamento, com prévia ao vivo;
  - mostrar ou esconder.
- ✅ Fichas encaixam no centro do quadrado (segure Alt para soltar livre).
- ✅ Pingar: Alt+clique ou menu "Chamar atenção aqui" mostra um aviso no ponto, que todos veem.
- ✅ Ferramentas na coluna da esquerda, com atalhos: mover (V), régua (R), desenho (P), área (A), borracha (E) e névoa (O, só o mestre). Esc volta a mover; Ctrl/⌘+Z desfaz; espaço ou botão do meio movem a vista com qualquer ferramenta; dois dedos dão zoom.
- ✅ Régua: arrastar mede em quadrados e na unidade da cena ("6 quadrados · 9 m"):
  - começa no centro da ficha ou do quadrado (Alt: ponto livre);
  - todos veem a régua de todos, ao vivo, e ela some um instante depois de soltar;
  - o mestre muda quanto vale um quadrado (1,5 m, 5 ft…) e a regra das diagonais (cada uma vale 1, alternam 1 e 2, ou distância real).
- ✅ Desenho livre (cor e espessura) e áreas de efeito (círculo, cone, linha, quadrado) com a medida enquanto arrasta; encaixam na grade (Alt: livre).
  - Borracha: passar por cima apaga (o jogador apaga os seus; o mestre, qualquer um); "Apagar os meus" e, para o mestre, "Apagar todos".
  - O mestre pode desenhar só para ele ("Só eu vejo").
- ✅ Névoa de guerra manual: o mestre revela ou esconde com pincel (3 tamanhos) ou retângulo, desfaz, "Revelar tudo" e "Esconder tudo".
  - A cena começa coberta; a primeira pincelada liga a névoa.
  - O mestre vê através (translúcida); os jogadores não veem o mapa, os desenhos nem as fichas debaixo dela (as do próprio jogador continuam visíveis).
- ✅ Desenhos, áreas, névoa e réguas são desenhados pela placa de vídeo (PixiJS), por cima das fichas, sem pesar no arrasto e no zoom.
- ✅ **Importar mapas** (em Cenas → Importar mapas): arquivos Universal VTT (.dd2vtt do Dungeondraft e do Dungeon Alchemist, .uvtt, .df2vtt) entram com a imagem do tamanho certo (a grade casa sozinha), as paredes, os objetos que bloqueiam a visão, as portas e as luzes. Imagens também, várias de uma vez (uma cena para cada, com o nome do arquivo). As cenas ficam escondidas até o mestre mostrar.
  - Em "Ajustar cena" o mestre vê as paredes (azul), objetos (lilás), portas (laranja fechada, verde aberta) e luzes; clica no botão da porta para abrir ou fechar; "Tirar paredes e luzes" limpa a geometria (a imagem fica).
  - Guardadas em `map_walls` e `map_lights` (em quadrados), prontas para a visão dinâmica.
- 💭 Visão das fichas:
  - paredes desenhadas pelo mestre;
  - o campo de visão de cada ficha abre a névoa;
  - luzes (tocha, lanterna).
- 💭 Camadas (fundo, objetos, fichas, mestre).
- 💭 Música e ambiente por cena.
- 💭 Mapas de vários andares.

### Construtor de cenas (improvisar sem subir mapa)
- ✅ Chão desenhado para cenas sem imagem: lajota, pedra, masmorra, madeira, grama, terra, areia, neve, água.
- 🔜 Pintar áreas com outro chão (uma estrada de terra no meio da grama, um rio), paredes e portas.
- 🔜 Pacote de objetos prontos sem fundo (árvores, pedras, móveis, carroças) para montar uma rua, uma estrada rural, uma taverna.
- 💭 Estilos de mapa além do padrão. Cenas complexas (cidade cyberpunk) continuam por imagem.

### Fichas (tokens)
- ✅ Personagens viram fichas com o retrato.
- ✅ Fichas avulsas (inimigos, marcadores) com imagem, cor e tamanho (1×1, 2×2, 3×3).
- ✅ Objetos (assets):
  - imagens sem borda (porta, baú, fogueira, carroça);
  - ficam abaixo das fichas;
  - só o mestre mexe.
- ✅ Menu de contexto da ficha:
  - abrir a ficha do personagem;
  - notas e vida;
  - editar (nome, imagem, cor, tamanho);
  - esconder dos jogadores;
  - duplicar;
  - salvar na biblioteca;
  - tirar do mapa.
- ✅ Duplo clique abre a ficha do personagem.
- ✅ Notas e vida (PV atual/máximo), que só o mestre vê, como o inimigo inesperado.
- ✅ Fichas escondidas: o mestre vê translúcida, e os jogadores não veem.
- ✅ Biblioteca da campanha: salvar uma ficha avulsa e pôr de novo em qualquer cena.
- ✅ Imagem rápida: arrastar um arquivo de imagem para cima de uma ficha troca a imagem; para o mapa, cria uma ficha ali.
- ✅ Barra de vida no token. O mestre vê a real; o que os jogadores veem ele escolhe por ficha (Editar token):
  - automático: personagens dos jogadores com barra e números; o resto, só o mestre;
  - só o mestre; estado (ileso, ferido, muito ferido, caído), bom para inimigos; barra sem números; barra e números.
  - Personagens: a vida vem da ficha (o recurso Vida/PV/HP do modelo), atualizada ao salvar.
  - O banco só manda aos jogadores o que o mestre escolheu (a vida de verdade fica nas notas do mestre).
- ✅ Condições (caído, envenenado, atordoado, sangrando…: 19 com ícone e cor) como ícones no token, até 12 por ficha.
  - Muda pela barrinha da ficha selecionada, pelo menu de contexto ou no cabeçalho da ficha do personagem.
  - De personagem: valem para ele (todos os tokens dele e a ficha); muda o dono ou o mestre. Token avulso: o mestre.
- ✅ Iniciativa: ordem de turno com a ficha da vez destacada.
- ✅ Girar objetos (45° pelo menu de contexto).
- ✅ Símbolos para fichas e objetos sem imagem (guerreiro, fera, morto-vivo, baú, porta, fogueira…).
- ✅ Objetos PNG sem fundo: a imagem entra sem recorte e mantém a transparência (soltar um PNG no mapa cria um objeto).
- 💭 Personagens como PNG recortado (em vez da ficha redonda).
- 💭 Atalhos para pôr na mesa itens, personagens e criaturas (quando existirem).
- 💭 Aura/alcance desenhado em volta da ficha.

### Menus de contexto
- ✅ Ficha (acima).
- ✅ Mapa vazio:
  - pôr ficha aqui;
  - pôr os personagens aqui;
  - chamar atenção;
  - centralizar.
- ✅ Barra da campanha:
  - abrir em nova aba;
  - copiar link;
  - Mesa em modo imersivo.

### HUD
- ✅ Modo imersivo com barra no topo ao passar o mouse e a barra lateral ao encostar na borda esquerda. A barra entra e sai deslizando do alto e some ao tirar o mouse, mesmo com um popup aberto.
- ✅ Tela cheia da página inteira (menus, fichas e avisos continuam aparecendo).
- ✅ Ações do app (voz, sessão, sair) no canto inferior esquerdo e ações do jogo (dados, falar, ficha) embaixo no centro. As do app ficam apagadas até passar o mouse.
- ✅ Zoom compacto: só a porcentagem; ao passar o mouse aparecem +, − e encaixar. Fundo pontilhado seguindo a grade.
- ✅ Câmeras só de quem está na chamada.
- ⏸️ Chat flutuante e translúcido sobre o mapa: desligado (o código fica em `MesaFeed.tsx`); no mapa o chat é a coluna ao lado.
- ✅ Ficha: arrastar a borda para alargar; fixar fichas na mesa (janelas arrastáveis e redimensionáveis).
- ✅ Dicas ao passar o mouse em todos os botões de ícone.
- ✅ Encerrar sessão em vermelho, com confirmação; reabrir a última sessão.
- ✅ Pausa com cronômetro: o mestre escolhe 5, 10, 15 minutos (ou outro tempo, até 120) e um motivo; todos veem o tempo correr no alto do palco. O mestre dá mais 5 minutos ou volta antes; encerrar a sessão encerra a pausa.
- ✅ Enquete de data (em Sessões): o mestre propõe até 8 horários e um recado; cada um responde "posso", "talvez" ou "não posso" em cada um, ao vivo, e vê quem falta; o mestre escolhe e o horário vira a próxima sessão. No Início aparece "Quando é a próxima?" para quem ainda não respondeu.
- ✅ "Anteriormente em…": o mestre escreve o resumo ao abrir a sessão (ou reescreve depois); todos veem um card no palco ao entrar, que cada um fecha ("Vamos jogar") e volta se o texto mudar. Fica na lista de Sessões.
- ✅ Segurança da mesa (escudo na barra de baixo, para todos):
  - cartão X: um toque e todos veem um aviso para pular ou mudar a cena, sem saber quem tocou (nem o mestre);
  - linhas (não aparece no jogo) e véus (acontece fora da cena): qualquer um da campanha põe, anônimo por padrão; quem escreveu tira o seu, o mestre tira qualquer um.
- ✅ A Mesa acompanha a campanha ao vivo: abrir ou encerrar a sessão, trocar o fundo ou chamar o grupo aparece para todos sem recarregar.
- 🔜 Arrastar e reposicionar câmeras, botões e painéis (salvo por pessoa).
- 💭 Temas de HUD por campanha.

## Próximos passos da Mesa (pedidos de 05/12)

Inspiração (não cópia): mesas virtuais com mapas bonitos e barras finas nas bordas, dados com visual caprichado e, para o compêndio, o jeito de plataformas de worldbuilding:
- entradas como dossiê: nome com tipografia forte, uma linha de propriedades (apelidos, papel, facção, como chips), texto com menções ligadas e retrato ao lado;
- mapa e entrada lado a lado: tocar num lugar do mapa abre a página dele ao lado;
- grafo de conexões entre personagens, facções e lugares (combina com grupos e instituições);
- barra de ferramentas do mapa fina e flutuante, embaixo no centro, só com ícones.

- ✅ **HUD do personagem** (embaixo à esquerda, estilo jogo, sem caixa em volta): retrato redondo e barras coloridas com o nome e o número por dentro (vida, mana, balas…), − e + nas pontas ao passar o mouse, e as rolagens rápidas embaixo. A engrenagem escolhe quais barras aparecem (até 6, inclusive números como nível) e se as rolagens aparecem; fica guardado por pessoa, neste aparelho. O jogador vê o dele (com mais de um, escolhe na engrenagem); o mestre, a ficha que selecionou no mapa até selecionar outra (token avulso: a vida das notas). Tocar no retrato abre a ficha; o × do mestre volta a narrar.
- ⏸️ **Organizar a tela** (desligado; o código fica em `Layout.tsx`, com o passo a passo para religar no topo do arquivo): arranjos prontos (padrão, espelhado, chat à esquerda), com miniatura de cada um, e o que mostrar (retratos e câmeras, seu personagem, chat flutuante). Guardado neste aparelho; "Voltar ao padrão".
- ⏸️ **Arrastar as peças** (desligado junto com Organizar a tela): ferramentas, retratos e câmeras, seu personagem, chat e a barra do jogo vão para onde a pessoa quiser; o canto de baixo à direita muda o tamanho (o chat em largura e altura; as outras peças crescem ou diminuem por igual, de 70% a 180%). Ao soltar, a peça prende ao canto mais perto, então fica no lugar quando a janela muda e nunca sai da tela. Passou do meio, vira: o chat põe as mensagens à esquerda, o HUD põe o retrato à direita. Setas movem a última tocada (Shift: mais longe); Esc ou "Pronto" sai. Vale no computador (no celular o arranjo é fixo).
- 💭 Guardar a organização na conta (para valer em todo aparelho).
- ✅ **Comandos no campo de escrever da Mesa** (a lista aparece ao digitar `/`; `/ajuda` também):
  - `/r 2d6+3 Rótulo` rola como o personagem do cartão;
  - `/add vida -5`, `/add vida +3 &Lira,&Bjørn`, `/add xp 350 &grupo` (os personagens dos jogadores), `/add vida =10` (troca). O recurso vale pela chave ou pelo nome, sem acento. As regras do modelo valem (XP sobe o nível; curar não passa do máximo). O jogador só muda as fichas dele;
  - `/o`, `/i` e `/s` continuam.
- ✅ Os mesmos comandos no chat ao lado da Mesa. Alvos também pelo nº (`&12`, o que a sugestão do chat põe); na barra de baixo, depois de `&` no `/add` aparecem os nomes (Tab completa).
- ✅ Emojis do Cenário também no feed e nos balões da Mesa.
- ✅ **Grupos e instituições** (no compêndio): o tipo "Grupo" (o grupo de aventureiros, uma tripulação) e "Facção ou instituição" (guilda, igreja, reino) têm **membros**: personagens das campanhas do Cenário ou entradas do compêndio (NPCs, criaturas, outros grupos), com papel opcional ("líder"). Quem cuida do compêndio põe, muda o papel e tira; NPC escondido não aparece para os jogadores nem como "alguém". Na Mesa, `/add vida +2 &Os Lanternas` mira os personagens do grupo nesta campanha (inclusive os de grupos dentro dele), e os nomes aparecem nas sugestões.
- ✅ **Ficha ↔ compêndio** ligados: na ficha, "Pôr no compêndio" (o mestre) cria a entrada; ligada, vira "Abrir no compêndio (&N)". Na entrada de personagem ou criatura aparecem as fichas dela (uma por campanha) e, no compêndio da campanha, "Criar ficha nesta campanha" (NPC escondido, no modelo da campanha, com a vida e o texto da entrada). Criar a ficha pelo compêndio da Mesa também liga. Ligados, nome, imagem e cor andam juntos: mudou num lado, muda no outro.
- 💭 **Gravar a sessão e clipes:** um atalho grava a sessão (voz e mapa) e outro salva os últimos X minutos como clipe. Por enquanto só anotado.

## Laboratório da Mesa 1.0

**Decidido (08/12):** a Mesa 1.0 segue o modelo **Palco** (a cena ocupa a tela, retratos que viram a iniciativa, dock
embaixo, HUD do personagem, chat como legenda e narração grande). A "Mesa de verdade" (mesa de madeira, cadeiras,
bandeja de feltro) fica como ideia para depois. As cenas ilustradas do protótipo são só código; as de verdade virão de
imagens (importadas, pintadas no construtor ou geradas).

`/lab/mesa` tem dois protótipos jogáveis (Palco e Mesa de verdade) com dados de exemplo, sem banco. O código fica em
`apps/web/components/lab/mesa/` (cada arquivo começa explicando o que faz). Abas abertas no mesmo navegador ficam
sincronizadas: dá para abrir o mestre numa e um jogador noutra.

## Pintar mapas (laboratório)

`/lab/pintar` é o editor de mapas de batalha com arte de verdade (pacote "Planície" e os lotes do pacote 03).
O código fica em `apps/web/components/lab/pintar/` e `apps/web/lib/map/paint/`.

- ✅ Pincel de terreno (grama, grama florida, terra, areia, água) com **mistura por altura**: na borda, vence o terreno
  mais alto naquele ponto (a areia entra entre os tufos). Feito num shader (`terrainShader.ts`).
- ✅ Formato livre: o fundo é mar, a terra tem a forma que você pintar (pincel, retângulo, elipse, laço). A **costa é
  automática**: praia, areia molhada, água rasa e espuma saem da distância até a água.
- ✅ Objetos vistos de cima (árvore, cabana, carroça, tufos) com sombra pelo editor (sempre do mesmo lado, então dá
  para girar). Pincel de árvores e de detalhes que espalha sem amontoar. Selecionar, mover, girar (R), mudar o tamanho.
- ✅ As texturas viram emendáveis e a poeira dos recortes some ao carregar (`lib/map/paint/pixels.ts`, com testes).
- ✅ Desfazer e refazer, guardar no navegador, baixar PNG (128 px por quadrado).
- ✅ **Hora do dia** (barra de 0 a 24h): cor do ambiente (branco ao meio-dia, dourado no entardecer, azulado à noite),
  sombras que mudam de lado e de tamanho com o sol, e o relevo do chão seguindo o sol (`lib/map/paint/daylight.ts`).
- ✅ **Luzes** (tocha, fogueira, lampião alto, luz mágica) com tremido nas chamas, altura e alcance (ajustáveis em
  cada luz). Uma luz ilumina o topo só do que é mais baixo que ela (lampião a 4 m pega os telhados; a fogueira no chão,
  não). Paredes e porta fechada bloqueiam a luz; janela e porta aberta deixam vazar. O que é mais alto que a luz faz
  sombra nela: as rodas da carroça, o tronco da árvore (cada objeto tem altura, ajustável na seleção, e o catálogo diz
  que partes bloqueiam). A chama debaixo de algo mais alto fica escondida por ele. Cálculo em `lib/map/paint/lighting.ts`
  (polígono de visibilidade, com testes).
- ✅ **A luz é um componente só**: o tipo (tocha, fogueira, lampião, mágica, luz solta) dá os valores iniciais e o
  desenho da chama; cada luz muda cor (qualquer uma), pureza da cor, brilho, altura, alcance e pode esconder a chama
  (luz invisível, para mapas já pintados). Posta em cima de um objeto solto (carroça, poste), fica presa: anda com ele
  e usa a altura dele; arrastar para longe solta. Um objeto do catálogo pode já vir com luz (`light` no `AssetDef`).
- ✅ Bordas da luz suaves (o mapa de luz passa por um desfoque leve) e a parede inteira recebe a luz do lado de cá.
- ✅ O relevo do chão usa uma luz fixa (de cima, à esquerda): a textura não "anda" com a hora do dia.
- ✅ Cores das casas: além da paleta, qualquer cor (seletor do sistema, aceita hexadecimal).
- ✅ **Peças com estados e volumes** (`lib/map/paint/pieces.ts`, com testes). Uma peça pode ter vários estados (outra
  imagem, outra luz, outros volumes): a fogueira acesa, apagada ou com fogo mágico; no futuro, o lobo parado, andando ou
  atacando, a espada na bainha ou fora. Troca pelo **menu radial** (clique direito no objeto, sem arrastar) ou no painel.
  Os **volumes** são o 3D dentro do 2D: formas (retângulo, círculo, contorno) sobre a imagem, cada uma entre uma altura
  de baixo e uma de cima. A luz nessa faixa é bloqueada; acima ou abaixo, passa (o modelo do Wall Height do Foundry,
  com baixo e cima; o contorno automático é como o "criar oclusor a partir do sprite" do Godot). A carroça: rodas de 0 a
  0,9 m, caçamba de 0,6 a 1,2 m (a lamparina no chão passa por baixo da caçamba, não pelas rodas).
- ✅ **Editor de volumes e luz** ("Volumes e luz…" no menu do objeto): vista de cima (mover, mudar o tamanho, pontos do
  contorno, ponto da luz) e vista de lado (arrastar as alturas). No laboratório os ajustes ficam no navegador; "Copiar
  como código" dá o trecho para o catálogo. Na Forja, irão para o banco com a peça (e o compêndio liga a criatura às
  peças dela).
- ✅ **Casas com medidas**: altura e espessura da parede, formato do telhado (quatro águas, duas águas, laje com
  mureta), inclinação e beiral (`houseDims` em `lib/map/paint/houses.ts`, com testes). A luz segue as alturas: abaixo do
  topo da parede, a parede bloqueia; entre a parede e a cumeeira, o telhado (a casa inteira); acima da cumeeira, passa
  por cima e ilumina o telhado. A sombra da casa cresce com a altura.
- ✅ **Mapa que cresce**: botões Norte, Sul, Oeste e Leste (4 quadrados por vez) e, pintando além da borda, o mapa
  cresce sozinho daquele lado (dá para desligar). O que já existe fica onde está; a borda nova continua o terreno da
  borda velha. Até 64 × 64 quadrados (`MAX_CELLS`): mais que isso pede o mapa em pedaços, que fica para depois.
- ✅ **Caminhos** (ferramenta "Caminhos", `lib/map/paint/paths.ts`, com testes): arrasta o traço e ele vira estrada,
  cerca, rio, trilha de terra ou calçada, suavizado. Estrada e cerca são faixas (a textura corre ao longo do traço,
  repetindo na proporção dela; a cerca bloqueia a luz baixa); rio, trilha e calçada pintam o terreno (o rio ganha
  margem e espuma do próprio chão). Tudo o que passa da borda do mapa é cortado.
- ✅ **Área da imagem** (ferramenta "Área da imagem"): arrasta um retângulo na grade e "Baixar imagem" exporta só ele.
- ✅ **Forja** (bigorna na barra, logo abaixo do Início; `/forja`): criar mapa (o editor em tela inteira mora em
  `/forja/mapa`; o `/lab/pintar` antigo redireciona), o catálogo de peças (`/forja/pecas`: estados, volumes e luz,
  com o editor de volumes), modelos de ficha, pacotes, os mapas salvos (dos compêndios dos seus Cenários) e o
  compêndio de cada Cenário. "Seus arquivos" (subir imagens e virar peça) vem depois.
- ✅ **Peças do Cenário** ("seus arquivos", `map_pieces`): na Forja → Peças → Nova peça, sobe uma imagem por estado
  (vistas de cima, fundo transparente), com nome, tipo e largura em quadrados. Quem cuida do compêndio cria, edita e
  apaga; os membros usam. Os volumes e a luz de uma peça do Cenário vão para o banco (valem para o grupo todo). O
  editor de mapas carrega as peças dos Cenários da pessoa antes de abrir (id "p:<uuid>", `registerPieces`); uma
  imagem que não carrega tira só aquela peça.
- ✅ **Início**: ganhou "Continuar de onde parou" (a última sessão jogada e o último mapa mexido) e "Novidades dos seus
  Cenários" (as últimas mensagens dos canais de anúncios). As aventuras saíram do Início, da barra e do Explorar e
  foram para o Laboratório (`/lab`, com a Mesa 1.0, o mapa-múndi e os dados).
- ✅ **Biblioteca de mapas** (no painel do editor, com conta): "Salvar no compêndio" guarda o mapa como peça "mapa" do
  Cenário (a imagem da área escolhida; o arquivo do editor, comprimido, em anexos/m/<cenário>/…, que só quem cuida
  do compêndio lê; e as paredes, portas e luzes prontas para a Mesa em `data`). "Usar como cena" cria a cena na
  campanha escolhida (`import_map_scene`): a imagem da área, as paredes e portas das casas, os objetos altos (volume do
  chão a 1,8 m ou mais) e as luzes, só do térreo (`PaintMap.forMesa`). A busca lista os mapas do Cenário pelo nome; um
  clique abre para continuar pintando. No compêndio, a peça mapa tem "Abrir no editor" (`/lab/pintar?mapa=<id>`).
- ✅ **Andares** (térreo, 1º e 2º): cada casa, objeto e luz tem um andar. Editando um andar, os de cima somem e os de
  baixo ficam escurecidos (menos onde há piso do andar editado); o que se põe entra nele e só ele dá para selecionar.
  Cada andar tem as próprias camadas e o próprio mapa de luz (as paredes de um andar não bloqueiam a luz do outro).
  A casa com outra em cima ganha laje no lugar do telhado: vira o chão do andar de cima (um terraço em volta, onde dá
  para pôr objetos e luzes). Luz de um andar de baixo ilumina o telhado de cima se for mais alta contando os andares
  (3 m cada, `LEVEL_HEIGHT`). A imagem exportada mostra todos os andares.
- ✅ **Costa e casas do pacote 03** (`public/lab/costa`, `public/lab/casas`): areia de verdade (no lugar da terra
  clareada), areia molhada rente à água, água rasa e funda com textura (andando devagar), rocha na borda do penhasco;
  conchas (pincel de detalhes "Praia"), pedras de rio e madeira trazida; paredes de madeira, pedra ou taipa, piso de
  terra batida, telhado de ardósia; mesa, cadeira, cama, estante, baú (fechado e aberto) e lareira (acesa e apagada).
  Os mapas de altura dos terrenos são nivelados na mesma média ao carregar (`levelHeight`): senão a areia, pintada
  mais clara, ganhava toda mistura e tomava a ilha.
- ✅ **Planície, peças de tingir e lobo do pacote 03** (lote 3, para teste; muitos arquivos vieram com o nome trocado e
  foram renomeados pelo desenho): pinheiro e bétula (o pincel de árvores sorteia entre todas), arbustos, toco, tronco
  caído, rochas, pedras de trilha (pincel "Pedras de trilha"), barril, caixote, saco, feno, poço, carroça carregada
  (estado da carroça), laje de verdade; lobo parado e dormindo; cristal, cristais grandes, orbe, tapete, almofada e
  barraca em cinza para tingir (`tint` no catálogo: a cor com que entram; o painel do objeto tem "Cor"). A luz de uma
  peça de tingir tem a cor dela, e a peça que brilha (`glow`: cristal, orbe, vidro do lampião) aparece acesa no escuro.
  O que ainda não tem uso ou não deu para identificar ficou em `public/lab/reserva` (notas em `docs/arte-dos-mapas.md`, "Pacotes guardados").
- ✅ **Lote 4 do pacote 03** (para teste): lobo com os quatro estados (parado, andando, atacando, dormindo), fogueira e
  lareira apagadas refeitas, chama da vela vista de cima (a cinza sai da colorida, por código), cristal e cogumelos
  acesos e apagados, runa no chão (brilha), poção, flâmula e tenda em cinza, barraca de lona, barco e estandarte novos;
  masmorra (entulho, pilar, grade aberta e fechada) e os pisos de lajotas e de caverna (para salas montadas como
  casas). Caminhos novos com as faixas que estavam guardadas: borda de caverna (bloqueia a luz), borda de penhasco,
  margem de rio e espuma.
- ✅ **Fogo do pacote 03** (`public/lab/fogo`): fogueira, braseiro, tocha de chão e de parede, poste com lampião e
  castiçal, cada um aceso e apagado (a fogueira também com fogo mágico). As chamas são as pintadas: a da fogueira
  colorida e a cinza, que o editor tinge na cor de cada luz.
- ✅ Pincéis de árvores e detalhes com variação de tamanho e de cor.
- ✅ **Casas** (ferramenta Casas): desenha-se o retângulo na grade e saem o piso, as paredes e o telhado de quatro
  águas, iluminado pela hora do dia (cada água clareia ou escurece conforme está virada para o sol), com sombra.
  Porta e janela clicando na parede; o telhado some enquanto a casa é editada (ou todos, pela opção). A geometria
  fica em `lib/map/paint/houses.ts` (com testes), incluindo as paredes de verdade para a Mesa (`wallsForMesa`).
- ✅ **Construções de qualquer formato** (ferramenta Construções): a casa virou um contorno (`outline` em
  `lib/map/paint/houses.ts`, geometria pura em `outline.ts`, com testes), dentro ou fora da grade. Formatos prontos
  arrastando uma caixa (retângulo, L, redonda, oitavado) ou clicando os pontos (livre; muralha, que é uma linha
  aberta só de parede). Selecionada, arrastam-se as quinas, o meio de um lado cria quina, dois cliques numa quina
  tiram; R gira 15°. Encaixe na grade, no meio passo ou livre.
  - Portas e janelas ficam numa posição do perímetro (funcionam em parede curva); porta de 1, porta dupla (2) e
    portão (3 quadrados). Mapas antigos (casa de retângulo e aberturas por lado) abrem convertidos (`normalizeHouse`).
  - Telhado de águas iguais de qualquer formato, num shader (`roofShader.ts`): cada ponto pertence ao lado mais perto
    cuja "cunha" (entre as bissetrizes das quinas) o cobre. Exato no convexo (cone na torre redonda), no L, T e U;
    em formatos muito recortados é uma aproximação do esqueleto reto. Duas águas só no retângulo.
  - Castelo: paredes de até 3 m de espessura e 20 m de altura; a parede grossa vira adarve (piso de cima, com a faixa
    da parede nas beiradas). Telhado com ameias, sem telhado (pátio), ameias no alto da muralha, sem piso. Modelos
    prontos: casa, torre redonda, torre com ameias, torreão, muralha, pátio murado.
  - A sombra de todas as construções de um andar sai numa textura só, de baixa resolução e desfocada (sem escurecer em
    dobro onde se cruzam); sem telhado, cada parede faz a sua.
- ✅ **Grade configurável** (`lib/map/paint/grid.ts`, com testes): quadrada, hexágonos em pé ou deitados, ou nenhuma;
  o tamanho de cada casa (0,5 a 15 m) e a opção de sair na imagem. A unidade do editor continua o quadrado de 1,5 m; a
  grade é uma régua por cima, guardada com o mapa, e a origem dela anda quando o mapa cresce. "Usar como cena" mede
  tudo na grade escolhida (a Mesa ainda só tem grade quadrada).
- 🔜 Sombras projetadas de verdade (mapa de alturas do mundo + raio em direção ao sol; tronco aparecendo na sombra
  com o sol baixo), móveis.
- 🔜 Construções: escada entre andares, portão levadiço e ponte, muralha com torres que se encaixam sozinhas,
  telhado por esqueleto reto exato, curvas de verdade (arco) na edição.
- 🔜 Areia, mar e espuma com a arte do pacote, estrada e rio por traço com margens, "Usar como cena" na Mesa.

## Palco (Mesa 1.0)

Em `/c/<espaço>/k/<campanha>/palco`, com os dados de verdade. A Mesa beta segue em `/c/<espaço>/k/<campanha>` até o
Palco fazer tudo o que ela faz (há um link "Mesa beta" no alto). As duas leem o mesmo (`lib/app/mesa-loader.ts`).

- ✅ A cena ocupa a tela: o mapa (com as cenas importadas, paredes e portas) ou, sem mapa, a imagem da cena passeando
  devagar de um lado para o outro (só desliza, sem aproximar).
- ✅ Clima por cima de tudo (chuva, neve, brasas, névoa), escolhido pelo mestre e igual para todos (`campaigns.scene_weather`).
- ✅ Rostos do grupo no alto, com a vida no anel; em combate, a barra de iniciativa toma o lugar deles. "Sua vez" aparece no turno do jogador.
- ✅ Cartão do personagem embaixo, à esquerda (HeroCard): retrato com a vida no anel, barras com − e +, rolagens rápidas
  em dourado. A lógica é a mesma do cartão da beta (`useActorCard`, em ActorCard.tsx); só o desenho muda.
- ✅ Dock: dados, chat, ficha e, para o mestre, a gaveta (Cenas, Mapa, Ambiente, Sessão).
- ✅ Legendas: falas e rolagens do Ingame aparecem e somem; o mestre escrevendo sem personagem vira narração grande.
- ✅ Chat (Ingame e Outgame) numa gaveta à direita, com /r. O /add ainda não chegou: vida e recursos mudam pelo cartão.
- 🔜 "Anteriormente em…" ao abrir, fichas fixadas, marcadores, transcrição, rolagem rápida (Ctrl D), compositor sem abrir o chat, câmeras.

O código fica em `apps/web/components/palco/`. `PalcoRoom.tsx` só junta as peças; cada uma mora no seu arquivo.

## Integrações (ideias)

- **Assets globais do app:** biblioteca compartilhada de criaturas e objetos. Ao pôr um "lobo" numa campanha que não tem um, ele busca um lobo compatível com a ficha do sistema da campanha, ou oferece:
  - pôr sem ficha;
  - copiar o que já existe e deixar em branco o que é único.
- **Banco de imagens livres:** pesquisar "baú" na hora de pôr imagem e puxar uma imagem livre de direitos (ex.: Openverse) sem abrir outra aba.
- **Sessões presenciais:**
  - um celular na mesa ouve e transcreve a sessão;
  - depois alguém refina a transcrição;
  - durante a sessão dá para escrever notas, e as transcrições são editáveis.

## Como o tempo real funciona (para quem mexe no código)

- Tudo do mapa passa por um canal por campanha (`mapa:<campanha>`): mudanças do banco (`postgres_changes`) e avisos entre as telas (`broadcast`: régua, ping, `sync`, `apagou`).
- O Supabase **não entrega DELETE** numa assinatura com filtro. Por isso quem apaga desenhos ou névoa avisa os ids pelo `apagou`, e quem recebe confere no banco antes de tirar (um aviso forjado não esconde nada). Mudanças que fazem perder acesso (cena trocada, ficha escondida) usam o `sync`, que recarrega.
- Várias RPCs seguidas (criar uma ficha e estilizar, por exemplo) usam `api.call` e um `api.refresh()` no fim: cada recarga também faz todas as outras telas recarregarem.
- Canais de tópico fixo (o do mapa e o de presença na Mesa) abrem por `joinRealtime` (`lib/supabase/realtime.ts`): o supabase-js reaproveita o canal de mesmo nome, então reabrir antes de a saída terminar quebrava. A presença na Mesa é um canal só por aba, dividido entre a barra lateral e a Mesa.
