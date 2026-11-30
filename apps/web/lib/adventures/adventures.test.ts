import { validateAdventure } from "@fellowship/core";
import { describe, expect, it } from "vitest";
import { externalsFor } from "./chapters";
import { adventures } from "./index";

describe("aventuras da vitrine", () => {
  // Capítulos podem perguntar por marcas e itens dados em capítulos anteriores.
  for (const a of adventures) it(`${a.titulo} não tem furos`, () => expect(validateAdventure(a, { externos: externalsFor(a) })).toEqual([]));
});
