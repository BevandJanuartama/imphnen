import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Scout dashboard",
  robots: { index: false, follow: false },
};

// Terapkan tema yang tersimpan sebelum halaman tampil, supaya tidak berkedip.
const themeScript = `try{var t=localStorage.getItem("scout-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
