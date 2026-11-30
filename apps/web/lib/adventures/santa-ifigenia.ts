import type { Adventure } from "@fellowship/core";
import { ARTE } from "./santa-ifigenia-arte";

// "O Santa Ifigênia": prelúdio de "O Farol de Vel" (cem anos antes). Fatos, para as duas histórias não se contradizerem:
// - O Santa Ifigênia leva, do porto do norte para o sul, o sino da igreja nova de São Brás. Afunda na baía de Vel.
// - Mestre Valério fundiu dois sinos no mesmo vazamento, com o bronze de sete sinos de navios que o mar devolveu
//   ("bronze afogado"): o sino de São Brás e o sino do farol de Vel. São irmãos. O bronze lembra o fundo do mar e,
//   perto dele, o sino grande toca sozinho e chama quem ouve para a água.
// - O sino do farol foi entregue em Vel sem o badalo (não ficou pronto a tempo). Tomé, aprendiz do mestre, leva o
//   badalo a bordo, numa caixa, para entregar à faroleira. Quando um irmão toca, o outro responde e sossega.
// - A faroleira de Vel é Joana (bisavó da Ilda). Ela escreve a regra no livro do farol: "o sino do farol tem que
//   responder". É o mesmo badalo que, cem anos depois, se parte na mão da Ilda.
// - Ficam em aberto (para uma terceira história): por que o mestre usou bronze afogado, de onde vieram os sete sinos
//   e o que existe no fundo da baía que "aprendeu a tocar".

const BADALADA =
  "Do porão vem uma badalada. Ninguém está lá embaixo puxando corda nenhuma, e mesmo assim o som sobe pelas tábuas, grave, molhado, como se o sino estivesse tocando debaixo d'água dentro do próprio navio. E, de muito longe, de baixo, do mar, alguma coisa responde.";

const texto: Adventure = {
  id: "santa-ifigenia",
  titulo: "O Santa Ifigênia",
  resumo: "Cem anos antes do Farol de Vel: um navio entra na névoa da baía levando um sino que começou a tocar sozinho.",
  autor: "Fellowship",
  duracao: 25,
  genero: "Mistério",
  banner: "/aventuras/banner-santa-ifigenia.webp",
  icone: "/aventuras/icon-santa-ifigenia.webp",
  sigla: "SI",
  cor: "#3d6e8f",
  saga: { id: "sino-de-vel", nome: "O Sino de Vel", ordem: 1, rotulo: "Prelúdio" },
  inicio: "conves",
  derrota: "fundo",
  vida: 10,
  stats: [
    { key: "forca", nome: "Força", valor: 1 },
    { key: "agilidade", nome: "Agilidade", valor: 2 },
    { key: "mente", nome: "Mente", valor: 1 },
    { key: "presenca", nome: "Presença", valor: 0 },
  ],
  personagem: {
    descricao:
      "Você é marinheiro do Santa Ifigênia, contratado no porto do norte para a viagem até o sul. Três semanas de mar, um porão com uma carga que ninguém quer olhar, e agora a costa de Vel aparecendo na névoa.",
  },
  prologo: 'Prelúdio de "O Farol de Vel". Cem anos antes da história da Ilda, o navio que deu nome ao sino entra na baía. Leia devagar: o mar está ouvindo.',
  guia: {
    verdade:
      "Mestre Valério fundiu dois sinos no mesmo vazamento com bronze de sete sinos de navios afundados: o da igreja de São Brás, que vai no porão do Santa Ifigênia, e o do farol de Vel, entregue sem badalo. Perto do mar, o bronze afogado lembra o fundo: o sino grande toca sozinho e chama quem ouve para a água. Só o irmão tocando o faz calar. Tomé, o aprendiz, leva o badalo do sino do farol. O navio vai afundar de qualquer jeito; o que os jogadores decidem é quem sobrevive e se o badalo chega à faroleira Joana.",
    dicas: [
      'O texto das cenas está em "você": leia como "vocês". Os jogadores são marinheiros do navio; cada um pode estar num lugar (proa, porão, cabine) e se encontrar no naufrágio.',
      "O naufrágio é inevitável. Não deixe o grupo achar que falhou por isso: a pergunta é o que eles salvam.",
      "A carta do mestre explica quase tudo. Se ninguém for à cabine, o Tomé pode contar a mesma coisa em pedaços.",
      'O nome riscado na inscrição e o "perdoe-me" da carta não têm resposta aqui: é a ponta para uma próxima história.',
      "Ligação com o Farol de Vel: a frase que a Joana escreve no livro é a mesma que o pai da Ilda repete, cem anos depois. O badalo que eles penduram é o que se parte.",
    ],
  },
  locais: {
    conves: {
      nome: "Convés do Santa Ifigênia",
      descricao: "Madeira rangendo, velas cheias de um vento que a água não sente, e a luz do farol de Vel girando na névoa.",
      cenas: ["conves", "tome", "tome-bronze", "lino", "lino-volta", "lino-amarrado", "lino-luta", "leme", "leme-luz", "naufragio", "tome-salvo", "tome-perdido"],
    },
    porao: { nome: "Porão do navio", descricao: "O sino de São Brás preso numa armação de madeira, suando sal, tocando sem ninguém encostar.", cenas: ["porao", "inscricao", "porao-transe"] },
    cabine: { nome: "Cabine do capitão", descricao: "Carta náutica, uma garrafa aberta e a carta lacrada do mestre Valério.", cenas: ["capitao", "capitao-nao", "carta", "ancora"] },
    baia: { nome: "Baía de Vel", descricao: "Água preta e fria. Lá embaixo, um coro de sinos afogados responde ao sino do navio.", cenas: ["mar", "fundo"] },
    pedras: { nome: "Pedras ao pé do farol", descricao: "Rocha molhada e uma escada de ferro presa nela, subindo até a torre.", cenas: ["pedras", "sem-badalo"] },
    lampada: { nome: "Sala da lâmpada", descricao: "O farol é novo. O sino dele pende de uma trave, mudo, esperando o badalo.", cenas: ["torre", "resposta"] },
  },
  personagens: {
    tome: {
      nome: "Tomé",
      descricao: "Aprendiz do mestre fundidor Valério. Magro, mãos queimadas de forja, nunca tinha visto o mar. Leva no colo uma caixa pequena que não larga nem para comer.",
    },
    brandao: {
      nome: "Capitão Brandão",
      descricao: "Capitão do Santa Ifigênia. Quer chegar ao sul antes da tempestade e não acredita em nada que não esteja escrito no diário de bordo.",
    },
    lino: {
      nome: "Lino",
      descricao: "O grumete mais novo do navio. Desde que a costa apareceu, passa as horas olhando para a água.",
    },
    joana: {
      nome: "Joana",
      descricao: "A faroleira de Vel. O farol é novo, e ela também: acendeu a lâmpada pela primeira vez há um mês. Escreve tudo num livro de capa de couro.",
    },
  },
  itens: {
    badalo: {
      nome: "Badalo de bronze",
      descricao: "Novo, pesado, ainda com o brilho da forja. Era para estar pendurado no sino do farol de Vel.",
    },
    carta: {
      nome: "Carta do mestre Valério",
      descricao: "Uma carta lacrada, endereçada ao capitão, com a letra miúda de quem escreve com pressa.",
    },
  },
  cenas: {
    conves: {
      titulo: "O convés",
      mestre: "Peça para cada jogador dizer onde está quando a primeira badalada sobe: proa, porão ou perto do capitão. Dá para dividir o grupo e juntar todos no naufrágio.",
      efeitos: [{ conhece: "tome" }, { conhece: "brandao" }],
      texto:
        "O fim da tarde chega cinza. A costa de Vel aparece e some na névoa, um penhasco escuro com uma luz nova no alto: o farol, aceso, girando devagar. O Santa Ifigênia range e corta a água mansa, mansa demais para o vento que está fazendo.\n\nNa proa, o capitão Brandão xinga a névoa e manda içar mais pano. Encostado no mastro, Tomé, o aprendiz do fundidor, abraça uma caixa de madeira como se ela fosse fugir.\n\n" +
        BADALADA,
      escolhas: [
        { texto: "Perguntar a Tomé o que tem na caixa", ir: "tome" },
        { texto: "Descer ao porão, onde está o sino", ir: "porao" },
        { texto: "Ir até o leme", ir: "leme" },
      ],
    },
    tome: {
      titulo: "O que Tomé carrega",
      texto:
        'Tomé demora a responder. "O sino lá embaixo é da igreja nova de São Brás. O mestre Valério fundiu ele. Fundiu dois, na verdade, no mesmo vazamento: este e o do farol de Vel." Ele aponta a luz no penhasco com o queixo. "O do farol foi entregue sem o badalo. Não ficou pronto a tempo."\n\nEle abre a caixa um palmo. Dentro, embrulhado em lã, brilha um badalo de bronze novo.\n\n"O mestre disse que os dois são irmãos. Que se um toca, o outro tem que responder. Eu achei que era jeito de falar." A badalada sobe do porão de novo. Tomé fecha a caixa com força.',
      escolhas: [
        { texto: "Perguntar por que o sino toca sozinho", ir: "tome-bronze" },
        { texto: "Descer ao porão", ir: "porao" },
        { texto: "Ir avisar o capitão", ir: "capitao" },
      ],
    },
    "tome-bronze": {
      titulo: "Bronze afogado",
      texto:
        'Tomé baixa a voz, como se o navio pudesse ouvir. "O mestre não comprou o bronze. Ele juntou. Sete sinos de navios que afundaram e que o mar devolveu na praia, ao longo de anos. Derreteu tudo junto."\n\nEle olha para a água, cinza e lisa. "Desde que a gente viu o mar, ele está assim. Inquieto. Como quem reconhece o caminho de casa."\n\nLá na proa, Lino, o grumete, está debruçado na amurada, olhando para baixo. Faz tempo que ele não se mexe.',
      escolhas: [
        { texto: "Ir até Lino", ir: "lino" },
        { texto: "Descer ao porão", ir: "porao" },
        { texto: "Ir avisar o capitão", ir: "capitao" },
      ],
    },
    lino: {
      titulo: "Lino",
      efeitos: [{ conhece: "lino" }],
      texto:
        'Lino está de olhos abertos, molhados, e sorri para a água como se alguém lá embaixo tivesse dito o nome dele. Os dedos já soltaram a amurada. O corpo pende para a frente, um pouco mais a cada badalada.\n\n"Estão chamando", ele diz, sem olhar para você. "Lá do fundo. Tem muita gente lá."',
      escolhas: [
        { texto: "Puxá-lo de volta e sacudi-lo", teste: { stat: "presenca", cd: 12, sucesso: "lino-volta", falha: "lino-luta", efeitosFalha: [{ dano: "1d3" }] } },
        { texto: "Amarrá-lo no mastro com uma corda", teste: { stat: "agilidade", cd: 11, sucesso: "lino-amarrado", falha: "lino-luta", efeitosFalha: [{ dano: "1d3" }] } },
      ],
    },
    "lino-volta": {
      titulo: "De volta",
      efeitos: [{ flag: "lino-salvo" }],
      texto:
        'Você o puxa pela gola e grita o nome dele na cara, alto, até ele piscar. Lino olha em volta como quem acorda num lugar estranho e começa a chorar, envergonhado. "Eu ia descer", ele diz. "Eu queria descer."\n\nNo leme, ninguém responde quando você chama. O navio está virando, devagar, para longe da luz do farol.',
      escolhas: [
        { texto: "Correr para o leme", ir: "leme" },
        { texto: "Ir avisar o capitão", ir: "capitao" },
      ],
    },
    "lino-amarrado": {
      titulo: "O nó",
      efeitos: [{ flag: "lino-salvo" }],
      texto:
        "Três voltas de corda e um nó de marinheiro, e Lino fica preso ao mastro, se debatendo de leve, cantarolando junto com o sino. Não é bonito, mas ele não vai cair.\n\nSó então você percebe: o navio está virando, devagar, para longe da luz do farol.",
      escolhas: [
        { texto: "Correr para o leme", ir: "leme" },
        { texto: "Ir avisar o capitão", ir: "capitao" },
      ],
    },
    "lino-luta": {
      titulo: "A força da água",
      texto:
        "Lino se vira com uma força que não é dele e te empurra contra a amurada; a madeira acerta suas costelas e o ar some. Ele se debruça de novo, mais fundo. Você o agarra pelo cinto no último instante e os dois caem no convés, ele esperneando, você sem fôlego.\n\nUm marinheiro corre para segurá-lo. E o navio, você percebe, está virando para longe da luz do farol.",
      escolhas: [
        { texto: "Correr para o leme", ir: "leme" },
        { texto: "Ir avisar o capitão", ir: "capitao" },
      ],
    },
    porao: {
      titulo: "O porão",
      texto:
        "A lanterna balança no gancho e as sombras balançam junto. O sino ocupa o meio do porão, preso por cordas grossas a uma armação de madeira: maior que um homem, escuro, coberto de um suor de sal que não devia estar ali, a três semanas de qualquer chuva.\n\nEle toca de novo. Ninguém encosta nele. O som entra pelos seus pés e sobe pelos ossos, e por um instante você sente vontade de deitar no chão molhado e dormir.\n\nNa borda do sino, uma inscrição em letras miúdas.",
      escolhas: [
        { texto: "Ler a inscrição de perto", teste: { stat: "mente", cd: 11, sucesso: "inscricao", falha: "porao-transe", efeitosFalha: [{ dano: "1d2" }] } },
        { texto: "Subir e avisar o capitão", ir: "capitao" },
        { texto: "Subir e ir até o leme", ir: "leme" },
      ],
    },
    inscricao: {
      titulo: "A inscrição",
      efeitos: [{ flag: "inscricao" }],
      texto:
        'Você passa a mão na borda fria e lê, devagar:\n\n"Fundido por Valério com o bronze de sete sinos que o mar devolveu. Que nunca toque sem que o irmão responda."\n\nEmbaixo, sete nomes de navios, gravados em fila. O último está riscado, com força, como se o próprio mestre tivesse se arrependido de escrevê-lo.\n\nO sino toca na sua mão. Você tira a mão depressa.',
      escolhas: [
        { texto: "Subir e avisar o capitão", ir: "capitao" },
        { texto: "Subir e ir até o leme", ir: "leme" },
      ],
    },
    "porao-transe": {
      titulo: "Sono de sal",
      texto:
        "As letras se embaralham. Quando você percebe, está ajoelhado no chão molhado, a testa encostada no bronze, ouvindo. Lá dentro do som tem vozes, muitas, bem no fundo, todas dizendo a mesma coisa sem palavras: desce.\n\nVocê se arranca de lá com um puxão e bate a cabeça na armação. A dor clareia tudo. Lá em cima, alguém grita.",
      escolhas: [{ texto: "Subir correndo", ir: "leme" }],
    },
    capitao: {
      titulo: "A cabine do capitão",
      texto:
        'O capitão Brandão está debruçado sobre a carta náutica, com uma garrafa aberta ao lado. "Sino?", ele ri, sem graça. "É o casco rangendo. Amanhã cedo a gente passa Vel e em quatro dias estamos no sul."\n\nNa mesa, entre os papéis, uma carta lacrada, endereçada a ele, com a letra miúda de quem escreve com pressa. O lacre está inteiro.',
      escolhas: [
        { texto: "Convencê-lo a ancorar até a névoa passar", teste: { stat: "presenca", cd: 14, sucesso: "ancora", falha: "capitao-nao" } },
        { texto: "Pegar a carta lacrada e abrir", ir: "carta", efeitos: [{ item: "carta" }] },
        { texto: "Deixar o capitão e correr para o leme", ir: "leme" },
      ],
    },
    "capitao-nao": {
      titulo: "Ordens",
      texto:
        '"Volta para o teu posto, marinheiro", Brandão diz, e já não ri. "Quem manda neste navio sou eu, não um sino."\n\nA badalada sobe pelas tábuas, tão forte que a garrafa tilinta na mesa. O capitão finge que não ouviu. A carta lacrada continua ali.',
      escolhas: [
        { texto: "Pegar a carta antes de sair", ir: "carta", efeitos: [{ item: "carta" }] },
        { texto: "Sair para o leme", ir: "leme" },
      ],
    },
    carta: {
      titulo: "A carta do mestre",
      texto:
        'Você quebra o lacre. A letra é do mestre Valério.\n\n"Senhor capitão: o sino que leva é de bronze afogado e lembra o fundo. Perto do mar ele vai querer tocar, e o que ele chama pode atender. Não deixe que toque sem que o irmão responda. O irmão está no farol de Vel e ainda não tem voz: meu aprendiz leva o badalo. Entregue-o à faroleira antes de qualquer outra coisa. Não pare na baía. Não escute."\n\nNa margem, quase apagado, alguém acrescentou: "perdoe-me".',
      escolhas: [
        { texto: "Mostrar a carta ao capitão", ir: "ancora" },
        { texto: "Correr para o leme", ir: "leme" },
      ],
    },
    ancora: {
      titulo: "Âncora",
      texto:
        'Brandão lê, ou escuta, e alguma coisa no rosto dele se desmancha. "Ancorar!", ele berra pela escotilha. "Ancorar, agora!"\n\nA corrente desce com um estrondo. Por um momento, o navio para. E então o sino toca mais alto do que nunca, e a corrente da âncora, esticada, começa a puxar o Santa Ifigênia não para trás, mas para baixo e para a frente, como se a âncora tivesse encontrado lá no fundo uma mão.',
      escolhas: [{ texto: "Correr até Tomé", ir: "naufragio" }],
    },
    leme: {
      titulo: "O leme",
      texto:
        "Rui, o timoneiro, segura o leme com as duas mãos e os olhos vidrados no nada. O navio aponta para longe da luz do farol, direto para onde a névoa é mais escura, e de onde, agora você ouve, vêm as respostas: badaladas afogadas, muitas, debaixo d'água, como um coro de sinos no fundo da baía.\n\nÀ frente, quase escondida, a espuma branca das pedras.",
      escolhas: [
        { texto: "Arrancar o leme das mãos de Rui e virar para a luz", teste: { stat: "forca", cd: 13, sucesso: "leme-luz", falha: "naufragio", efeitosFalha: [{ dano: "1d3" }] } },
        { texto: "Gritar para todos se segurarem", ir: "naufragio" },
      ],
    },
    "leme-luz": {
      titulo: "Contra a corrente",
      efeitos: [{ flag: "luz" }],
      texto:
        "Você empurra Rui para o lado e joga todo o peso no leme. A roda resiste como se alguém do outro lado puxasse também. Devagar, rangendo, a proa volta a apontar para a luz do farol.\n\nPor um instante, parece que vai dar. E então o sino toca no porão, uma vez, enorme, e o casco inteiro estremece contra uma pedra que não estava ali.",
      escolhas: [{ texto: "Correr até Tomé", ir: "naufragio" }],
    },
    naufragio: {
      titulo: "O naufrágio",
      mestre: "Todos chegam aqui, pelo caminho que for. Se mais de um jogador tentar soltar o Tomé, use o maior resultado. Quem já tem o badalo pode ajudar os outros a nadar.",
      texto:
        "O Santa Ifigênia bate. O som é de madeira quebrando por dentro e de gente gritando, e por cima de tudo, o sino, que agora não para mais: badala sem pausa, alegre, como quem chegou.\n\nA água entra pelo porão. O navio adorna. Tomé está caído perto do mastro, com a perna presa debaixo de um barril, a caixa do badalo ainda abraçada contra o peito.",
      escolhas: [
        { texto: "Tirar o barril de cima de Tomé", teste: { stat: "forca", cd: 12, sucesso: "tome-salvo", falha: "tome-perdido" } },
        { texto: "Arrancar a caixa das mãos dele e pular", ir: "mar", efeitos: [{ item: "badalo" }] },
        { texto: "Agarrar um barril e pular", ir: "mar" },
      ],
    },
    "tome-salvo": {
      titulo: "Juntos",
      efeitos: [{ flag: "tome-salvo" }, { item: "badalo" }],
      texto:
        'Você enfia o ombro debaixo do barril e empurra até a perna de Tomé sair. Ele grita de dor, mas está livre. "Leva", ele diz, e põe a caixa nas suas mãos. "Eu nado mal. Você leva. O farol."\n\nVocês dois pulam juntos na água preta.',
      escolhas: [{ texto: "Nadar", ir: "mar" }],
    },
    "tome-perdido": {
      titulo: "O barril não cede",
      efeitos: [{ item: "badalo" }],
      texto:
        'O barril não se mexe. A água já chega na cintura. Tomé entende antes de você: ele empurra a caixa contra o seu peito com as duas mãos. "Leva. O farol. Leva."\n\nA última coisa que você vê antes de pular é ele, sentado na água, olhando para a luz no penhasco.',
      escolhas: [{ texto: "Pular", ir: "mar" }],
    },
    mar: {
      titulo: "A água",
      texto:
        "A água é tão fria que dói. Embaixo de você, o Santa Ifigênia afunda inteiro, devagar, e o sino desce junto, tocando. Cada badalada puxa. Não as suas pernas: o seu peito, a sua vontade. Seria tão fácil parar de nadar e ir junto, lá para baixo, onde tantas vozes estão esperando.\n\nNo alto do penhasco, a luz do farol gira.",
      escolhas: [
        { texto: "Nadar para as pedras, sem olhar para baixo", teste: { stat: "forca", cd: 12, sucesso: "pedras", falha: "pedras", efeitosFalha: [{ dano: "1d4" }] } },
        { texto: "Tampar os ouvidos com a mente e contar as braçadas", teste: { stat: "mente", cd: 12, sucesso: "pedras", falha: "pedras", efeitosFalha: [{ dano: "1d4" }] } },
      ],
    },
    pedras: {
      titulo: "Ao pé do farol",
      mestre: "Se ninguém trouxe o badalo, a Joana mantém a luz acesa (final parcial). Se o grupo quiser mergulhar atrás da caixa, é um teste de Força CD 16 com 1d4 de dano na falha.",
      efeitos: [{ conhece: "joana" }],
      texto:
        'Você se arrasta para as pedras ao pé da torre, cuspindo sal. Uma luz desce aos trancos pela escada de ferro presa na rocha: uma mulher jovem, de capa, com uma lanterna. "Meu Deus", ela diz. "O navio."\n\nÉ Joana, a faroleira. Ela olha para a baía, onde o sino continua tocando debaixo d\'água, e as mãos dela tremem. "Desde que o navio entrou na névoa eu ouço isso. O meu sino lá em cima nem tem badalo para responder."',
      escolhas: [
        // Uma escolha só, e o destino depende do que você trouxe (bifurcação pela condição).
        { texto: "Contar o que aconteceu e mostrar o que você salvou", ir: { se: { item: "badalo" }, entao: "torre", senao: "sem-badalo" } },
      ],
    },
    torre: {
      titulo: "O irmão",
      texto:
        "Joana olha o badalo e depois para o alto da torre. Não pergunta nada. Vocês sobem os degraus de ferro quase correndo, ela na frente com a lanterna, você atrás com o bronze no colo.\n\nNa sala da lâmpada, o sino do farol pende de uma trave, novo, mudo, irmão do outro. O badalo encaixa no gancho como se tivesse sido feito para aquele lugar. Porque foi.",
      escolhas: [{ texto: "Segurar a corda e tocar", ir: "resposta" }],
    },
    resposta: {
      titulo: "A resposta",
      fim: "vitoria",
      texto:
        'O sino do farol toca, claro e seco, um som de terra firme, e ele atravessa a baía inteira.\n\nLá embaixo, no escuro da água, o sino do Santa Ifigênia responde uma vez, mais fraco, como quem reconhece uma voz da família. E se cala.\n\nA névoa se desfaz até o amanhecer. Joana abre o livro do farol e escreve, devagar, com a letra que a bisneta dela vai reconhecer um dia: "O sino do farol tem que responder."\n\nNo bolso da sua camisa, molhado, ainda está um pedaço de papel que você nem lembra de ter pegado: os sete nomes de navios da inscrição, copiados pela mão de Tomé. O último continua riscado.',
    },
    "sem-badalo": {
      titulo: "Sem voz",
      fim: "parcial",
      texto:
        'Joana escuta tudo em silêncio. Depois sobe sozinha e mantém a lâmpada acesa até o amanhecer, e a névoa recua até onde a luz alcança. Mas o sino afundado continua tocando, a noite inteira, paciente.\n\nAntes de você ir embora de Vel, ela mostra o livro do farol. Na primeira página, escrita naquela noite: "Nunca deixar a luz apagar. E um dia, o sino do farol vai ter que responder."',
    },
    fundo: {
      titulo: "O fundo",
      fim: "derrota",
      texto:
        "As suas braçadas ficam lentas. A água deixa de ser fria. Lá embaixo, o sino toca, e desta vez você entende o que as vozes dizem, e não tem mais medo.\n\nNa manhã seguinte, Joana encontra na praia um gorro de marinheiro e a caixa vazia de um badalo. Naquela noite, debaixo da baía, o sino do Santa Ifigênia tem uma voz a mais.",
    },
  },
};

/** A história com as ilustrações encaixadas (cenas, capa, itens e personagens). */
export const santaIfigenia: Adventure = {
  ...texto,
  capa: ARTE.capa,
  cenas: Object.fromEntries(Object.entries(texto.cenas).map(([k, c]) => [k, ARTE[k] ? { ...c, arte: ARTE[k] } : c])),
  itens: Object.fromEntries(Object.entries(texto.itens).map(([k, i]) => [k, typeof i === "string" ? i : { ...i, arte: ARTE[`item-${k}`] }])),
  personagens: Object.fromEntries(Object.entries(texto.personagens ?? {}).map(([k, n]) => [k, { ...n, arte: ARTE[`npc-${k}`] }])),
};
