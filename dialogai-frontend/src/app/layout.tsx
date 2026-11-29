import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth/auth-provider";

export const metadata: Metadata = {
  title: "SonicFlow | Your speaking practice space",
  description:
    "Practice presentations, interviews, and meetings with live feedback on clarity, pace, and engagement.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.dataset.theme=localStorage.getItem('sonicflow-theme')==='light'?'light':'dark'}catch{}" }} />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
