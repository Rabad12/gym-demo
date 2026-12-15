import Link from "next/link";
import {
  Activity,
  BadgeCheck,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Coffee,
  CreditCard,
  Dumbbell,
  Lock,
  QrCode,
  Star,
  Users,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { TrainerBioButton } from "@/components/TrainerBioDialog";
import { TrainerCarousel } from "@/components/TrainerCarousel";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface PublicPlan {
  isPopular: boolean;
  id: string;
  name: string;
  description: string | null;
  price: number;
  durationDays: number;
}

interface PublicTrainer {
  id: string;
  fullName: string;
  specialization: string;
  bio: string | null;
  hourlyRate: number;
  photoUrl: string | null;
}

interface PublicSection {
  sectionKey: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
}

const FALLBACK_SECTIONS: Record<string, PublicSection> = {
  hero_banner: {
    sectionKey: "hero_banner",
    title: "Bangun Tubuh Lebih Kuat, Sehat, dan Konsisten",
    subtitle:
      "Akses fasilitas gym premium 24/7, absensi QR cepat tanpa kartu fisik, dan pendampingan Personal Trainer bersertifikat di jantung kota.",
    imageUrl:
      "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80",
  },
  promo_banner: {
    sectionKey: "promo_banner",
    title: "Promo Awal Bulan: Gratis 1 Sesi Konsultasi PT untuk Member Baru",
    subtitle:
      "Aktifkan paket Triwulan atau Tahunan hari ini untuk mendapatkan asesmen komposisi tubuh dan program latihan personal.",
    imageUrl: null,
  },
  facilities: {
    sectionKey: "facilities",
    title: "Fasilitas Standar Kompetisi & Zona Pemulihan Lengkap",
    subtitle:
      "Olympic lifting racks, zona cardio modern, functional turf, ruang ganti privat dengan loker pintar, dan bar nutrisi untuk mendukung pemulihan pasca-latihan.",
    imageUrl:
      "https://images.unsplash.com/photo-1571902943202-507ec2618e8f?auto=format&fit=crop&w=1200&q=80",
  },
};

const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: "preview-1",
    isPopular: false,
    name: "Bulanan Reguler",
    description:
      "Akses penuh seluruh peralatan gym, loker, dan ruang ganti selama 30 hari.",
    price: 350000,
    durationDays: 30,
  },
  {
    id: "preview-2",
    isPopular: true,
    name: "Triwulan Pro (90 Hari)",
    description:
      "Hemat 15% untuk komitmen 3 bulan penuh, termasuk 1x analisis komposisi tubuh.",
    price: 890000,
    durationDays: 90,
  },
  {
    id: "preview-3",
    isPopular: false,
    name: "Tahunan Elite (365 Hari)",
    description:
      "Akses prioritas sepanjang tahun, gratis handuk setiap kunjungan, dan 2 sesi PT perkenalan.",
    price: 3200000,
    durationDays: 365,
  },
];

const FALLBACK_TRAINERS: PublicTrainer[] = [
  {
    id: "pt-1",
    fullName: "Rizky Pratama, CSCS",
    specialization: "Strength & Hypertrophy",
    bio: "Spesialis pembentukan massa otot dan teknik angkat beban aman untuk pemula hingga atlet.",
    hourlyRate: 250000,
    photoUrl:
      "https://images.unsplash.com/photo-1567013127542-490d757e51fc?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "pt-2",
    fullName: "Nadia Kusuma",
    specialization: "Fat Loss & Functional Mobility",
    bio: "Fokus pada penurunan berat badan berkelanjutan, ketahanan kardio, dan mobilitas inti.",
    hourlyRate: 225000,
    photoUrl:
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=800&q=80",
  },
];

const TRUST_METRICS = [
  { value: "24/7", label: "Akses QR Dinamis", Icon: QrCode },
  { value: "1.240+", label: "Member Aktif", Icon: Users },
  { value: "15+", label: "Trainer Bersertifikat", Icon: BadgeCheck },
  { value: "4.9 / 5", label: "Rating Kebersihan", Icon: Star },
];

const HOW_IT_WORKS = [
  {
    step: "Langkah 1",
    title: "Pilih Paket & Bayar Instan",
    body: "Dukung QRIS, Virtual Account, dan kartu kredit. Masa aktif langsung menyambung otomatis begitu transaksi terkonfirmasi.",
    Icon: CreditCard,
  },
  {
    step: "Langkah 2",
    title: "Pindai QR Anti-Screenshot",
    body: "Kode QR dinamis diperbarui setiap 60 detik di dashboard member Anda untuk akses gerbang 24/7 yang aman dan cepat.",
    Icon: QrCode,
  },
  {
    step: "Langkah 3",
    title: "Booking PT Real-Time (WIB)",
    body: "Pilih jadwal kosong trainer secara langsung. Slot otomatis terkunci selama 15 menit saat Anda menyelesaikan pembayaran.",
    Icon: CalendarCheck,
  },
];

const FACILITY_HIGHLIGHTS = [
  {
    title: "Olympic Lifting Racks",
    subtitle: "8 power rack & barbel terkalibrasi",
    Icon: Dumbbell,
  },
  {
    title: "Cardio & Turf 30m",
    subtitle: "Sled track, assault bike & rower",
    Icon: Activity,
  },
  {
    title: "Smart Locker & Sauna",
    subtitle: "Kunci NFC & ruang bilas privat",
    Icon: Lock,
  },
  {
    title: "Nutrition & Shake Bar",
    subtitle: "Whey isolate, kopi & elektrolit",
    Icon: Coffee,
  },
];

const STUDIO_CLASSES = [
  {
    time: "17:30 WIB",
    title: "HIIT Burn 45 Menit",
    meta: "Studio Turf • Coach Nadia Kusuma",
    quota: "Sisa 4 kuota",
    lowQuota: false,
  },
  {
    time: "19:00 WIB",
    title: "Olympic Lifting Clinic",
    meta: "Zona Rack A • Rizky Pratama, CSCS",
    quota: "Sisa 2 kuota",
    lowQuota: true,
  },
  {
    time: "20:15 WIB",
    title: "Mobility & Core Recovery",
    meta: "Studio B • Coach Sinta Maharani",
    quota: "Sisa 7 kuota",
    lowQuota: false,
  },
];

const TESTIMONIALS = [
  {
    initials: "RP",
    name: "Raka Pratama",
    meta: "Member Triwulan Pro • 7 bulan",
    quote:
      "\"Check-in pakai QR dinamis di HP cepat banget, gak pernah bawa kartu lagi. Booking sesi sama Coach Rizky juga langsung kelihatan jam kosongnya.\"",
  },
  {
    initials: "DK",
    name: "Dina Kartika",
    meta: "Member Tahunan Elite • 1 tahun",
    quote:
      "\"Buka 24 jam benar-benar membantu jadwal kerja saya yang pulang malam. Area angkat beban bersih dan lokernya rapi.\"",
  },
];

const FAQ_ITEMS = [
  {
    question: "Bagaimana cara kerja kartu QR dinamis anti-screenshot?",
    answer:
      "Kode QR di dashboard member diperbarui secara otomatis setiap 60 detik dengan token terenkripsi, sehingga tidak bisa disalahgunakan lewat tangkapan layar.",
    defaultOpen: true,
  },
  {
    question: "Apakah sisa hari aktif hangus jika saya perpanjang lebih awal?",
    answer:
      "Tidak. Durasi paket baru otomatis ditambahkan ke sisa masa aktif membership Anda yang masih berjalan.",
    defaultOpen: false,
  },
  {
    question: "Bagaimana jika pembayaran booking PT belum selesai dalam 15 menit?",
    answer:
      "Kunci sementara selama 15 menit akan dilepas otomatis dan slot kembali tersedia untuk member lain agar jadwal tetap adil.",
    defaultOpen: false,
  },
];

async function loadLandingData() {
  try {
    const [contents, plans, trainers] = await Promise.all([
      prisma.landingContent.findMany({ where: { isPublished: true } }),
      prisma.membershipPlan.findMany({
        where: { isActive: true },
        orderBy: { price: "asc" },
      }),
      prisma.trainerProfile.findMany({
        where: { isAvailable: true, user: { deletedAt: null } },
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const sectionMap: Record<string, PublicSection> = { ...FALLBACK_SECTIONS };
    for (const c of contents) {
      sectionMap[c.sectionKey] = {
        sectionKey: c.sectionKey,
        title: c.title,
        subtitle: c.subtitle,
        imageUrl: c.imageUrl,
      };
    }

    return {
      sections: sectionMap,
      plans:
        plans.length > 0
          ? plans.map((p) => ({
              id: p.id,
              name: p.name,
              description: p.description,
              price: Number(p.price),
              durationDays: p.durationDays,
              isPopular: p.isPopular,
            }))
          : FALLBACK_PLANS,
      trainers:
        trainers.length > 0
          ? trainers.map((t) => ({
              id: t.id,
              fullName: t.user.fullName,
              specialization: t.specialization,
              bio: t.bio,
              hourlyRate: Number(t.hourlyRate),
              photoUrl: t.photoUrl,
            }))
          : FALLBACK_TRAINERS,
    };
  } catch {
    return {
      sections: FALLBACK_SECTIONS,
      plans: FALLBACK_PLANS,
      trainers: FALLBACK_TRAINERS,
    };
  }
}

export default async function HomePage() {
  const [user, { sections, plans, trainers }] = await Promise.all([
    getCurrentUser(),
    loadLandingData(),
  ]);

  const hero = sections.hero_banner ?? FALLBACK_SECTIONS.hero_banner;
  const promo = sections.promo_banner;
  const facilities = sections.facilities;
  const primaryHref = user ? "/dashboard" : "/register";

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F6] text-[#111312]">
      <Navbar
        user={
          user
            ? { id: user.id, fullName: user.fullName, role: user.role }
            : null
        }
        landingNav
        promoTitle={promo?.title}
      />

      <main id="main-content" className="flex-1">
        {/* 1. Hero Section */}
        <section className="relative flex min-h-[calc(100svh-7rem)] items-center bg-[#0D0F0E] text-[#F6F7F6] overflow-hidden">
          {hero.imageUrl && (
            <>
              <img
                src={hero.imageUrl}
                alt="Interior area latihan beban Apex Gym dengan pencahayaan dramatis"
                fetchPriority="high"
                width={1600}
                height={900}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0D0F0E] via-[#0D0F0E]/85 to-[#0D0F0E]/40" />
            </>
          )}

          <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-8 pt-16 sm:pt-20 pb-14 sm:pb-16 flex flex-col gap-8">
            <div className="max-w-2xl flex flex-col gap-6">
              <div className="inline-flex items-center gap-2 self-start px-4 py-1 rounded-full bg-[#242826] border border-[#6B726E]/40">
                <span className="h-2 w-2 rounded-full bg-[#C8F904]" />
                <span className="text-xs font-semibold text-[#F6F7F6]">
                  Studio SCBD Jakarta • Buka 24/7
                </span>
              </div>

              <h1 className="text-[32px] leading-[38px] sm:text-[48px] sm:leading-[54px] font-bold tracking-[-0.02em] text-[#F6F7F6] text-balance">
                {hero.title}
              </h1>

              {hero.subtitle && (
                <p className="text-base leading-6 text-[#F6F7F6]/80 max-w-prose text-pretty">
                  {hero.subtitle}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#0F766E] text-white hover:bg-[#0F766E]/90 transition-colors text-sm font-semibold"
                >
                  <Zap className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {user ? "Buka Dashboard Member" : "Mulai Membership Sekarang"}
                  </span>
                </Link>
                <Link
                  href="#paket"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#111312]/80 text-[#F6F7F6] border border-[#6B726E]/50 hover:bg-[#242826] transition-colors text-sm font-semibold"
                >
                  Lihat Paket Harga
                </Link>
              </div>
            </div>

            {/* Bento Trust Metrics Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-6 border-t border-[#242826]">
              {TRUST_METRICS.map(({ value, label, Icon }) => (
                <div
                  key={label}
                  className="bg-[#111312]/80 border border-[#242826] rounded-2xl p-4 flex items-center gap-4"
                >
                  <span className="h-10 w-10 rounded-lg bg-[#C8F904]/15 text-[#C8F904] inline-flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col">
                    <span className="text-lg font-semibold text-[#F6F7F6] tabular-nums">
                      {value}
                    </span>
                    <span className="text-xs text-[#F6F7F6]/70">{label}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Cara Kerja Digital */}
        <section
          id="cara-kerja"
          className="py-16 bg-[#F6F7F6] border-b border-[#D5D9D7]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8 flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-xl">
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#111312] text-balance">
                  Mulai Latihan dalam 3 Menit Tanpa Ribet
                </h2>
                <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                  Semua proses dari pendaftaran, aktivasi QR masuk studio, hingga
                  booking jadwal trainer berjalan otomatis dari satu akun.
                </p>
              </div>
                          </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {HOW_IT_WORKS.map(({ step, title, body, Icon }) => (
                <article
                  key={step}
                  className="bg-white border border-[#D5D9D7] rounded-2xl p-6 flex flex-col gap-4 h-full"
                >
                  <div className="flex items-center justify-between">
                    <span className="h-11 w-11 rounded-lg bg-[#111312] text-[#C8F904] inline-flex items-center justify-center">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-sm font-medium text-[#4B524F] tabular-nums">
                      {step}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-[#111312]">
                    {title}
                  </h3>
                  <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                    {body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Pilihan Paket Membership */}
        <section id="paket" className="py-16 bg-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-8 flex flex-col gap-8">
            <div className="flex flex-col gap-2 max-w-2xl">
              <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#111312] text-balance">
                Pilihan Paket Membership
              </h2>
              <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                Aktivasi otomatis seketika setelah pembayaran terkonfirmasi.
                Perpanjangan sebelum habis otomatis menyambung sisa hari aktif
                Anda.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {plans.map((plan) => {
                const highlighted = plan.isPopular;
                return (
                  <article
                    key={plan.id}
                    className={`bg-white rounded-2xl p-6 flex flex-col justify-between gap-6 h-full transition-transform ${highlighted ? "lg:-translate-y-6 shadow-xl" : ""} ${
                      highlighted
                        ? "border-2 border-[#C8F904]"
                        : "border border-[#D5D9D7]"
                    }`}
                  >
                    <div className="flex flex-col gap-4">
                      <header className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-semibold text-[#111312]">
                            {plan.name}
                          </h3>
                          {highlighted && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#C8F904] text-[#111312] text-xs font-semibold shrink-0">
                              Populer
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-2 pt-1">
                          <span className="text-[32px] leading-[38px] font-bold tracking-[-0.015em] text-[#111312] tabular-nums">
                            {formatRupiah(plan.price)}
                          </span>
                        </div>
                        <span className="text-xs text-[#4B524F]">
                          Masa aktif {plan.durationDays} hari
                        </span>
                      </header>

                      {plan.description && (
                        <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                          {plan.description}
                        </p>
                      )}

                      <ul className="flex flex-col gap-2 pt-3 border-t border-[#D5D9D7]">
                        <li className="flex items-center gap-2 text-sm text-[#111312]">
                          <CheckCircle2
                            className="h-4 w-4 text-[#0F766E] shrink-0"
                            aria-hidden="true"
                          />
                          <span>Kartu QR dinamis anti-screenshot</span>
                        </li>
                        <li className="flex items-center gap-2 text-sm text-[#111312]">
                          <CheckCircle2
                            className="h-4 w-4 text-[#0F766E] shrink-0"
                            aria-hidden="true"
                          />
                          <span>Akses seluruh area latihan &amp; loker</span>
                        </li>
                        <li className="flex items-center gap-2 text-sm text-[#111312]">
                          <CheckCircle2
                            className="h-4 w-4 text-[#0F766E] shrink-0"
                            aria-hidden="true"
                          />
                          <span>Aktivasi otomatis &amp; perpanjangan akumulatif</span>
                        </li>
                      </ul>
                    </div>

                    <footer className="pt-2">
                      <Link
                        href={user ? `/dashboard?plan=${plan.id}` : "/register"}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#111312] text-white hover:bg-[#242826] transition-colors text-sm font-semibold"
                      >
                        Pilih Paket
                      </Link>
                    </footer>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Fasilitas Gym */}
        {facilities && (
          <section
            id="fasilitas"
            className="py-16 bg-[#F6F7F6] border-t border-[#D5D9D7]"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                {facilities.imageUrl && (
                  <div className="lg:col-span-6">
                    <div className="rounded-3xl overflow-hidden border border-[#D5D9D7] bg-white">
                      <img
                        src={facilities.imageUrl}
                        alt="Area latihan fungsional dan rak beban berstandar kompetisi di Apex Gym"
                        loading="lazy"
                        width={720}
                        height={480}
                        className="w-full h-80 object-cover grayscale hover:grayscale-0 transition-all duration-200"
                      />
                    </div>
                  </div>
                )}

                <div
                  className={`${
                    facilities.imageUrl ? "lg:col-span-6" : "lg:col-span-12"
                  } flex flex-col gap-4`}
                >
                  <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#111312] text-balance">
                    Fasilitas Gym
                  </h2>
                  <h3 className="text-lg font-semibold text-[#111312]">
                    {facilities.title}
                  </h3>
                  {facilities.subtitle && (
                    <p className="text-base leading-6 text-[#4B524F] text-pretty">
                      {facilities.subtitle}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    {FACILITY_HIGHLIGHTS.map(({ title, subtitle, Icon }) => (
                      <div
                        key={title}
                        className="bg-white border border-[#D5D9D7] rounded-2xl p-4 flex items-start gap-3"
                      >
                        <Icon
                          className="h-5 w-5 text-[#0F766E] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col gap-0.5">
                          <span className="text-base font-semibold text-[#111312]">
                            {title}
                          </span>
                          <span className="text-xs text-[#4B524F]">
                            {subtitle}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 5. Personal Trainer Bersertifikat */}
        <section
          id="trainer"
          className="py-16 bg-white border-t border-[#D5D9D7]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8 flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-2xl">
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#111312] text-balance">
                  Personal Trainer Bersertifikat
                </h2>
                <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                  Pesan sesi 1-on-1 sesuai jadwal kosong real-time (WIB). Slot
                  otomatis terkunci selama 15 menit saat proses pembayaran
                  berlangsung.
                </p>
              </div>
                          </div>

            <TrainerCarousel count={trainers.length}>
              {trainers.map((trainer) => (
                <article
                  key={trainer.id}
                  className="bg-white border border-[#D5D9D7] rounded-2xl overflow-hidden flex flex-col justify-between h-full"
                >
                  <div>
                    {trainer.photoUrl && (
                      <div className="relative h-64 bg-[#E4E7E5]">
                        <img
                          src={trainer.photoUrl}
                          alt={`Foto pelatih ${trainer.fullName}`}
                          loading="lazy"
                          width={500}
                          height={360}
                          className="h-full w-full object-cover object-top"
                        />
                      </div>
                    )}
                    <div className="p-4 flex flex-col gap-1.5">
                      <h3 className="text-lg font-semibold text-[#111312]">
                        {trainer.fullName}
                      </h3>
                      {trainer.bio && (
                        <p className="text-xs leading-4 text-[#4B524F] line-clamp-2 text-pretty">
                          {trainer.bio}
                        </p>
                      )}
                      <span className="font-mono text-xs font-medium text-[#0F766E] pt-1">
                        {trainer.specialization}
                      </span>
                    </div>
                  </div>
                  <footer className="px-4 py-4 border-t border-[#D5D9D7] flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="text-xs text-[#4B524F]">
                        Tarif per jam
                      </span>
                      <span className="text-base font-semibold text-[#111312] tabular-nums">
                        {formatRupiah(trainer.hourlyRate)}
                      </span>
                    </div>
                    {user ? (
                      <Link
                        href={`/dashboard?trainer=${trainer.id}`}
                        className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#C8F904] text-[#111312] hover:bg-[#C8F904]/90 transition-colors text-sm font-semibold shrink-0"
                      >
                        Booking Sesi
                      </Link>
                    ) : (
                      <TrainerBioButton trainer={trainer} />
                    )}
                  </footer>
                </article>
              ))}
            </TrainerCarousel>
          </div>
        </section>

        {/* 6. Jadwal Kelas Studio & Kata Member */}
        <section
          id="jadwal"
          className="py-16 bg-[#0D0F0E] text-[#F6F7F6]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#F6F7F6] text-balance">
                  Jadwal Kelas Studio Hari Ini
                </h2>
                <p className="text-sm text-[#F6F7F6]/75">
                  Gratis untuk seluruh member aktif. Pesan kursi lebih awal
                  lewat dashboard Anda.
                </p>
              </div>

              <div className="flex flex-col gap-4">
                {STUDIO_CLASSES.map((cls) => (
                  <div
                    key={cls.time}
                    className="bg-[#111312] border border-[#242826] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-medium text-[#C8F904] bg-[#242826] px-4 py-2 rounded-lg tabular-nums shrink-0">
                        {cls.time}
                      </span>
                      <div className="flex flex-col">
                        <span className="text-base font-semibold text-[#F6F7F6]">
                          {cls.title}
                        </span>
                        <span className="text-xs text-[#F6F7F6]/70">
                          {cls.meta}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums self-start sm:self-auto ${
                        cls.lowQuota
                          ? "bg-[#FEF3C7] text-[#78350F]"
                          : "bg-[#CCFBF1] text-[#115E59]"
                      }`}
                    >
                      {cls.quota}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#F6F7F6] text-balance">
                  Kata Member Kami
                </h2>
                <p className="text-sm text-[#F6F7F6]/75">
                  Konsistensi terasa lebih ringan saat akses dan jadwal tidak
                  pernah menghambat.
                </p>
              </div>

              <div className="flex flex-col gap-4">
                {TESTIMONIALS.map((item) => (
                  <blockquote
                    key={item.name}
                    className="bg-[#111312] border border-[#242826] rounded-2xl p-6 flex flex-col gap-4"
                  >
                    <p className="text-sm leading-5 text-[#F6F7F6]/90 text-pretty">
                      {item.quote}
                    </p>
                    <footer className="flex items-center gap-3 pt-3 border-t border-[#242826]">
                      <span className="h-10 w-10 rounded-full bg-[#C8F904] text-[#111312] inline-flex items-center justify-center text-sm font-semibold shrink-0">
                        {item.initials}
                      </span>
                      <div className="flex flex-col">
                        <span className="text-base font-semibold text-[#F6F7F6]">
                          {item.name}
                        </span>
                        <span className="text-xs text-[#F6F7F6]/65">
                          {item.meta}
                        </span>
                      </div>
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 7. FAQ & CTA Banner */}
        <section
          id="faq"
          className="py-16 bg-[#F6F7F6] border-t border-[#D5D9D7]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 flex flex-col gap-2">
              <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#111312] text-balance">
                Pertanyaan yang Sering Diajukan
              </h2>
              <p className="text-sm leading-5 text-[#4B524F] text-pretty">
                Informasi singkat seputar sistem QR anti-screenshot, perpanjangan
                paket, dan jadwal Personal Trainer.
              </p>
            </div>

            <div className="lg:col-span-7 flex flex-col gap-4">
              {FAQ_ITEMS.map((faq) => (
                <details
                  key={faq.question}
                  open={faq.defaultOpen}
                  className="bg-white border border-[#D5D9D7] rounded-2xl p-6 group"
                >
                  <summary className="flex items-center justify-between gap-4 cursor-pointer list-none">
                    <span className="text-base font-semibold text-[#111312]">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className="h-5 w-5 text-[#4B524F] shrink-0 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="text-sm leading-5 text-[#4B524F] pt-4 text-pretty">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          <div className="mx-auto max-w-7xl px-4 sm:px-8 mt-14">
            <div className="bg-[#0D0F0E] text-[#F6F7F6] rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border border-[#242826]">
              <div className="flex flex-col gap-1.5 max-w-xl">
                <h2 className="text-[28px] leading-[34px] font-bold tracking-[-0.015em] text-[#F6F7F6] text-balance">
                  Siap Memulai Latihan Hari Ini?
                </h2>
                <p className="text-sm leading-5 text-[#F6F7F6]/80 text-pretty">
                  Daftar sekarang dan dapatkan gratis 1 sesi konsultasi Personal
                  Trainer untuk menyusun program latihan awal Anda.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#C8F904] text-[#111312] hover:bg-[#C8F904]/90 transition-colors text-sm font-semibold"
                >
                  {user ? "Buka Dashboard Member" : "Daftar Member Sekarang"}
                </Link>
                <Link
                  href="#trainer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#242826] text-[#F6F7F6] border border-[#6B726E]/40 hover:bg-[#111312] transition-colors text-sm font-semibold"
                >
                  Lihat Jadwal PT
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#0D0F0E] text-[#F6F7F6] border-t border-[#242826]">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-lg bg-[#C8F904] text-[#111312] inline-flex items-center justify-center">
                <Dumbbell className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-lg font-semibold text-[#F6F7F6]">
                Apex Gym
              </span>
            </div>
            <p className="text-sm leading-5 text-[#F6F7F6]/70 max-w-sm text-pretty">
              Sistem manajemen gym untuk absensi QR, paket membership, dan
              booking sesi personal trainer.
            </p>
          </div>

          <div className="md:col-span-2 flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#F6F7F6]/60">
              JELAJAHI
            </span>
            <Link
              href="#paket"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Paket Membership
            </Link>
            <Link
              href="#trainer"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Personal Trainer
            </Link>
            <Link
              href="#fasilitas"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Fasilitas Studio
            </Link>
          </div>

          <div className="md:col-span-2 flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#F6F7F6]/60">
              AKUN
            </span>
            <Link
              href="/login"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Daftar
            </Link>
            <Link
              href="#jadwal"
              className="text-sm text-[#F6F7F6]/85 hover:text-[#C8F904] transition-colors"
            >
              Jadwal Kelas
            </Link>
          </div>

          <div className="md:col-span-3 flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#F6F7F6]/60">
              LOKASI &amp; JAM
            </span>
            <p className="text-sm text-[#F6F7F6]/85">
              Jl. Jend. Sudirman Kav. 52–53, SCBD, Jakarta Selatan
            </p>
            <p className="font-mono text-xs font-medium text-[#C8F904]">
              Buka 24 Jam • Senin – Minggu
            </p>
          </div>
        </div>

        <div className="border-t border-[#242826]">
          <div className="mx-auto max-w-7xl px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#F6F7F6]/60">
            <p>© {new Date().getFullYear()} Apex Gym. Hak cipta dilindungi.</p>
            <p>Absensi QR Dinamis &amp; Booking PT Real-Time</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
