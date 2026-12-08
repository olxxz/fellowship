import type { Metadata } from "next";
import { ChatWindow } from "@/components/lab/mesa/ChatWindow";
import { labParams } from "../params";

export const metadata: Metadata = { title: "Chat · Laboratório da Mesa", robots: { index: false, follow: false } };

export default async function LabChatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = labParams(await searchParams);
  return <ChatWindow role={p.role} me={p.me} />;
}
