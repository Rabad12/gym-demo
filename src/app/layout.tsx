import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";

// The script nonce from src/proxy.ts is new on every request, so no page can be prerendered.
export const dynamic = "force-dynamic";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-sans",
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
    <html
      lang="id"
      className={`${poppins.className} ${poppins.variable} scroll-smooth`}
    >
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <a href="#main-content" className="skip-link visually-hidden">
          Lewati ke konten utama
        </a>
        {children}
      </body>
    </html>
  );
}
