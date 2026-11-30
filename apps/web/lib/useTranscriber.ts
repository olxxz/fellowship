"use client";

import { toast } from "@fellowship/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

/**
 * Transcrição de teste: o reconhecimento de voz do próprio navegador (Chrome/Edge) escuta o seu microfone e cada
 * frase pronta vai para a sessão aberta, com o seu nome e o horário. Sem custo; a qualidade é a do navegador.
 */
export function useTranscriber(campaignId: string) {
  const [on, setOn] = useState(false);
  const [last, setLast] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);

  const stop = useCallback(() => {
    wanted.current = false;
    rec.current?.stop();
    setOn(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition;
    if (!Ctor) return void toast.error("Este navegador não transcreve.", "Use o Chrome ou o Edge para o teste.");
    const r = new Ctor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const text = res[0].transcript.trim();
        if (!text) continue;
        if (res.isFinal) {
          setLast(text);
          void getBrowserClient().rpc("add_transcript_line", { p_campaign: campaignId, p_text: text });
        } else setLast(`${text}…`);
      }
    };
    // O navegador para sozinho depois de um silêncio: recomeça enquanto estiver ligado.
    r.onend = () => {
      if (wanted.current) setTimeout(() => wanted.current && r.start(), 250);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        toast.error("Sem permissão para o microfone.");
        stop();
      }
    };
    rec.current = r;
    wanted.current = true;
    r.start();
    setOn(true);
    toast.success("Transcrevendo a sua voz", "Cada frase vai para a sessão. Teste sem custo (reconhecimento do navegador).");
  }, [campaignId, stop]);

  useEffect(() => () => stop(), [stop]);
  return { on, last, start, stop };
}
