self.addEventListener("push", (event) => {
  if (!event.data) return;

  event.waitUntil(handlePush(event));
});

async function handlePush(event) {
  let data;

  try {
    data = event.data.json();
  } catch {
    data = {
      title: "Krikbuzz Live",
      body: "You have a new match update.",
      tag: "match-update",
      url: "/match",
    };
  }

  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  const activeWindow = windows.find(
    (client) =>
      client.focused &&
      client.visibilityState === "visible"
  );

  let customSoundPlayed = false;

  // Ask only one focused tab to play the custom sound.

  if (activeWindow) {
    customSoundPlayed = await new Promise((resolve) => {
      const channel = new MessageChannel();

      const timeout = setTimeout(() => {
        channel.port1.close();
        resolve(false);
      }, 800);

      channel.port1.onmessage = (message) => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(message.data === true);
      };

      activeWindow.postMessage(
        {
          type: "WICKET_PUSH",
          tag: data.tag,
        },
        [channel.port2]
      );
    });
  }

  const options = {
    body: data.body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: data.tag,
    data: {
      url: "/match",
    },
  };

  if (customSoundPlayed) {
    options.silent = true;
  } else {
    options.vibrate = [200, 100, 250];
  }

  await self.registration.showNotification(
    data.title || "Krikbuzz Live",
    options
  );
}

// Open the match centre when the user clicks a notification.

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  event.waitUntil(openMatchCentre());
});

async function openMatchCentre() {
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  const matchWindow = windows.find(
    (client) => new URL(client.url).pathname === "/match"
  );

  if (matchWindow) {
    return matchWindow.focus();
  }

  return self.clients.openWindow("/match");
}