"use client";

import { useEffect, useState } from "react";

const KEY = "scout-theme";

function currentIsDark(): boolean {
  const attr = document.documentElement.dataset.theme;
  if (attr === "dark") return true;
  if (attr === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(currentIsDark());
  }, []);

  function toggle() {
    const next = !dark;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem(KEY, next ? "dark" : "light");
    } catch {
      // Penyimpanan diblokir: tema tetap berlaku untuk halaman ini
    }
    setDark(next);
  }

  return (
    <button type="button" className="btn secondary" onClick={toggle} aria-pressed={dark}>
      {dark ? "Mode terang" : "Mode gelap"}
    </button>
  );
}
