import { useEffect, useState } from "react";
import { API_BASE } from "../lib/api";

import {
  playWicketSound,
  unlockWicketSound,
} from "../lib/wicketSound";

function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat(
    (4 - (base64String.length % 4)) % 4
  );

  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const rawData = window.atob(base64);

  const output = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }

  return output;
}

async function getRegistration() {
  const registration =
    await navigator.serviceWorker.getRegistration();

  if (!registration) {
    throw new Error(
      "Service worker unavailable. Open the production PWA."
    );
  }

  if (registration.active) {
    return registration;
  }

  return Promise.race([
    navigator.serviceWorker.ready,

    new Promise<never>((_, reject) => {
      window.setTimeout(() => {
        reject(
          new Error("Service worker is still installing.")
        );
      }, 10000);
    }),
  ]);
}

export function usePushNotifications(
  token: string | null
) {
  const [enabled, setEnabled] = useState(false);

  const [loading, setLoading] = useState(false);

  const [message, setMessage] = useState("");

  const [error, setError] = useState("");

  const supported =
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  async function request(
    path: string,
    body: unknown
  ) {
    if (!token) {
      throw new Error("Please log in first.");
    }

    const response = await fetch(
      `${API_BASE}/api/push/${path}`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },

        body: JSON.stringify(body),
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.error || "Notification request failed."
      );
    }

    return data;
  }

  // Restore the existing subscription state.

  useEffect(() => {
    let cancelled = false;

    setEnabled(false);

    if (!supported || !token) return;

    async function checkSubscription() {
      try {
        const registration = await getRegistration();

        const subscription =
          await registration.pushManager.getSubscription();

        if (!subscription || cancelled) return;

        const response = await fetch(
          `${API_BASE}/api/push/status`,
          {
            method: "POST",

            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },

            body: JSON.stringify({
              endpoint: subscription.endpoint,
            }),
          }
        );

        if (!response.ok) return;

        const data = await response.json();

        if (!cancelled) {
          setEnabled(Boolean(data.enabled));
        }
      } catch {
        // A new visitor may not have a service worker yet.
      }
    }

    void checkSubscription();

    return () => {
      cancelled = true;
    };
  }, [supported, token]);

  // Enable notifications.

  async function enableNotifications() {
    if (!supported) {
      setError("Push notifications are unsupported.");
      return;
    }

    if (!token) {
      setError("Log in to enable wicket alerts.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      setMessage("");

      // Start audio initialization during the user's click.

      const audioReady = unlockWicketSound();

      const permission =
        await Notification.requestPermission();

      if (permission !== "granted") {
        throw new Error(
          "Allow notifications in your browser settings."
        );
      }

      const registration = await getRegistration();

      const keyResponse = await fetch(
        `${API_BASE}/api/push/public-key`
      );

      if (!keyResponse.ok) {
        throw new Error("Push service unavailable.");
      }

      const { publicKey } = await keyResponse.json();

      let subscription =
        await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription =
          await registration.pushManager.subscribe({
            userVisibleOnly: true,

            applicationServerKey:
              urlBase64ToUint8Array(publicKey),
          });
      }

      await request("subscribe", subscription.toJSON());

      setEnabled(true);

      if (await audioReady) {
        playWicketSound();
      }

      setMessage("Wicket alerts enabled!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to enable notifications."
      );
    } finally {
      setLoading(false);
    }
  }

  // Disable notifications.

  async function disableNotifications() {
    try {
      setLoading(true);
      setError("");
      setMessage("");

      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      if (subscription) {
        await request("unsubscribe", {
          endpoint: subscription.endpoint,
        });

        await subscription.unsubscribe();
      }

      setEnabled(false);

      setMessage("Wicket alerts disabled.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to disable notifications."
      );
    } finally {
      setLoading(false);
    }
  }

  // Send a real test push through the server.

  async function testNotification() {
    try {
      setLoading(true);
      setError("");
      setMessage("");

      await unlockWicketSound();

      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      if (!subscription) {
        throw new Error("Enable notifications first.");
      }

      await request("test", {
        endpoint: subscription.endpoint,
      });

      setMessage("Test notification sent!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Test notification failed."
      );
    } finally {
      setLoading(false);
    }
  }

  return {
    supported,
    enabled,
    loading,
    message,
    error,
    enableNotifications,
    disableNotifications,
    testNotification,
  };
}