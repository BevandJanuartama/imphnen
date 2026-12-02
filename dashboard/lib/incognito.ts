// Buka URL di jendela Google Chrome mode penyamaran (incognito) di macOS.
//
// - Jika sudah ada jendela penyamaran, URL dibuka sebagai tab baru di jendela itu.
// - Jika belum ada, jendela penyamaran baru dibuat.
// - Hanya berjalan di Mac tempat dashboard dijalankan (localhost). Di Vercel tidak bisa.
//
// URL dikirim sebagai argumen terpisah ke osascript, bukan disisipkan ke skrip,
// sehingga tidak ada risiko injeksi lewat isi URL.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const SCRIPT_COUNT = `
tell application "Google Chrome"
  set n to 0
  repeat with w in windows
    if mode of w is "incognito" then set n to n + 1
  end repeat
  return n
end tell`;

const SCRIPT_ADD_TAB = `
on run argv
  set theURL to item 1 of argv
  tell application "Google Chrome"
    activate
    repeat with w in windows
      if mode of w is "incognito" then
        tell w to make new tab at end of tabs with properties {URL:theURL}
        return "tab"
      end if
    end repeat
  end tell
  return "none"
end run`;

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export async function openIncognito(url: string): Promise<"tab" | "window"> {
  if (!isHttpUrl(url)) throw new Error("URL tidak valid");
  if (process.platform !== "darwin") throw new Error("Hanya didukung di macOS");

  const { stdout } = await run("osascript", ["-e", SCRIPT_COUNT]);
  const incognitoWindows = Number.parseInt(stdout.trim(), 10) || 0;

  if (incognitoWindows > 0) {
    const { stdout: res } = await run("osascript", ["-e", SCRIPT_ADD_TAB, url]);
    if (res.trim() === "tab") return "tab";
  }
  // Belum ada jendela penyamaran: buat jendela baru dengan flag --incognito
  await run("open", ["-na", "Google Chrome", "--args", "--incognito", url]);
  return "window";
}
