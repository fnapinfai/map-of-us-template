"use client";

import { useEffect, useSyncExternalStore } from "react";
import { memoryStoreUpdatedEvent, type LocalMemoryStore } from "@/data/progress";

export type MemoriesStatus = "loading" | "ready" | "unauthorized" | "error";

export type MemoriesState = {
  status: MemoriesStatus;
  memories: LocalMemoryStore;
  error: string | null;
};

const FETCH_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 15_000;
const RETRY_COOLDOWN_MS = 10_000;

const INITIAL_STATE: MemoriesState = { status: "loading", memories: {}, error: null };

let state: MemoriesState = INITIAL_STATE;
let lastFetchedAt = 0;
let lastAttemptAt = 0;
let inflight: Promise<LocalMemoryStore | null> | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((listener) => listener());
};

const setState = (next: MemoriesState) => {
  state = next;
  emit();
};

const readErrorMessage = (status: number) => {
  if (status === 503) return "登录配置尚未完成，暂时无法加载回忆";

  return "回忆加载失败，请稍后重试";
};

const fetchMemories = (): Promise<LocalMemoryStore | null> => {
  if (inflight) return inflight;

  lastAttemptAt = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  inflight = fetch("/api/memories", { cache: "no-store", signal: controller.signal })
    .then(async (response) => {
      if (response.status === 401) {
        setState({ status: "unauthorized", memories: state.memories, error: null });

        return null;
      }

      if (!response.ok) {
        setState({
          status: "error",
          memories: state.memories,
          error: readErrorMessage(response.status),
        });

        return null;
      }

      const data = (await response.json().catch(() => null)) as
        | { memories?: LocalMemoryStore }
        | null;
      const memories = data?.memories ?? {};

      lastFetchedAt = Date.now();
      setState({ status: "ready", memories, error: null });

      return memories;
    })
    .catch((error: unknown) => {
      const aborted = error instanceof Error && error.name === "AbortError";

      setState({
        status: "error",
        memories: state.memories,
        error: aborted ? "加载超时，请检查网络后重试" : "网络异常，回忆暂时没有加载出来",
      });

      return null;
    })
    .finally(() => {
      clearTimeout(timeoutId);
      inflight = null;
    });

  return inflight;
};

export const loadMemories = (force = false): Promise<LocalMemoryStore | null> => {
  if (inflight) return inflight;

  if (!force) {
    if (state.status === "ready" && Date.now() - lastFetchedAt < CACHE_TTL_MS) {
      return Promise.resolve(state.memories);
    }

    if (state.status !== "loading" && Date.now() - lastAttemptAt < RETRY_COOLDOWN_MS) {
      return Promise.resolve(state.memories);
    }
  }

  return fetchMemories();
};

export const setMemories = (memories: LocalMemoryStore) => {
  lastFetchedAt = Date.now();
  lastAttemptAt = lastFetchedAt;
  setState({ status: "ready", memories, error: null });
};

export const getMemoriesState = () => state;

export const subscribeMemories = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const getServerMemoriesState = () => INITIAL_STATE;

export function useMemories(): MemoriesState {
  const snapshot = useSyncExternalStore(subscribeMemories, getMemoriesState, getServerMemoriesState);

  useEffect(() => {
    void loadMemories();
  }, []);

  return snapshot;
}

if (typeof window !== "undefined") {
  window.addEventListener(memoryStoreUpdatedEvent, (event) => {
    const detail = (event as CustomEvent<LocalMemoryStore>).detail;

    if (!detail) return;

    setMemories(detail);
  });
}
