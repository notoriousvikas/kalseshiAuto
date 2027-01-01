import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto Kalesh – Desi Rickshaw Racing",
  description:
    "Playable 3D arcade auto-rickshaw driving game set in a stylized Indian city.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans bg-rickshaw-dark text-white antialiased overflow-hidden select-none">
        {children}
      </body>
    </html>
  );
}
