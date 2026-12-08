declare module "@3d-dice/dice-box-threejs";

// Dados em Babylon.js (só no laboratório de dados, para comparar). A biblioteca não traz tipos.
declare module "@3d-dice/dice-box" {
  interface DiceBoxConfig {
    /** Seletor do elemento onde o canvas entra. */
    container: string;
    assetPath: string;
    theme?: string;
    themeColor?: string;
    scale?: number;
    offscreen?: boolean;
    enableShadows?: boolean;
    /** Física (padrões da biblioteca entre parênteses): gravidade (1), amortecimento (0,5 e 0,4), força do arremesso (5), giro (6). */
    gravity?: number;
    mass?: number;
    friction?: number;
    restitution?: number;
    linearDamping?: number;
    angularDamping?: number;
    throwForce?: number;
    spinForce?: number;
    startingHeight?: number;
    settleTimeout?: number;
    /** Temas para carregar já no início. */
    preloadThemes?: string[];
  }
  export default class DiceBox {
    constructor(config: DiceBoxConfig);
    init(): Promise<unknown>;
    roll(notation: string | string[], options?: { theme?: string; themeColor?: string }): Promise<unknown>;
    clear(): void;
    loadTheme(name: string): Promise<unknown>;
    onRollComplete?: (results: unknown) => void;
  }
}
