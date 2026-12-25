import { useEffect } from "react";

import {
  playWicketSound,
  unlockWicketSound,
} from "../lib/wicketSound";

export function useWicketSound() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let lastTag = "";
    let ringTimer: number | undefined;

    function unlockAudio() {
      void unlockWicketSound();
    }

    function handleMessage(event: MessageEvent) {
      if (event.data?.type !== "WICKET_PUSH") {
        return;
      }

      const tag = event.data.tag;

      if (tag && tag === lastTag) {
        event.ports[0]?.postMessage(true);
        return;
      }

      lastTag = tag;

      const played = playWicketSound();

      event.ports[0]?.postMessage(played);

      const bell = document.querySelector(".mc-bell-btn");

      if (bell) {
        bell.classList.remove("wicket-ringing");

        // Restart animation for a new wicket.
        void bell.getBoundingClientRect();

        bell.classList.add("wicket-ringing");

        window.clearTimeout(ringTimer);

        ringTimer = window.setTimeout(() => {
          bell.classList.remove("wicket-ringing");
        }, 850);
      }
    }

    window.addEventListener("pointerdown", unlockAudio, {
      once: true,
    });

    window.addEventListener("keydown", unlockAudio, {
      once: true,
    });

    navigator.serviceWorker.addEventListener(
      "message",
      handleMessage
    );

    return () => {
      window.clearTimeout(ringTimer);

      window.removeEventListener(
        "pointerdown",
        unlockAudio
      );

      window.removeEventListener(
        "keydown",
        unlockAudio
      );

      navigator.serviceWorker.removeEventListener(
        "message",
        handleMessage
      );
    };
  }, []);
}