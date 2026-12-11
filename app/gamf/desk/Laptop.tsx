"use client";

import type { ReactNode } from "react";

/*
 * The laptop under the book: lid with camera, the screen (children), and a keyboard in perspective
 * (Hungarian QWERTZ). Keys that do something right now glow; the ones you press light up, and
 * clicking a glowing key does the same as pressing it.
 */

type Key = string | { id: string; label: string; w?: 1.5 | 2 | 6 };

const ROWS: Key[][] = [
  ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "Ö", "Ü", "Ó", { id: "Backspace", label: "⌫", w: 1.5 }],
  [{ id: "Tab", label: "Tab", w: 1.5 }, "Q", "W", "E", "R", "T", "Z", "U", "I", "O", "P", "Ő", "Ú"],
  [{ id: "Caps", label: "Caps", w: 1.5 }, "A", "S", "D", "F", "G", "H", "J", "K", "L", "É", "Á", { id: "Enter", label: "Enter ↵", w: 2 }],
  [{ id: "Shift", label: "Shift", w: 1.5 }, "Í", "Y", "X", "C", "V", "B", "N", "M", ",", ".", "-", { id: "ArrowUp", label: "↑" }],
  [
    { id: "Ctrl", label: "Ctrl", w: 1.5 },
    { id: "Fn", label: "Fn" },
    { id: "Alt", label: "Alt" },
    { id: "Space", label: "", w: 6 },
    { id: "AltGr", label: "AltGr" },
    { id: "ArrowLeft", label: "←" },
    { id: "ArrowDown", label: "↓" },
    { id: "ArrowRight", label: "→" },
  ],
];

interface Props {
  children: ReactNode;
  live: string[];
  pressed: string | null;
  onKey: (key: string) => void;
}

export default function Laptop({ children, live, pressed, onKey }: Props) {
  return (
    <div className="dk-laptop">
      <div className="dk-lid">
        <div className={`dk-cam${live.length > 2 ? " is-on" : ""}`} aria-hidden="true" />
        <div className="dk-screen">
          {children}
          <div className="dk-glare" aria-hidden="true" />
        </div>
        <span className="dk-brand" aria-hidden="true">
          CSSZABJ
        </span>
      </div>
      <div className="dk-hinge" aria-hidden="true" />
      <div className="dk-deck-wrap hidden sm:block">
        <div className="dk-deck">
          <div className="dk-keys" role="group" aria-label="Billentyűzet (a világító gombok használhatók)">
            {ROWS.map((row, ri) => (
              <div key={ri} className="dk-krow">
                {row.map((key) => {
                  const { id, label, w } = typeof key === "string" ? { id: key, label: key, w: undefined } : key;
                  const isLive = live.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      tabIndex={-1}
                      data-w={w}
                      disabled={!isLive}
                      onClick={() => onKey(id)}
                      className={`dk-key${isLive ? " is-live" : ""}${pressed === id ? " is-down" : ""}`}
                      aria-hidden={!isLive || undefined}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="dk-trackpad" aria-hidden="true" />
        </div>
      </div>
      <div className="dk-base" aria-hidden="true" />
      <div className="dk-desk-shadow" aria-hidden="true" />
    </div>
  );
}
