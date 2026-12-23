import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CashPaymentsPanel } from "@/components/admin/CashPaymentsPanel";
import { getCurrentUser } from "@/lib/auth";
import { cashRequestRows, listOpenCashRequests } from "@/lib/payment/cash";

export const dynamic = "force-dynamic";

export default async function AdminCashPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signout");
  if (user.role !== Role.ADMIN) redirect("/dashboard");
  if (user.mfaPending) redirect("/mfa");

  const requests = cashRequestRows(await listOpenCashRequests(new Date()));

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={{ id: user.id, fullName: user.fullName, role: user.role }} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Konfirmasi Tunai</h1>
          <p className="mt-1 text-sm text-slate-600">
            Terima uang tunai dari member di meja gym. Permintaan berlaku 15 menit.
          </p>
        </div>
        <AdminTabs active="tunai" cashCount={requests.length} />
        <CashPaymentsPanel requests={requests} showEmpty />
      </main>
    </div>
  );
}
