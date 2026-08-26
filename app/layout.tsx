import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const incomingHeaders = await headers();
  const host =
    incomingHeaders.get("x-forwarded-host") ??
    incomingHeaders.get("host") ??
    "localhost:3000";
  const protocol =
    incomingHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const origin = protocol + "://" + host;
  const socialImage = new URL("/og.png", origin).toString();

  return {
    metadataBase: new URL(origin),
    title: "Diagram to RTL — Block Diagram to SystemVerilog",
    description:
      "포트가 있는 블록 다이어그램을 설계하고 검증 가능한 SystemVerilog RTL로 변환하는 프로토타입입니다.",
    openGraph: {
      title: "Diagram to RTL",
      description: "Typed block diagrams to synthesizable SystemVerilog.",
      images: [socialImage],
    },
    twitter: {
      card: "summary_large_image",
      title: "Diagram to RTL",
      description: "Typed block diagrams to synthesizable SystemVerilog.",
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className={geistSans.variable + " " + geistMono.variable}>
        {children}
      </body>
    </html>
  );
}
