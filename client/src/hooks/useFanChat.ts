import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  ChatMessage,
  ChatListener,
} from "../types";

type Props = {
  matchId: string;
  apiUrl: string;
  token: string | null;
  reconnectKey: number;
  subscribe: (
    listener: ChatListener
  ) => () => void;
  onAuthExpired?: () => void;
};

export function useFanChat({
  matchId,
  apiUrl,
  token,
  reconnectKey,
  subscribe,
  onAuthExpired,
}: Props) {
  const [messages, setMessages] = useState<
    ChatMessage[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [error, setError] = useState<
    string | null
  >(null);

  const [cooldown, setCooldown] = useState(0);

  const [historyError, setHistoryError] =
    useState(false);

  const [retryKey, setRetryKey] = useState(0);

  const sendingRef = useRef(false);
  const removedIds = useRef(new Set<number>());
  const lastMessageIdRef = useRef(0);
  const historyGenRef = useRef(0);

  const baseUrl =
    `${apiUrl.replace(/\/+$/, "")}/api/matches/` +
    `${encodeURIComponent(matchId)}/chat`;

  const addMessages = useCallback(
    (incoming: ChatMessage[]) => {
      setMessages((previous) => {
        const unique = new Map<number, ChatMessage>();

        for (const message of previous) {
          unique.set(message.id, message);
        }

        for (const message of incoming) {
          if (!removedIds.current.has(message.id)) {
            unique.set(message.id, message);
          }
        }

        const next = Array.from(unique.values())
          .sort((a, b) => a.id - b.id)
          .slice(-200);
        if (next.length > 0) {
          lastMessageIdRef.current = Math.max(
            lastMessageIdRef.current,
            next[next.length - 1].id
          );
        }
        return next;
      });
    },
    []
  );

  // Reset when switching matches
  useEffect(() => {
    setMessages([]);
    setError(null);
    setLoading(true);
    removedIds.current.clear();
    lastMessageIdRef.current = 0;
    historyGenRef.current += 1;
  }, [matchId]);

  // Receive live chat events
  useEffect(() => {
    return subscribe((event) => {
      if (event.type === "chat") {
        addMessages([event.message]);
      }

      if (event.type === "chat_removed") {
        removedIds.current.add(event.id);

        setMessages((previous) =>
          previous.filter(
            (message) => message.id !== event.id
          )
        );
      }
    });
  }, [subscribe, addMessages]);

  // Load latest history and refresh on reconnect
  useEffect(() => {
    const controller = new AbortController();
    const gen = ++historyGenRef.current;

    async function fetchPage(url: string): Promise<ChatMessage[]> {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("History unavailable");
      }

      const data: ChatMessage[] = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("Invalid chat history");
      }
      return data;
    }

    async function loadHistory() {
      setHistoryError(false);

      try {
        let cursor = lastMessageIdRef.current;

        if (cursor > 0) {
          // Catch up missed messages in pages using since cursor
          const collected: ChatMessage[] = [];
          for (let page = 0; page < 10; page++) {
            const batch = await fetchPage(`${baseUrl}?since=${cursor}`);
            if (controller.signal.aborted || gen !== historyGenRef.current) return;
            if (batch.length === 0) break;
            collected.push(...batch);
            cursor = batch[batch.length - 1].id;
            if (batch.length < 50) break;
          }
          if (collected.length > 0) {
            addMessages(collected);
          }
        }

        // Fetch latest 50 to seed initial history & reconcile removed messages
        const latest = await fetchPage(baseUrl);
        if (controller.signal.aborted || gen !== historyGenRef.current) return;

        if (latest.length > 0) {
          const minLatestId = latest[0].id;
          const maxLatestId = latest[latest.length - 1].id;
          const latestIds = new Set(latest.map((m) => m.id));

          setMessages((previous) => {
            const unique = new Map<number, ChatMessage>();
            for (const m of previous) {
              // Reconcile messages within the latest server window
              if (m.id >= minLatestId && m.id <= maxLatestId && !latestIds.has(m.id)) {
                removedIds.current.add(m.id);
                continue;
              }
              unique.set(m.id, m);
            }
            for (const m of latest) {
              if (!removedIds.current.has(m.id)) {
                unique.set(m.id, m);
              }
            }
            const next = Array.from(unique.values())
              .sort((a, b) => a.id - b.id)
              .slice(-200);
            if (next.length > 0) {
              lastMessageIdRef.current = Math.max(
                lastMessageIdRef.current,
                next[next.length - 1].id
              );
            }
            return next;
          });
        }
      } catch {
        if (!controller.signal.aborted && gen === historyGenRef.current) {
          setHistoryError(true);
        }
      } finally {
        if (!controller.signal.aborted && gen === historyGenRef.current) {
          setLoading(false);
        }
      }
    }

    void loadHistory();

    return () => controller.abort();
  }, [
    baseUrl,
    reconnectKey,
    retryKey,
    addMessages,
  ]);

  // Rate limit countdown
  useEffect(() => {
    if (cooldown <= 0) return;

    const timer = window.setTimeout(() => {
      setCooldown((previous) =>
        Math.max(0, previous - 1)
      );
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [cooldown]);

  // Send a message
  async function sendMessage(
    text: string
  ): Promise<boolean> {
    if (
      !token ||
      !text.trim() ||
      sendingRef.current ||
      cooldown > 0
    ) {
      return false;
    }

    sendingRef.current = true;
    setSending(true);
    setError(null);

    try {
      const response = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: text.trim(),
        }),
      });

      const body = await response
        .json()
        .catch(() => ({}));

      if (response.status === 401) {
        onAuthExpired?.();
        setError("Session expired. Please sign in again.");
        return false;
      }

      if (response.status === 403) {
        setError(
          body.error ??
            "You are temporarily muted from chat."
        );

        return false;
      }

      if (response.status === 429) {
        setCooldown(
          Math.max(
            1,
            Number(body.retryAfter) || 10
          )
        );

        return false;
      }

      if (response.status === 422) {
        setError(
          body.error ??
            "Please keep the conversation respectful."
        );

        return false;
      }

      if (response.status === 503) {
        setError(
          "Moderation is temporarily unavailable. Try again shortly."
        );

        return false;
      }

      if (!response.ok) {
        setError(
          body.error ?? "Could not send message."
        );

        return false;
      }

      addMessages([body]);

      return true;
    } catch {
      setError(
        "Connection interrupted. Please try again."
      );

      return false;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // Admin hide message
  async function hideMessage(id: number) {
    if (!token) return;

    try {
      const response = await fetch(
        `${baseUrl}/${id}/hide`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error();
      }

      removedIds.current.add(id);

      setMessages((previous) =>
        previous.filter(
          (message) => message.id !== id
        )
      );
    } catch {
      setError("Unable to remove this message.");
    }
  }

  // Admin mute user
  async function muteUser(userId: number) {
    if (!token) return;

    try {
      const response = await fetch(
        `${baseUrl}/mute`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            userId,
            minutes: 10,
          }),
        }
      );

      const body = await response.json();

      if (!response.ok) {
        setError(body.error ?? "Unable to mute user.");
        return false;
      }

      return true;
    } catch {
      setError("Unable to mute user.");
      return false;
    }
  }

  return {
    messages,
    loading,
    sending,
    error,
    cooldown,
    historyError,
    sendMessage,
    hideMessage,
    muteUser,

    retry: () => setRetryKey((key) => key + 1),
    clearError: () => setError(null),
  };
}
