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

Legenda: ✅ fase 1 (feita), 🔜 fase 2, 💭 depois.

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
- 🔜 Régua: medir a distância em quadrados e metros (1 quadrado = 1,5 m).
- 🔜 Desenho livre e formas (círculo, cone, linha) para áreas de efeito, com borracha.
- 🔜 Névoa de guerra manual: o mestre pinta ou revela áreas.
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
- 🔜 Barra de vida visível para os jogadores (opcional por ficha).
- 🔜 Condições (envenenado, caído…) como ícones na ficha.
- 🔜 Iniciativa: ordem de turno com a ficha da vez destacada.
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
- ✅ Modo imersivo com barra no topo ao passar o mouse e a barra lateral ao encostar na borda esquerda.
- ✅ Tela cheia da página inteira (menus, fichas e avisos continuam aparecendo).
- ✅ Ações do app (voz, sessão, sair) no canto inferior esquerdo e ações do jogo (dados, falar, ficha) embaixo no centro. As do app ficam apagadas até passar o mouse.
- ✅ Zoom compacto: só a porcentagem; ao passar o mouse aparecem +, − e encaixar. Fundo pontilhado seguindo a grade.
- ✅ Câmeras só de quem está na chamada.
- ✅ Chat flutuante e translúcido sobre o mapa (não rouba área).
- ✅ Ficha: arrastar a borda para alargar; fixar fichas na mesa (janelas arrastáveis e redimensionáveis).
- ✅ Dicas ao passar o mouse em todos os botões de ícone.
- ✅ Encerrar sessão em vermelho, com confirmação; reabrir a última sessão.
- 🔜 Arrastar e reposicionar câmeras, botões e painéis (salvo por pessoa).
- 💭 Temas de HUD por campanha.

## Integrações (ideias)

- **Assets globais do app:** biblioteca compartilhada de criaturas e objetos. Ao pôr um "lobo" numa campanha que não tem um, ele busca um lobo compatível com a ficha do sistema da campanha, ou oferece:
  - pôr sem ficha;
  - copiar o que já existe e deixar em branco o que é único.
- **Banco de imagens livres:** pesquisar "baú" na hora de pôr imagem e puxar uma imagem livre de direitos (ex.: Openverse) sem abrir outra aba.
- **Sessões presenciais:**
  - um celular na mesa ouve e transcreve a sessão;
  - depois alguém refina a transcrição;
  - durante a sessão dá para escrever notas, e as transcrições são editáveis.
