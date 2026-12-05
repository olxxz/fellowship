// Pontos de partida para um modelo novo. Todos são árvores comuns: depois de escolhidos, dá para mudar tudo.
import { defaultDndConfig, defaultHbConfig } from "../template";
import { dndTemplate, DEFAULT_BODY, homebrewTemplate } from "./convert";
import type { SheetTemplate } from "./model";

export interface Preset {
  id: string;
  nome: string;
  descricao: string;
  make: () => SheetTemplate;
}

export const PRESETS: Preset[] = [
  {
    id: "zero",
    nome: "Do zero",
    descricao: "Ficha vazia: você cria tudo, até a vida. Para um sistema seu ou um que o app ainda não tem.",
    make: () => ({ versao: 3, raiz: [], slots: [], moedas: [] }),
  },
  {
    id: "simples",
    nome: "Simples",
    descricao: "Para começar rápido: conceito, nível, vida, estresse, três atributos, inventário e notas.",
    make: () => ({
      versao: 3,
      slots: DEFAULT_BODY(),
      moedas: [{ id: "moeda", nome: "Moedas", sigla: "M", valor: 1 }],
      raiz: [
        {
          tipo: "grupo",
          id: "personagem",
          label: "Personagem",
          colunas: 3,
          filhos: [
            { tipo: "texto", id: "conceito", key: "conceito", label: "Conceito", largura: 2 },
            { tipo: "numero", id: "nivel", key: "nivel", label: "Nível", padrao: 1, min: "1" },
          ],
        },
        {
          tipo: "grupo",
          id: "recursos",
          label: "Recursos",
          colunas: 2,
          filhos: [
            { tipo: "recurso", id: "vida", key: "vida", label: "Vida", cor: "#e5534b", max: "10 + {corpo} * 2", aparencia: { tipo: "barra" } },
            { tipo: "trilha", id: "estresse", key: "estresse", label: "Estresse", max: "5", cor: "#e08a2c", aparencia: { tipo: "icones", icone: { nome: "fogo" } } },
          ],
        },
        {
          tipo: "grupo",
          id: "atributos",
          label: "Atributos",
          colunas: 3,
          filhos: ["Corpo", "Mente", "Espírito"].map((nome) => ({ tipo: "atributo" as const, id: nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), key: nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), label: nome, padrao: 1, teste: "1d20 + {total}" })),
        },
        { tipo: "inventario", id: "inventario", label: "Inventário" },
        { tipo: "notas", id: "notas", label: "Notas" },
      ],
    }),
  },
  {
    id: "homebrew",
    nome: "Homebrew do grupo",
    descricao: "HP, SP e XP (que sobe o nível), atributos físicos e mentais, habilidades com nível, corpo e armas.",
    make: () => homebrewTemplate(defaultHbConfig()),
  },
  {
    id: "dnd",
    nome: "D&D 5e (2024)",
    descricao: "Seis atributos com modificador, proficiência pelo nível, salvaguardas, 18 perícias, magias e moedas.",
    make: () => dndTemplate(defaultDndConfig()),
  },
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);
