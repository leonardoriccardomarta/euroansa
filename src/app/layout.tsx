import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_NAME } from "@/lib/brand";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  weight: ["400", "500", "600"],
  display: "swap",
});

const SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://www.prontopratica.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${APP_NAME} — Gestionale Istruttoria Mutui & Compilazione PDF AI per Mediatori Creditizi`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Software cloud per studi di mediazione creditizia e broker mutui: raccolta e verifica automatica documenti, calcolo reddituale e LTV, compilazione automatica moduli, archivio UE conforme GDPR.",
  applicationName: APP_NAME,
  keywords: [
    "software mediazione creditizia",
    "gestionale broker mutui",
    "istruttoria mutuo automatica",
    "compilazione moduli PDF mutuo",
    "compilatore CONSAP PDF",
    "checklist documenti mutuo",
    "software OAM mediatori creditizi",
    "calcolo rata sostenibile LTV broker",
    "Prontopratica",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "it_IT",
    url: SITE_URL,
    siteName: APP_NAME,
    title: `${APP_NAME} — L'istruttoria mutuo pronta in pochi minuti per Studi di Mediazione Creditizia`,
    description:
      "Riordino automatico documenti cliente, controllo scadenze e redditi, compilazione automatica moduli PDF bancari/CONSAP/Privacy e invio pacchetto criptato alla segreteria.",
    images: [
      {
        url: "/icon.jpg",
        width: 1024,
        height: 1024,
        alt: `${APP_NAME} — Gestionale Mutui per Studi di Mediazione Creditizia`,
      },
    ],
  },
  twitter: {
    card: "summary",
    title: `${APP_NAME} — Software Istruttoria Mutui & Compilatore PDF per Broker`,
    description:
      "Automazione documentale, checklist istruttoria, calcolo reddituale e compilazione automatica moduli per studi di mediazione creditizia.",
    images: ["/icon.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      className={`${inter.variable} ${jakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-slate-50 font-sans antialiased tracking-tight text-slate-900">
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
        <Analytics />
      </body>
    </html>
  );
}
