import type { Metadata } from "next";
import { LabMesa } from "@/components/lab/mesa/LabMesa";
import { labParams } from "./params";

export const metadata: Metadata = { title: "Laboratório da Mesa", robots: { index: false, follow: false } };

// Protótipo da Mesa 1.0: dois modelos de tela com dados de exemplo (nada vai ao banco).
export default async function LabMesaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <LabMesa params={labParams(await searchParams)} />;
}
