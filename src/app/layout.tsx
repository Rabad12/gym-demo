import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Apex Gym | Manajemen Membership, QR Check-in & Personal Trainer",
    template: "%s | Apex Gym",
  },
  description:
    "Platform gym modern dengan membership online, absensi QR dinamis 60 detik, dan booking Personal Trainer bebas bentrok.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={plusJakarta.className}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <a href="#main-content" className="skip-link visually-hidden">
          Lewati ke konten utama
        </a>
        {children}
      </body>
    </html>
  );
}
