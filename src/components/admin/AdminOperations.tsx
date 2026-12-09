"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { formatRupiah } from "@/lib/utils";

export interface AdminPlanRow {
  id: string;
  name: string;
  description: string | null;
  price: number;
  durationDays: number;
  isActive: boolean;
}

export interface AdminLandingRow {
  sectionKey: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  isPublished: boolean;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  role: "MEMBER" | "TRAINER" | "ADMIN";
  hasTrainerProfile: boolean;
}

export function AdminOperations({
  plans,
  contents,
  users,
}: {
  plans: AdminPlanRow[];
  contents: AdminLandingRow[];
  users: AdminUserRow[];
}) {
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

  // Landing CMS state
  const [sectionKey, setSectionKey] = useState(
    contents[0]?.sectionKey || "hero_banner"
  );
  const [sectionTitle, setSectionTitle] = useState(contents[0]?.title || "");
  const [sectionSubtitle, setSectionSubtitle] = useState(
    contents[0]?.subtitle || ""
  );
  const [sectionImage, setSectionImage] = useState(
    contents[0]?.imageUrl || ""
  );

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

  async function handleTogglePlan(plan: AdminPlanRow) {
    setBusy(true);
    try {
      await fetch(`/api/memberships/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !plan.isActive }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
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

  async function handleSaveLanding(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/landing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionKey,
          title: sectionTitle,
          subtitle: sectionSubtitle || null,
          imageUrl: sectionImage || null,
          isPublished: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal update konten.");
      setNotice(`Section ${sectionKey} diperbarui.`);
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePromoteTrainer(userId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/trainers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          specialization: "Strength & Conditioning",
          hourlyRate: 250000,
          isAvailable: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal mengangkat trainer.");
      setNotice("User diangkat menjadi Personal Trainer.");
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Plans CRUD */}
        <Card className="space-y-5">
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
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm"
              >
                <div>
                  <span className="font-bold text-slate-900">{p.name}</span>{" "}
                  <Badge tone={p.isActive ? "emerald" : "slate"}>
                    {p.isActive ? "Aktif" : "Nonaktif"}
                  </Badge>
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
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Landing Content CMS */}
        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            CMS Konten Landing Page
          </h2>
          <form onSubmit={handleSaveLanding} className="space-y-3">
            <div>
              <Label htmlFor="cms-key">Section Key</Label>
              <select
                id="cms-key"
                value={sectionKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setSectionKey(nextKey);
                  const found = contents.find((c) => c.sectionKey === nextKey);
                  setSectionTitle(found?.title || "");
                  setSectionSubtitle(found?.subtitle || "");
                  setSectionImage(found?.imageUrl || "");
                }}
                className="w-full min-h-[48px] rounded-lg border border-slate-400 bg-white px-3 text-base"
              >
                <option value="hero_banner">hero_banner</option>
                <option value="promo_banner">promo_banner</option>
                <option value="facilities">facilities</option>
              </select>
            </div>
            <div>
              <Label htmlFor="cms-title">Judul</Label>
              <Input
                id="cms-title"
                required
                value={sectionTitle}
                onChange={(e) => setSectionTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="cms-subtitle">Subjudul</Label>
              <Input
                id="cms-subtitle"
                value={sectionSubtitle}
                onChange={(e) => setSectionSubtitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="cms-image">URL Gambar (Supabase Storage / HTTPS)</Label>
              <Input
                id="cms-image"
                type="url"
                value={sectionImage}
                onChange={(e) => setSectionImage(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy}>
              Simpan Konten
            </Button>
          </form>
        </Card>
      </div>

      {/* User & Trainer Management */}
      <Card>
        <h2 className="text-lg font-bold text-slate-900">
          Daftar Pengguna & Promosi Trainer
        </h2>
        <div className="mt-4 space-y-2.5">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-sm"
            >
              <div>
                <span className="font-bold text-slate-900">{u.fullName}</span>{" "}
                <Badge tone="sky">{u.role}</Badge>
                <p className="text-xs text-slate-500">{u.email}</p>
              </div>
              {!u.hasTrainerProfile && u.role !== "ADMIN" && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handlePromoteTrainer(u.id)}
                >
                  Jadikan Trainer
                </Button>
              )}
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
    </div>
  );
}
