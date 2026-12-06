import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { profile } from "@/content/profile";
import { SWRegister } from "@/components/SWRegister";
import { JsonLd, siteGraphLd } from "@/lib/seo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://abiolaonikoyi.com"),
  title: {
    default: `${profile.name} · ${profile.headline}`,
    template: `%s · ${profile.name}`,
  },
  description: profile.tagline,
  applicationName: profile.name,
  authors: [{ name: profile.name, url: "https://abiolaonikoyi.com" }],
  creator: profile.name,
  keywords: [
    "Abiola Onikoyi",
    "AI coach",
    "AI coaching",
    "learn Claude",
    "petroleum engineer",
    "Saudi Aramco",
    "reservoir engineering",
    "water injection",
    "well testing",
    "production optimization",
    "US patents",
    "chemical engineering mentorship",
    "NSChE UNILAG",
  ],
  alternates: {
    types: { "text/plain": "/llms.txt" },
  },
  openGraph: {
    title: `${profile.name} · ${profile.headline}`,
    description: profile.tagline,
    url: "https://abiolaonikoyi.com",
    siteName: profile.name,
    type: "profile",
    locale: "en_US",
    images: [{ url: "/photo.jpg", alt: profile.name }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${profile.name} · ${profile.headline}`,
    description: profile.tagline,
    images: ["/photo.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  icons: {
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#18181b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <JsonLd data={siteGraphLd()} />
        <SWRegister />
        {children}
      </body>
    </html>
  );
}
