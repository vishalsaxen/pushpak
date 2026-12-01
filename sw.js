// Pushpak service worker: shows trip alerts as phone notifications and opens the app when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => /\/(parent|admin)\.html/.test(w.url));
      if (open) return open.focus();
      return self.clients.openWindow("./");
    }),
  );
});
