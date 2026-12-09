import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Tipografia da Preceptoria: Inter no texto e a família editorial
// (IvyPresto → Georgia) nos títulos, definida em globals.css.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Pedagógico · Família de Nazaré",
    template: "%s · Pedagógico",
  },
  description: "Horários e verificação de diários do Colégio Arquidiocesano Família de Nazaré",
};

export const viewport: Viewport = {
  themeColor: "#212F5C",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
