import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import type { AdminPlanRow } from "@/components/admin/admin-types";
import { formatRupiah } from "@/lib/utils";

export function AdminPlans({ plans }: { plans: AdminPlanRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Plan form state
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("350000");
  const [planDays, setPlanDays] = useState("30");
  const [planDesc, setPlanDesc] = useState("");

  // Edit paket existing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDays, setEditDays] = useState("");
  const [editDesc, setEditDesc] = useState("");

  async function handleCreatePlan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/memberships/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: planName,
          price: Number(planPrice),
          durationDays: Number(planDays),
          description: planDesc || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menambah paket.");
      setPlanName("");
      setPlanDesc("");
      setNotice("Paket membership baru ditambahkan.");
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePlanFlag(
    plan: AdminPlanRow,
    patch: { isActive: boolean } | { isPopular: boolean }
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/memberships/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Gagal memperbarui paket.");
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  function handleTogglePlan(plan: AdminPlanRow) {
    return updatePlanFlag(plan, { isActive: !plan.isActive });
  }

  function handleSetPopular(plan: AdminPlanRow) {
    return updatePlanFlag(plan, { isPopular: !plan.isPopular });
  }

  function startEditPlan(plan: AdminPlanRow) {
    setEditingId(plan.id);
    setEditName(plan.name);
    setEditPrice(String(plan.price));
    setEditDays(String(plan.durationDays));
    setEditDesc(plan.description ?? "");
    setNotice(null);
  }

  function cancelEditPlan() {
    setEditingId(null);
    setEditName("");
    setEditPrice("");
    setEditDays("");
    setEditDesc("");
    setNotice(null);
  }

  useEffect(() => {
    if (!editingId) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") cancelEditPlan();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingId]);

  async function handleSaveEditPlan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/memberships/plans/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          price: Number(editPrice),
          durationDays: Number(editDays),
          description: editDesc.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal memperbarui paket.");
      setNotice("Paket membership berhasil diperbarui.");
      cancelEditPlan();
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card className="space-y-5">
        {notice && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </p>
        )}
          <h2 className="text-lg font-bold text-slate-900">
            Kelola Paket Membership
          </h2>
          <form onSubmit={handleCreatePlan} className="space-y-3">
            <div>
              <Label htmlFor="plan-name">Nama Paket</Label>
              <Input
                id="plan-name"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Contoh: Paket Pelajar 30 Hari"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="plan-price">Harga (IDR)</Label>
                <Input
                  id="plan-price"
                  type="number"
                  required
                  min={1000}
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="plan-days">Durasi (Hari)</Label>
                <Input
                  id="plan-days"
                  type="number"
                  required
                  min={1}
                  value={planDays}
                  onChange={(e) => setPlanDays(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="plan-desc">Deskripsi</Label>
              <Input
                id="plan-desc"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy}>
              Tambah Paket
            </Button>
          </form>

          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            {plans.map((p) => (
              <div
                key={p.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${p.isPopular ? "border-emerald-600 ring-2 ring-emerald-600" : "border-slate-200"}`}
              >
                <div>
                  <span className="font-bold text-slate-900">{p.name}</span>{" "}
                  <Badge tone={p.isActive ? "green" : "slate"}>
                    {p.isActive ? "Aktif" : "Nonaktif"}
                  </Badge>
                  {p.isPopular && (
                    <Badge tone="emerald" className="border-2 border-emerald-600 bg-transparent text-emerald-700">
                      Populer
                    </Badge>
                  )}
                  <p className="text-xs text-slate-500">
                    {formatRupiah(p.price)} / {p.durationDays} hari
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => startEditPlan(p)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleTogglePlan(p)}
                  >
                    {p.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleSetPopular(p)}
                  >
                    {p.isPopular ? "Hapus populer" : "Jadikan populer"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
      </Card>

      {editingId &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
              onClick={cancelEditPlan}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-plan-title"
              className="relative w-full max-w-lg"
            >
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3
                    id="edit-plan-title"
                    className="text-lg font-bold text-slate-900"
                  >
                    Edit Paket Membership
                  </h3>
                  <Button
                    variant="ghost"
                    onClick={cancelEditPlan}
                    aria-label="Tutup dialog edit paket"
                    className="min-h-[40px] px-2.5"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>

                <form onSubmit={handleSaveEditPlan} className="space-y-3">
                  <div>
                    <Label htmlFor="edit-plan-name">Nama Paket</Label>
                    <Input
                      id="edit-plan-name"
                      required
                      autoFocus
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="edit-plan-price">Harga (IDR)</Label>
                      <Input
                        id="edit-plan-price"
                        type="number"
                        required
                        min={1000}
                        value={editPrice}
                        onChange={(e) => setEditPrice(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="edit-plan-days">Durasi (Hari)</Label>
                      <Input
                        id="edit-plan-days"
                        type="number"
                        required
                        min={1}
                        value={editDays}
                        onChange={(e) => setEditDays(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="edit-plan-desc">Deskripsi</Label>
                    <Input
                      id="edit-plan-desc"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button type="submit" disabled={busy}>
                      {busy ? "Menyimpan..." : "Simpan Perubahan"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={cancelEditPlan}
                    >
                      Batal
                    </Button>
                  </div>
                </form>
              </Card>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
