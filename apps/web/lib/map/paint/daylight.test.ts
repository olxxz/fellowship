import { describe, expect, it } from "vitest";
import { dayLight, formatHour } from "./daylight";

describe("dayLight", () => {
  it("meio-dia: luz branca, sol a pino, sombra curta", () => {
    const d = dayLight(12);
    expect(d.ambient).toEqual([1, 1, 1]);
    expect(d.elevation).toBeCloseTo(1);
    expect(d.sun[1]).toBeCloseTo(-1);
    expect(d.shadowLength).toBeCloseTo(0.6);
    expect(d.label).toBe("Meio-dia");
  });

  it("de manhã o sol vem da direita; à tarde, da esquerda; a sombra é mais comprida", () => {
    const m = dayLight(7.5);
    const t = dayLight(16.5);
    expect(m.sun[0]).toBeGreaterThan(0.5);
    expect(t.sun[0]).toBeLessThan(-0.5);
    expect(m.shadowLength).toBeGreaterThan(dayLight(12).shadowLength + 0.8);
  });

  it("entardecer amarelado; de noite azulado, escuro e sem sombra", () => {
    const e = dayLight(17.3);
    expect(e.ambient[0]).toBeGreaterThan(e.ambient[2] + 0.3);
    const n = dayLight(23);
    expect(n.shadowStrength).toBe(0);
    expect(n.ambient[2]).toBeGreaterThan(n.ambient[0]);
    expect(Math.max(...n.ambient)).toBeLessThan(0.45);
    expect(n.label).toBe("Noite");
  });

  it("formata a hora", () => {
    expect(formatHour(14.5)).toBe("14:30");
    expect(formatHour(6)).toBe("06:00");
  });
});
