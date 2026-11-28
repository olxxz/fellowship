// Service worker das notificações (Web Push). Mostra o aviso e, ao tocar, abre a conversa certa.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Fellowship", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Fellowship";
  const options = {
    body: data.body || "",
    icon: "/icon/192",
    badge: "/icon/192",
    tag: data.tag || data.url || undefined,
    renotify: Boolean(data.tag),
    data: { url: data.url || "/inicio" },
  };
  event.waitUntil(
    (async () => {
      // Quem já está com a conversa aberta na tela não precisa do aviso.
      const target = new URL(options.data.url, self.location.origin).pathname;
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const watching = list.some((c) => c.visibilityState === "visible" && new URL(c.url).pathname === target);
      if (!watching) return self.registration.showNotification(title, options);
      // O Safari (iPhone) exige mostrar algo a cada push, senão cancela a inscrição: mostra e fecha na hora.
      if (/iPhone|iPad|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Android/.test(self.navigator.userAgent)) {
        await self.registration.showNotification(title, { ...options, silent: true });
        const shown = await self.registration.getNotifications({ tag: options.tag });
        shown.forEach((n) => n.close());
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/inicio", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
