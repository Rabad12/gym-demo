import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { MfaForm } from "@/components/admin/MfaForm";
import { getCurrentUser } from "@/lib/auth";

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signout");
  if (user.role !== Role.ADMIN) redirect("/dashboard");
  const next = (await searchParams).reset ? "/reset-password" : "/admin";
  if (!user.mfaPending) redirect(next);

  return (
    <main id="main-content" className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <MfaForm next={next} />
    </main>
  );
}
