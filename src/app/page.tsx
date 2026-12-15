import Link from "next/link";
import { CheckCircle2, Sparkles } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { TrainerCarousel } from "@/components/TrainerCarousel";
import { TrainerBioButton } from "@/components/TrainerBioDialog";
import { Badge, Card } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface PublicPlan {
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
      "Akses fasilitas gym premium, absensi QR dinamis tanpa kartu fisik, dan pendampingan Personal Trainer bersertifikat dengan jadwal real-time.",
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
      "Olympic lifting racks, zona cardio modern, functional turf, ruang ganti privat dengan loker pintar, dan bar nutrisi.",
    imageUrl:
      "https://images.unsplash.com/photo-1571902943202-507ec2618e8f?auto=format&fit=crop&w=1200&q=80",
  },
};

const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: "preview-1",
    name: "Bulanan Reguler",
    description: "Akses penuh seluruh peralatan gym dan ruang ganti selama 30 hari.",
    price: 350000,
    durationDays: 30,
  },
  {
    id: "preview-2",
    name: "Triwulan Pro",
    description: "Hemat 15% untuk komitmen 90 hari penuh termasuk analisis komposisi tubuh.",
    price: 890000,
    durationDays: 90,
  },
  {
    id: "preview-3",
    name: "Tahunan Elite",
    description: "Akses prioritas 365 hari, gratis handuk tiap kunjungan, dan 2 sesi PT awal.",
    price: 3200000,
    durationDays: 365,
  },
];

const FALLBACK_TRAINERS: PublicTrainer[] = [
  {
    id: "pt-1",
    fullName: "Rizky Pratama, CSCS",
    specialization: "Strength & Hypertrophy",
    bio: "Spesialis pembentukan massa otot dan teknik angkat beban aman (7 tahun pengalaman).",
    hourlyRate: 250000,
    photoUrl:
      "https://images.unsplash.com/photo-1567013127542-490d757e51fc?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "pt-2",
    fullName: "Nadia Kusuma",
    specialization: "Fat Loss & Functional Mobility",
    bio: "Fokus pada penurunan berat badan berkelanjutan, kardio, dan mobilitas postur.",
    hourlyRate: 225000,
    photoUrl:
      "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=800&q=80",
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

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={
          user
            ? { id: user.id, fullName: user.fullName, role: user.role }
            : null
        }
      />

      <main id="main-content" className="flex-1">
        {/* Promo Banner */}
        {promo && (
          <div className="bg-slate-900 px-4 py-2.5 text-center text-xs sm:text-sm text-emerald-300 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{promo.title}</span>
            </span>
          </div>
        )}

        {/* Hero Section */}
        <section className="relative flex min-h-[calc(100svh-7rem)] items-center overflow-hidden bg-slate-950 text-white">
          {hero.imageUrl && (
            <>
              <img
                src={hero.imageUrl}
                alt="Suasana area latihan utama Apex Gym dengan peralatan angkat beban modern"
                fetchPriority="high"
                width={1600}
                height={900}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/80 to-slate-950/30" />
            </>
          )}
          <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:py-20">
            <div className="max-w-2xl space-y-6">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl leading-tight">
                {hero.title}
              </h1>
              {hero.subtitle && (
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
                  {hero.subtitle}
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href={user ? "/dashboard" : "/register"}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition-colors"
                >
                  {user ? "Buka Dashboard Member" : "Mulai Membership Sekarang"}
                </Link>
                <Link
                  href="#paket"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Lihat Paket Harga
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Membership Plans */}
        <section id="paket" className="mx-auto max-w-6xl px-4 py-16">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Pilihan Paket Membership
            </h2>
            <p className="mt-2 text-slate-600">
              Aktivasi otomatis seketika setelah pembayaran terkonfirmasi. Perpanjangan sebelum habis otomatis menyambung sisa hari aktif Anda.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {plans.map((plan, index) => {
              const highlighted = index === 1;
              return (
                <Card
                  key={plan.id}
                  className={
                    highlighted
                      ? "border-2 border-emerald-600 ring-4 ring-emerald-50 flex flex-col justify-between"
                      : "flex flex-col justify-between"
                  }
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900">
                        {plan.name}
                      </h3>
                      {highlighted && <Badge tone="emerald">Populer</Badge>}
                    </div>
                    <p className="mt-4 text-3xl font-extrabold text-slate-900">
                      {formatRupiah(plan.price)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      Masa aktif {plan.durationDays} hari
                    </p>
                    {plan.description && (
                      <p className="mt-4 text-sm text-slate-600 leading-relaxed">
                        {plan.description}
                      </p>
                    )}
                    <ul className="mt-5 space-y-2 text-sm text-slate-700">
                      <li className="flex items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Kartu QR dinamis anti-screenshot</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Akses seluruh area latihan & loker</span>
                      </li>
                    </ul>
                  </div>

                  <Link
                    href={user ? `/dashboard?plan=${plan.id}` : "/register"}
                    className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                  >
                    Pilih Paket
                  </Link>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Facilities Highlight */}
        {facilities && (
          <section className="bg-white border-y border-slate-200 py-16">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 lg:grid-cols-2 lg:items-center">
              {facilities.imageUrl && (
                <img
                  src={facilities.imageUrl}
                  alt="Zona latihan fungsional dan peralatan kebugaran Apex Gym"
                  loading="lazy"
                  width={720}
                  height={480}
                  className="h-72 w-full rounded-2xl object-cover shadow-md sm:h-80"
                />
              )}
              <div>
                <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  Fasilitas Gym
                </h2>
                <p className="mt-3 text-lg font-semibold text-slate-800">
                  {facilities.title}
                </p>
                {facilities.subtitle && (
                  <p className="mt-3 text-slate-600 leading-relaxed">
                    {facilities.subtitle}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Trainers Catalog */}
        <section id="trainer" className="mx-auto max-w-6xl px-4 py-16">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Personal Trainer Bersertifikat
            </h2>
            <p className="mt-2 text-slate-600">
              Pesan sesi 1-on-1 sesuai jadwal kosong real-time (WIB). Slot otomatis terkunci selama 15 menit saat proses pembayaran berlangsung.
            </p>
          </div>

          <TrainerCarousel count={trainers.length}>
            {trainers.map((trainer) => (
              <Card key={trainer.id} className="overflow-hidden p-0 flex flex-col justify-between">
                <div className="flex min-h-0 flex-1 flex-col">
                  {trainer.photoUrl && (
                    <div className="relative aspect-[3/4] w-full shrink-0 overflow-hidden">
                      <img
                        src={trainer.photoUrl}
                        alt={`Foto pelatih ${trainer.fullName}`}
                        loading="lazy"
                        width={500}
                        height={360}
                        className="absolute inset-0 h-full w-full object-cover object-top"
                      />
                    </div>
                  )}
                  <div className="p-4">
                    <h3 className="text-base font-bold text-slate-900">
                      {trainer.fullName}
                    </h3>
                    {trainer.bio && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-600 leading-relaxed">
                        {trainer.bio}
                      </p>
                    )}
                  </div>
                </div>
                <div className="border-t border-slate-100 px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs text-slate-500 block">Tarif per jam</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatRupiah(trainer.hourlyRate)}
                    </span>
                  </div>
                  {user ? (
                    <Link
                      href={`/dashboard?trainer=${trainer.id}`}
                      className="inline-flex min-h-[36px] items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Booking Sesi
                    </Link>
                  ) : (
                    <TrainerBioButton trainer={trainer} />
                  )}
                </div>
              </Card>
            ))}
          </TrainerCarousel>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 text-slate-400">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-4">
            <p className="text-xl font-extrabold tracking-tight text-white">Apex Gym</p>
            <p className="max-w-xs text-sm leading-relaxed">
              Sistem manajemen gym untuk absensi QR, paket membership, dan booking sesi personal trainer.
            </p>
          </div>

          <nav aria-label="Navigasi footer" className="grid grid-cols-2 gap-6 text-sm">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Jelajahi</p>
              <ul className="space-y-2">
                <li><a href="#paket" className="hover:text-emerald-400">Paket Membership</a></li>
                <li><a href="#trainer" className="hover:text-emerald-400">Personal Trainer</a></li>
              </ul>
            </div>
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Akun</p>
              <ul className="space-y-2">
                <li><Link href="/login" className="hover:text-emerald-400">Masuk</Link></li>
                <li><Link href="/register" className="hover:text-emerald-400">Daftar</Link></li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="border-t border-slate-800">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Apex Gym. Hak cipta dilindungi.</p>
            <p>Dibangun dengan Next.js, Prisma, Supabase &amp; Midtrans.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
