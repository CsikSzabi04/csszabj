"use client";

import { useSyncExternalStore } from "react";

/*
 * localStorage-backed values for the desk (paper colour, reading mode, best scores), read through
 * useSyncExternalStore: the server render uses the fallback, the browser the stored value, and
 * every component reading the same key updates together.
 */

const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((l) => l());
}

export function useStored(key: string, fallback: string): string {
  return useSyncExternalStore(
    subscribe,
    () => read(key) ?? fallback,
    () => fallback,
  );
}

/** Media query as state (false on the server). */
export function useMedia(query: string, serverValue: boolean): boolean {
  return useSyncExternalStore(
    (callback) => {
      const mq = matchMedia(query);
      mq.addEventListener("change", callback);
      return () => mq.removeEventListener("change", callback);
    },
    () => matchMedia(query).matches,
    () => serverValue,
  );
}

const minuteSubscribe = (callback: () => void) => {
  const t = window.setInterval(callback, 15_000);
  return () => window.clearInterval(t);
};

/** "HH:MM", ticking; empty on the server. */
export function useClock(): string {
  return useSyncExternalStore(
    minuteSubscribe,
    () => new Date().toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" }),
    () => "",
  );
}
