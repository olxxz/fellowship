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
    gravity?: number;
    enableShadows?: boolean;
  }
  export default class DiceBox {
    constructor(config: DiceBoxConfig);
    init(): Promise<unknown>;
    roll(notation: string | string[], options?: { themeColor?: string }): Promise<unknown>;
    clear(): void;
    onRollComplete?: (results: unknown) => void;
  }
}
