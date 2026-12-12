// Tipos do banco. Por enquanto escritos à mão a partir de supabase/migrations;
// depois, gerados com `supabase gen types typescript`.

export interface Profile {
  id: string;
  display_name: string;
  /** Nick único (@usuario): 3 a 20 caracteres a-z, 0-9, ponto e sublinhado. */
  username: string;
  avatar_url: string | null;
  /** Banner do perfil (imagem pública no bucket "perfis"). */
  banner_url?: string | null;
  /** Cor livre em hex (#rrggbb). */
  color: string;
  bio: string | null;
  /** Já passou pelas boas-vindas (escolheu o nick). */
  onboarded?: boolean;
}

/** Relação entre a conta logada e outra pessoa. */
export type FriendshipState = "voce" | "amigos" | "enviado" | "recebido" | "nenhuma";

/** Cartão público de alguém, achado pelo nick (find_profile). */
export interface ProfileCard extends Profile {
  friendship: FriendshipState;
}

export interface Friendship {
  user_a: string;
  user_b: string;
  requested_by: string;
  status: "pendente" | "aceita";
  created_at: string;
}

/** Arquivo anexado a uma mensagem (caminho no bucket privado "anexos"). */
export interface Attachment {
  path: string;
  name: string;
  size: number;
  mime: string;
  width?: number;
  height?: number;
}

export interface DirectMessage {
  id: string;
  user_a: string;
  user_b: string;
  author_id: string;
  content: string;
  created_at: string;
  kind?: "texto" | "figurinha";
  edited_at?: string | null;
  reply_to?: string | null;
  attachments?: Attachment[];
}

/** Cenário público listado em Explorar. */
export interface PublicSpace {
  id: string;
  name: string;
  short: string;
  description: string | null;
  color: string;
  icon_url: string | null;
  banner_url: string | null;
  member_count: number;
  is_member: boolean;
}

export interface Space {
  id: string;
  kind: "cenario" | "comunidade";
  name: string;
  short: string;
  description: string | null;
  /** Cor livre em hex (#rrggbb). */
  color: string;
  owner_id: string;
  /** Público: aparece em Explorar e qualquer conta entra sem convite. */
  is_public: boolean;
  icon_url?: string | null;
  banner_url?: string | null;
  /** Símbolo no ícone (quando não há imagem), no lugar das iniciais. */
  icon_symbol?: string | null;
}

export interface Role {
  id: string;
  space_id: string;
  name: string;
  color: number | null;
  position: number;
  permissions: number;
  is_default: boolean;
  granted_on_join: boolean;
}

export interface Category {
  id: string;
  space_id: string;
  name: string;
  position: number;
}

export type ChannelKind = "texto" | "anuncios" | "galeria" | "voz" | "voz_dinamica" | "funcional";

export interface Channel {
  id: string;
  space_id: string;
  category_id: string | null;
  kind: ChannelKind;
  name: string;
  topic: string | null;
  icon: string | null;
  position: number;
  /** Canal de uma campanha (só quem joga vê). */
  campaign_id?: string | null;
}

export type CampaignSystem = "homebrew" | "dnd2024" | "blocos";
export type CampaignRole = "mestre" | "jogador" | "espectador";

/** Clima da cena: partículas por cima do mapa ou da imagem (chuva, neve, brasas subindo, névoa passando). */
export type SceneWeather = "nenhum" | "chuva" | "neve" | "brasas" | "nevoa";

export interface Campaign {
  id: string;
  space_id: string;
  name: string;
  description: string | null;
  color: string;
  banner_url: string | null;
  system: CampaignSystem;
  open_to_join: boolean;
  position: number;
  created_by: string | null;
  /** Modelo de ficha próprio escolhido pelo mestre (null = o sistema pronto em `system`). */
  template_id: string | null;
  /** Cena atual da Mesa: nome e imagem de fundo. */
  scene_name: string | null;
  scene_url: string | null;
  /** Clima por cima do palco (Mesa 1.0). Opcional: some até a migração do clima chegar ao banco. */
  scene_weather?: SceneWeather;
  /** Cena do mapa que os jogadores veem (null = sem mapa no palco). */
  map_scene_id: string | null;
  /** Próxima sessão marcada pelo mestre. */
  next_session_at: string | null;
  /** Aventura de onde a campanha veio (o roteiro do mestre é lido dela). */
  adventure_id: string | null;
  /** Dado principal (4, 6, 8, 10, 12, 20 ou 100): crítico, rolagem rápida e iniciativa. */
  default_die: number;
  /** Ficha automática (fórmulas, bônus dos itens, dano das armas) ou anotação livre. */
  sheet_automation?: boolean;
  /** Quando o mestre chamou o grupo ("a sessão está começando"); vale por 3 horas ou até abrir a sessão. */
  calling_at: string | null;
}

/** Cena do mapa: imagem e grade. O mestre vê todas; os jogadores, só a mostrada. */
export interface MapScene {
  id: string;
  campaign_id: string;
  name: string;
  url: string | null;
  /** Lado do quadrado em fração da largura da imagem (null = sem grade). */
  grid_cell: number | null;
  /** Deslocamento da grade em fração do quadrado. */
  grid_x: number;
  grid_y: number;
  grid_show: boolean;
  position: number;
  /** Chão desenhado quando a cena não tem imagem. */
  floor: MapFloor | null;
  /** Cena antiga ainda não convertida (posições 0–1): a largura dela em quadrados. */
  legacy_cols?: number | null;
  /** Névoa de guerra ligada (a cena começa coberta e o mestre revela). */
  fog: boolean;
  /** Quanto vale um quadrado na régua (1,5 m; 5 ft…). */
  square_size: number;
  square_unit: string;
  /** Diagonal: cada passo vale um quadrado, alterna 1 e 2, ou distância real. */
  diagonal: MapDiagonal;
}

export type MapDiagonal = "igual" | "alternada" | "real";

/** Desenho no mapa: traço livre ou área de efeito ([origem, ponta]). Pontos em quadrados. */
export type MapDrawingKind = "traco" | "linha" | "circulo" | "cone" | "quadrado";
export interface MapDrawing {
  id: string;
  campaign_id: string;
  scene_id: string;
  author_id: string | null;
  kind: MapDrawingKind;
  points: Array<[number, number]>;
  color: string;
  /** Em quadrados: espessura do traço ou largura da área em linha. */
  width: number;
  /** Só o mestre vê. */
  mestre: boolean;
  created_at: string;
}

/** Pincelada da névoa, em ordem: a cena começa coberta; cada uma revela ou esconde. */
export interface MapFogOp {
  id: number;
  campaign_id: string;
  scene_id: string;
  mode: "revelar" | "esconder";
  shape: "pincel" | "retangulo" | "tudo";
  points: Array<[number, number]>;
  /** Pincel: raio em quadrados. */
  radius: number;
}

/** Quanto da vida do token os jogadores veem (null = automático: personagem de jogador, números; o resto, só o mestre). */
export type TokenHpVisibility = "mestre" | "estado" | "barra" | "numeros";

/** A vida que chega a quem não é mestre, já filtrada pelo banco. Estado: 0 ileso, 1 ferido, 2 muito ferido, 3 caído. */
export type TokenHpPublic = { estado: 0 | 1 | 2 | 3 } | { pct: number; atual?: number; max?: number };

/** Parede, objeto que bloqueia a visão ou porta de uma cena (em quadrados). Vêm da importação de mapas. */
export interface MapWall {
  id: string;
  campaign_id: string;
  scene_id: string;
  kind: "parede" | "objeto" | "porta";
  points: Array<[number, number]>;
  /** Só portas: aberta deixa ver e passar. */
  aberta: boolean;
}

/** Luz de uma cena (em quadrados). */
export interface MapLight {
  id: string;
  campaign_id: string;
  scene_id: string;
  x: number;
  y: number;
  raio: number;
  cor: string;
  intensidade: number;
}

export type MapFloor = "grama" | "terra" | "pedra" | "madeira" | "lajota" | "areia" | "neve" | "agua" | "masmorra";

/** Notas e vida de uma ficha (só o mestre). */
export interface MapTokenNotes {
  token_id: string;
  campaign_id: string;
  notes: string;
  hp: number | null;
  hp_max: number | null;
}

/** Ficha salva na biblioteca da campanha (só o mestre). */
export interface TokenPreset {
  id: string;
  campaign_id: string;
  label: string;
  kind: "ficha" | "objeto";
  color: string;
  image_url: string | null;
  size: number;
  notes: string;
  hp_max: number | null;
  icon: string | null;
  fill: string | null;
  icon_color: string | null;
  icon_fill: boolean;
  border: "none" | "fill" | null;
}

/** Ficha no mapa da Mesa; posição relativa ao mapa (0 a 1). */
export interface MapToken {
  id: string;
  campaign_id: string;
  scene_id: string;
  character_id: string | null;
  label: string;
  color: string;
  /** ficha: redonda, com borda; objeto: imagem sem borda, abaixo das fichas; mapa: imagem de fundo (peça do mapa). */
  kind: "ficha" | "objeto" | "mapa";
  /** Imagem de mapa: largura e altura em quadrados (altura null = pela proporção da imagem). x/y = canto superior esquerdo. */
  w?: number | null;
  h?: number | null;
  image_url: string | null;
  /** Em quadrados (1 = 1×1). */
  size: number;
  /** Escondida dos jogadores (o mestre vê translúcida). */
  hidden: boolean;
  /** Ícone (nome do conjunto de ícones) quando não há imagem. */
  icon: string | null;
  /** Giro em graus (objetos). */
  rotation: number;
  /** Fundo: hex, "none" (sem fundo) ou null (automático, a partir da cor). */
  fill: string | null;
  /** Cor do símbolo (null = automática). */
  icon_color: string | null;
  /** Símbolo cheio (true) ou só contorno. */
  icon_fill: boolean;
  /** Borda: null = na cor escolhida, "none" = sem borda, "fill" = igual ao fundo. */
  border: "none" | "fill" | null;
  x: number;
  y: number;
  vida_visivel: TokenHpVisibility | null;
  /** O que os jogadores veem da vida (o mestre lê as notas). */
  vida: TokenHpPublic | null;
  /** Condições (caído, envenenado…): do personagem, se o token for de um; senão, do token. */
  condicoes: string[];
}

export interface CampaignSession {
  id: string;
  campaign_id: string;
  number: number;
  title: string | null;
  started_at: string;
  ended_at: string | null;
}

/** Modelo de ficha: parte de um sistema e muda atributos, perícias e seções. */
export interface CustomSheetTemplate {
  id: string;
  owner_id: string;
  name: string;
  base: CampaignSystem;
  config: Record<string, unknown>;
  updated_at: string;
}

export interface CampaignMember {
  campaign_id: string;
  user_id: string;
  role: CampaignRole;
}

export type SheetTemplate = CampaignSystem;

export interface Character {
  id: string;
  campaign_id: string;
  owner_id: string | null;
  kind: "pc" | "npc";
  name: string;
  portrait_url: string | null;
  color: string;
  template: SheetTemplate;
  sheet: Record<string, unknown>;
  revealed: boolean;
  updated_at: string;
  /** Personagem de outro jogador: só o rosto (a ficha não vem do servidor). */
  sheetHidden?: boolean;
  /** Nº único no Cenário (como na Pokédex), o mesmo espaço de números do compêndio. */
  number?: number | null;
  /** Vida lida da ficha (gravada junto com ela); vai para os tokens do personagem. */
  vida_atual?: number | null;
  vida_max?: number | null;
  /** Condições do personagem (aparecem nos tokens dele e na ficha). */
  condicoes?: string[];
}

/** Conteúdo de uma mensagem de rolagem (JSON em messages.content, gravado pelo servidor). */
export interface RollPayload {
  formula: string;
  label?: string;
  total: number;
  modifier: number;
  dice: Array<{ value: number; sides: number; discarded?: boolean; exploded?: boolean; success?: boolean }>;
  /** Contagem de sucessos (5d10>=8): quantos passaram. */
  successes?: number;
  critical?: { kind: "success" | "failure"; label: string };
  /** Faixa da ficha em que o total caiu ("Sim, mas…"), escolhida no servidor a partir do total. */
  faixa?: { nome: string; cor?: string };
  character?: { id: string; name: string; color: string; portrait_url: string | null };
}

export interface Message {
  id: string;
  space_id: string;
  channel_id: string;
  author_id: string;
  scope: "ingame" | "outgame";
  kind: "texto" | "rolagem" | "sistema" | "figurinha";
  content: string;
  created_at: string;
  edited_at?: string | null;
  reply_to?: string | null;
  mentions?: string[];
  attachments?: Attachment[];
}

export interface Reaction {
  message_id: string;
  user_id: string;
  emoji: string;
}

/** Figurinha do Cenário (imagem pública no bucket "cenarios"). */
/** Emoji próprio do Cenário: `:name:` no chat vira a imagem. */
export interface SpaceEmoji {
  id: string;
  space_id: string;
  name: string;
  url: string;
}

export interface Sticker {
  id: string;
  space_id: string;
  name: string;
  url: string;
}

export type ChannelTemplate = "padrao" | "vazio";

export interface Invite {
  code: string;
  space_id: string;
  created_by: string;
  max_uses: number | null;
  uses: number;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export type InviteStatus = "valido" | "expirado" | "esgotado" | "revogado";

export interface InvitePreview {
  space_id: string;
  name: string;
  short: string;
  description: string | null;
  color: string;
  icon_url: string | null;
  banner_url: string | null;
  member_count: number;
  inviter: string;
  status: InviteStatus;
  already_member: boolean;
}

/** Tipos de entrada do compêndio. */
export type CompendiumKind = "personagem" | "criatura" | "item" | "arma" | "armadura" | "magia" | "habilidade" | "pericia" | "vantagem" | "local" | "faccao" | "grupo" | "nota" | "documento" | "mapa";

/** Entrada do compêndio (num Cenário ou num pacote). `number` é o nº único no Cenário (ou no pacote). */
export interface CompendiumEntry {
  id: string;
  space_id: string | null;
  pack_id: string | null;
  number: number;
  kind: CompendiumKind;
  name: string;
  summary: string;
  body: string;
  image_url: string | null;
  image_credit: string | null;
  icon: string | null;
  color: string;
  data: Record<string, unknown>;
  tags: string[];
  revealed: boolean;
  /** Campanhas que usam esta entrada (o compêndio da campanha é um recorte do Cenário). */
  campaign_ids?: string[];
  /** Pacote de onde veio (importado). */
  source_pack_id?: string | null;
  created_at: string;
  updated_at: string;
}

/** Pacote de entradas (da conta ou oficial, sem dono). */
export interface Pack {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  cover_url: string | null;
  icon: string | null;
  color: string;
  is_public: boolean;
}
