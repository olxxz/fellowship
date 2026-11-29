"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** Data e hora no fuso de quem vê ("hoje às 20:00", "sáb., 14/12 às 19:30"). No servidor sai vazio. */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(noop, () => format(iso), () => "");
  return <time dateTime={iso}>{text}</time>;
}

function format(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86400000);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `hoje às ${time}`;
  if (diff === 1) return `amanhã às ${time}`;
  if (diff > 1 && diff < 7) return `${d.toLocaleDateString("pt-BR", { weekday: "long" })} às ${time}`;
  return `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })} às ${time}`;
}
