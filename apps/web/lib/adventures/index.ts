import type { Adventure } from "@fellowship/core";
import { farol } from "./farol";
import { santaIfigenia } from "./santa-ifigenia";

/** Aventuras da vitrine. Por enquanto, as nossas de teste; depois, as publicadas pela comunidade. */
export const adventures: Adventure[] = [santaIfigenia, farol];
export const adventureById = (id: string) => adventures.find((a) => a.id === id);
