"use client";

import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";
import { getBrowserClient } from "./client";

/**
 * Canais de tópico fixo (presença, transmissões do mapa) que precisam ser o mesmo
 * entre as telas, então não levam sufixo aleatório.
 *
 * O supabase-js devolve o canal que já existe para o mesmo tópico, e só o tira da
 * lista quando a saída termina. Reabrir logo depois de fechar (troca de cena, de
 * mestre, remontagem) pegava o canal moribundo, já inscrito, e `.on(...)` estourava
 * com "cannot add callbacks after subscribe()". Aqui a reabertura espera a saída.
 */
const leaving = new Map<string, Promise<unknown>>();

/** Abre um canal de tópico fixo, com o token da sessão, depois que a saída anterior do mesmo tópico terminou. */
export async function joinRealtime(topic: string, options?: RealtimeChannelOptions): Promise<RealtimeChannel> {
  const supabase = getBrowserClient();
  const full = `realtime:${topic}`;
  for (let pending = leaving.get(full); pending; pending = leaving.get(full)) await pending;
  const { data } = await supabase.auth.getSession();
  if (data.session) await supabase.realtime.setAuth(data.session.access_token);
  // Ainda vivo no cliente (outra parte da tela abriu e não fechou): não reaproveitar um canal já inscrito.
  const stale = supabase.getChannels().find((c) => c.topic === full);
  if (stale) await leaveRealtime(stale);
  return supabase.channel(topic, options);
}

/** Sai do canal; quem reabrir o mesmo tópico com `joinRealtime` espera esta saída. */
export function leaveRealtime(channel: RealtimeChannel): Promise<unknown> {
  const topic = channel.topic;
  const realtime = getBrowserClient().realtime;
  const done = realtime
    .removeChannel(channel)
    .catch(() => "error")
    .finally(() => {
      // Sem resposta do servidor (tempo esgotado, erro), o cliente deixa o canal na lista: tira à mão.
      if (realtime.channels.includes(channel)) {
        channel.teardown();
        realtime.channels = realtime.channels.filter((c) => c !== channel);
      }
      if (leaving.get(topic) === done) leaving.delete(topic);
    });
  leaving.set(topic, done);
  return done;
}
