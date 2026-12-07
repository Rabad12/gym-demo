import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Seed Landing Page Sections
  const landingSections = [
    {
      sectionKey: "hero_banner",
      title: "Bangun Tubuh Lebih Kuat, Sehat, dan Konsisten",
      subtitle:
        "Akses fasilitas gym premium 24/7, absensi QR cepat tanpa kartu fisik, dan pendampingan Personal Trainer bersertifikat di jantung kota.",
      imageUrl:
        "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80",
      isPublished: true,
    },
    {
      sectionKey: "promo_banner",
      title: "Promo Awal Bulan: Gratis 1 Sesi Konsultasi PT untuk Member Baru",
      subtitle:
        "Daftar paket 3 Bulan atau Tahunan hari ini dan dapatkan asesmen komposisi tubuh serta program latihan personal.",
      imageUrl: null,
      isPublished: true,
    },
    {
      sectionKey: "facilities",
      title: "Fasilitas Standar Kompetisi & Zona Pemulihan Lengkap",
      subtitle:
        "Olympic lifting racks, zona cardio modern, functional turf, ruang ganti privat dengan loker pintar, dan bar nutrisi.",
      imageUrl:
        "https://images.unsplash.com/photo-1571902943202-507ec2618e8f?auto=format&fit=crop&w=1200&q=80",
      isPublished: true,
    },
  ];

  for (const section of landingSections) {
    await prisma.landingContent.upsert({
      where: { sectionKey: section.sectionKey },
      update: section,
      create: section,
    });
  }

  // Seed Membership Plans
  const existingPlans = await prisma.membershipPlan.count();
  if (existingPlans === 0) {
    await prisma.membershipPlan.createMany({
      data: [
        {
          name: "Bulanan Reguler",
          description:
            "Akses penuh seluruh peralatan gym, loker, dan ruang ganti selama 30 hari.",
          price: 350000,
          durationDays: 30,
          isActive: true,
        },
        {
          name: "Triwulan Pro (90 Hari)",
          description:
            "Hemat 15% untuk komitmen 3 bulan penuh, termasuk 1x analisis komposisi tubuh.",
          price: 890000,
          durationDays: 90,
          isActive: true,
        },
        {
          name: "Tahunan Elite (365 Hari)",
          description:
            "Akses prioritas sepanjang tahun, gratis handuk setiap kunjungan, dan 2 sesi PT perkenalan.",
          price: 3200000,
          durationDays: 365,
          isActive: true,
        },
      ],
    });
  }

  // Seed Sample Admin, Trainers, Schedules
  const adminEmail = "admin@apexgym.id";
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      fullName: "Admin Operasional Apex",
      email: adminEmail,
      phoneNumber: "081200000001",
      role: Role.ADMIN,
    },
  });

  const trainers = [
    {
      email: "rizky.pt@apexgym.id",
      fullName: "Rizky Pratama, CSCS",
      phoneNumber: "081200000101",
      specialization: "Strength & Hypertrophy",
      bio: "Spesialis pembentukan massa otot dan teknik angkat beban aman untuk pemula hingga atlet amatir (pengalaman 7 tahun).",
      hourlyRate: 250000,
      photoUrl:
        "https://images.unsplash.com/photo-1567013127542-490d757e51fc?auto=format&fit=crop&w=800&q=80",
      days: [1, 2, 3, 4, 5],
      startTime: "07:00",
      endTime: "19:00",
    },
    {
      email: "nadia.pt@apexgym.id",
      fullName: "Nadia Kusuma",
      phoneNumber: "081200000102",
      specialization: "Fat Loss & Functional Mobility",
      bio: "Fokus pada penurunan berat badan berkelanjutan, ketahanan kardio, dan pemulihan postur tubuh.",
      hourlyRate: 225000,
      photoUrl:
        "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=800&q=80",
      days: [2, 3, 4, 5, 6],
      startTime: "08:00",
      endTime: "20:00",
    },
  ];

  for (const t of trainers) {
    const user = await prisma.user.upsert({
      where: { email: t.email },
      update: {},
      create: {
        fullName: t.fullName,
        email: t.email,
        phoneNumber: t.phoneNumber,
        role: Role.TRAINER,
      },
    });

    const profile = await prisma.trainerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        specialization: t.specialization,
        bio: t.bio,
        hourlyRate: t.hourlyRate,
        photoUrl: t.photoUrl,
        isAvailable: true,
      },
    });

    const scheduleCount = await prisma.trainerSchedule.count({
      where: { trainerId: profile.id },
    });
    if (scheduleCount === 0) {
      await prisma.trainerSchedule.createMany({
        data: t.days.map((dayOfWeek) => ({
          trainerId: profile.id,
          dayOfWeek,
          startTime: t.startTime,
          endTime: t.endTime,
        })),
      });
    }
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
