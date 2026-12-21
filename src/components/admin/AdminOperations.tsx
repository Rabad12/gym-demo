"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ScheduleRows } from "@/components/admin/ScheduleRows";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import type { ScheduleWindow } from "@/lib/booking";
import { formatRupiah } from "@/lib/utils";

export interface AdminPlanRow {
  id: string;
  isPopular: boolean;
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

export interface AdminUserPaging {
  q: string;
  role: RoleFilter;
  page: number;
  pageCount: number;
  counts: Record<string, number>;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  role: "MEMBER" | "TRAINER" | "ADMIN";
}

export interface AdminTrainerRow {
  id: string;
  fullName: string;
  email: string;
  specialization: string;
  hourlyRate: number;
  photoUrl: string | null;
  bio: string | null;
  isAvailable: boolean;
}

// Crop 3:4 (output 600×800) untuk foto profil trainer, sama dengan bentuk card di landing. Kotak crop bisa digeser
// dan ditarik sudutnya, tapi bentuknya selalu 3:4.
const PHOTO_W = 600;
const PHOTO_H = 800;

// Crop disimpan sebagai fraksi dari ukuran gambar: x, y, dan lebar w (tinggi = w * k).
type Crop = { x: number; y: number; w: number };

// Tinggi kotak per satuan lebar, dalam fraksi gambar, supaya rasionya tetap 3:4.
function cropRatio(img: HTMLImageElement) {
  return (PHOTO_H / PHOTO_W) * (img.naturalWidth / img.naturalHeight);
}

function defaultCrop(img: HTMLImageElement): Crop {
  const k = cropRatio(img);
  const w = Math.min(0.9, 1 / k);
  return { x: (1 - w) / 2, y: (1 - w * k) / 2, w };
}

function cropToBlob(img: HTMLImageElement, crop: Crop): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  const sx = crop.x * img.naturalWidth;
  const sy = crop.y * img.naturalHeight;
  const sw = crop.w * img.naturalWidth;
  const sh = crop.w * cropRatio(img) * img.naturalHeight;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
}

const CROP_CORNERS = [
  { name: "nw", cls: "-left-2 -top-2 cursor-nwse-resize" },
  { name: "ne", cls: "-right-2 -top-2 cursor-nesw-resize" },
  { name: "sw", cls: "-left-2 -bottom-2 cursor-nesw-resize" },
  { name: "se", cls: "-right-2 -bottom-2 cursor-nwse-resize" },
] as const;

const ROLE_FILTERS = [
  { value: "ALL", label: "Semua" },
  { value: "MEMBER", label: "Member" },
  { value: "TRAINER", label: "Trainer" },
  { value: "ADMIN", label: "Admin" },
] as const;
type RoleFilter = (typeof ROLE_FILTERS)[number]["value"];

export function AdminOperations({
  plans,
  contents,
  users,
  userPaging,
  trainers,
}: {
  plans: AdminPlanRow[];
  contents: AdminLandingRow[];
  users: AdminUserRow[];
  userPaging: AdminUserPaging;
  trainers: AdminTrainerRow[];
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

  async function handleSetPopular(plan: AdminPlanRow) {
    setBusy(true);
    try {
      await fetch(`/api/memberships/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPopular: !plan.isPopular }),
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

  const trainerDialogRef = useRef<HTMLDialogElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const initialsOf = (name: string) =>
    name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  const TRAINER_PAGE_SIZE = 4;
  const [editingTrainer, setEditingTrainer] = useState<AdminTrainerRow | null>(null);
  const [trainerPage, setTrainerPage] = useState(1);
  const [trainerQuery, setTrainerQuery] = useState("");
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminTrainerRow | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rateDigits, setRateDigits] = useState("");
  const [shifts, setShifts] = useState<ScheduleWindow[]>([]);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  // Form edit: editor crop tertutup sampai diminta, supaya edit data lain tidak ikut menampilkan foto.
  const [cropOpen, setCropOpen] = useState(false);
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const cropDrag = useRef<{ mode: string; sx: number; sy: number; orig: Crop } | null>(null);
  const cropK = photoImg ? cropRatio(photoImg) : 1;

  // Lepas URL blob lama saat gambar diganti.
  useEffect(() => {
    if (!photoImg) return;
    const src = photoImg.src;
    return () => {
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    };
  }, [photoImg]);

  function fracPos(e: React.PointerEvent) {
    const r = cropBoxRef.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  }

  function startCrop(e: React.PointerEvent<HTMLElement>, mode: string) {
    if (!crop) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { fx, fy } = fracPos(e);
    cropDrag.current = { mode, sx: fx, sy: fy, orig: crop };
  }

  function moveCrop(e: React.PointerEvent<HTMLElement>) {
    const d = cropDrag.current;
    if (!d || !photoImg) return;
    const { fx, fy } = fracPos(e);
    const o = d.orig;
    if (d.mode === "move") {
      const h = o.w * cropK;
      setCrop({
        x: Math.min(1 - o.w, Math.max(0, o.x + fx - d.sx)),
        y: Math.min(1 - h, Math.max(0, o.y + fy - d.sy)),
        w: o.w,
      });
      return;
    }
    // Resize dari sudut: sudut lawan jadi titik tetap, lebar mengikuti pointer.
    const right = d.mode.includes("e");
    const bottom = d.mode.includes("s");
    const h0 = o.w * cropK;
    const ax = right ? o.x : o.x + o.w;
    const ay = bottom ? o.y : o.y + h0;
    const dirX = right ? 1 : -1;
    const dirY = bottom ? 1 : -1;
    const wWanted = Math.max((fx - ax) * dirX, ((fy - ay) * dirY) / cropK);
    const maxW = Math.min(right ? 1 - ax : ax, (bottom ? 1 - ay : ay) / cropK);
    const w = Math.max(0.05, Math.min(wWanted, maxW));
    const h = w * cropK;
    setCrop({
      x: right ? ax : ax - w,
      y: bottom ? ay : ay - h,
      w,
    });
  }

  function endCrop() {
    cropDrag.current = null;
  }

  function onPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setPhotoImg(null);
      return;
    }
    setCropOpen(true);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCrop(defaultCrop(img));
      setPhotoImg(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setPhotoImg(null);
      setFormError("File foto tidak bisa dibaca. Pilih file JPG, PNG, atau WebP lain.");
    };
    img.src = url;
  }

  // Foto yang sudah di-crop menggantikan file asli di FormData.
  async function buildTrainerForm(form: HTMLFormElement): Promise<FormData> {
    const fd = new FormData(form);
    if (!editingTrainer) fd.set("schedules", JSON.stringify(shifts));
    if (photoImg && crop && (cropOpen || !editingTrainer)) {
      let blob: Blob | null;
      try {
        blob = await cropToBlob(photoImg, crop);
      } catch {
        // Canvas tercemar (foto lama tanpa CORS): tidak bisa di-crop ulang.
        throw new Error("Foto lama tidak bisa diatur ulang. Pilih file foto baru.");
      }
      if (blob) fd.set("photo", new File([blob], "foto-trainer.jpg", { type: "image/jpeg" }));
    }
    return fd;
  }

  // Search and role filter live in the URL, so the server does the filtering and paging.
  function userHref(next: { role?: string; page?: number }) {
    const params = new URLSearchParams();
    const role = next.role ?? userPaging.role;
    if (role !== "ALL") params.set("role", role);
    if (userPaging.q) params.set("q", userPaging.q);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return query ? `/admin?${query}` : "/admin";
  }

  const tq = trainerQuery.trim().toLowerCase();
  const filteredTrainers = trainers.filter(
    (t) => !tq || [t.fullName, t.specialization, t.email].some((v) => v.toLowerCase().includes(tq))
  );

  const trainerPageCount = Math.max(1, Math.ceil(filteredTrainers.length / TRAINER_PAGE_SIZE));
  const safePage = Math.min(trainerPage, trainerPageCount);
  const pagedTrainers = filteredTrainers.slice(
    (safePage - 1) * TRAINER_PAGE_SIZE,
    safePage * TRAINER_PAGE_SIZE
  );

  function openCreateTrainer() {
    setEditingTrainer(null);
    setRateDigits("");
    setShifts([]);
    setPhotoImg(null);
    setCropOpen(false);
    setFormError(null);
    trainerDialogRef.current?.showModal();
  }

  function openEditTrainer(t: AdminTrainerRow) {
    setEditingTrainer(t);
    setRateDigits(String(Math.round(t.hourlyRate)));
    setPhotoImg(null);
    setCropOpen(false);
    if (t.photoUrl) {
      // Foto saat ini dimuat untuk diatur ulang. Butuh CORS dari storage; kalau gagal, cukup pilih file baru.
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        setCrop(defaultCrop(img));
        setPhotoImg(img);
      };
      img.src = t.photoUrl;
    }
    setFormError(null);
    trainerDialogRef.current?.showModal();
  }

  function openDeleteTrainer(t: AdminTrainerRow) {
    setDeleteTarget(t);
    setDeleteConfirmText("");
    setDeleteError(null);
    deleteDialogRef.current?.showModal();
  }

  async function handleDeleteTrainer(t: AdminTrainerRow) {
    setBusy(true);
    setNotice(null);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/admin/trainers/${t.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menghapus trainer.");
      deleteDialogRef.current?.close();
      setNotice("Trainer berhasil dihapus.");
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTrainer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const editId = editingTrainer?.id;
    setBusy(true);
    setNotice(null);
    setFormError(null);
    try {
      const res = await fetch(editId ? `/api/admin/trainers/${editId}` : "/api/admin/trainers", {
        method: editId ? "PATCH" : "POST",
        body: await buildTrainerForm(form), // jangan set Content-Type: browser mengisi boundary multipart
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menyimpan data trainer.");
      form.reset();
      setPhotoImg(null);
      trainerDialogRef.current?.close();
      setNotice(editId ? "Data trainer berhasil diperbarui." : "Akun trainer berhasil dibuat.");
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error.");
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

      {/* Daftar trainer + tambah/edit/hapus */}
      <Card className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Daftar Trainer</h2>
            <p className="mt-1 text-sm text-slate-600">
              Akun trainer dibuat langsung oleh admin dengan email dan password.
            </p>
          </div>
          <Button onClick={openCreateTrainer}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Trainer
          </Button>
        </div>

        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Cari trainer"
            placeholder="Cari nama, spesialisasi, atau email..."
            value={trainerQuery}
            onChange={(e) => {
              setTrainerQuery(e.target.value);
              setTrainerPage(1);
            }}
            className="pl-9"
          />
        </div>

        {filteredTrainers.length === 0 ? (
          <p className="text-sm text-slate-500">
            {trainers.length === 0 ? "Belum ada trainer." : "Tidak ada trainer yang cocok."}
          </p>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {pagedTrainers.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  {t.photoUrl ? (
                    <div className="relative aspect-[3/4] w-full shrink-0 overflow-hidden">
                      <img
                        src={t.photoUrl}
                        alt={`Foto ${t.fullName}`}
                        loading="lazy"
                        width={600}
                        height={800}
                        className="absolute inset-0 h-full w-full object-cover object-top"
                      />
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex aspect-[3/4] w-full items-center justify-center bg-slate-100 text-6xl font-extrabold text-slate-500"
                    >
                      {initialsOf(t.fullName)}
                    </div>
                  )}

                  <div className="p-4">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-base font-bold text-slate-900">{t.fullName}</p>
                      {t.isAvailable ? (
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Tersedia untuk booking" />
                      ) : (
                        <Badge tone="slate" className="shrink-0">Nonaktif</Badge>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{t.specialization}</p>
                    <p className="truncate text-xs text-slate-500">{t.email}</p>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {formatRupiah(t.hourlyRate)}
                        <span className="font-normal text-slate-500"> / jam</span>
                      </p>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label={`Hapus ${t.fullName}`}
                          disabled={busy}
                          onClick={() => openDeleteTrainer(t)}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${t.fullName}`}
                          disabled={busy}
                          onClick={() => openEditTrainer(t)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {trainerPageCount > 1 && (
              <nav aria-label="Halaman trainer" className="flex items-center justify-between gap-3 text-sm">
                <Button
                  variant="outline"
                  className="min-h-[36px]"
                  disabled={safePage <= 1}
                  onClick={() => setTrainerPage(safePage - 1)}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Sebelumnya
                </Button>
                <span className="text-slate-600">
                  Halaman {safePage} dari {trainerPageCount}
                </span>
                <Button
                  variant="outline"
                  className="min-h-[36px]"
                  disabled={safePage >= trainerPageCount}
                  onClick={() => setTrainerPage(safePage + 1)}
                >
                  Berikutnya
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </nav>
            )}
          </>
        )}
      </Card>

      <dialog
        ref={trainerDialogRef}
        aria-labelledby="trainer-dialog-title"
        className="m-auto w-[min(92vw,40rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      >
        <div className="space-y-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="trainer-dialog-title" className="text-lg font-bold text-slate-900">
                {editingTrainer ? "Edit Trainer" : "Tambah Trainer"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {editingTrainer
                  ? "Ubah data trainer. Email tidak bisa diubah."
                  : "Isi data akun dan foto trainer."}
              </p>
            </div>
            <Button
              variant="ghost"
              aria-label="Tutup"
              onClick={() => trainerDialogRef.current?.close()}
              className="min-h-[40px] px-2.5"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>

          {formError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {formError}
            </div>
          )}

          <form
            key={editingTrainer?.id ?? "new"}
            onSubmit={handleSaveTrainer}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div>
              <Label htmlFor="trainer-name">Nama Lengkap</Label>
              <Input id="trainer-name" name="fullName" type="text" required minLength={2} maxLength={100} defaultValue={editingTrainer?.fullName} />
            </div>
            <div>
              <Label htmlFor="trainer-email">Email</Label>
              <Input id="trainer-email" name="email" type="email" required={!editingTrainer} disabled={Boolean(editingTrainer)} defaultValue={editingTrainer?.email} />
            </div>
            {!editingTrainer && (
              <div>
                <Label htmlFor="trainer-password">Password Awal</Label>
                <div className="relative">
                  <Input
                    id="trainer-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    maxLength={72}
                    autoComplete="new-password"
                    className="pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 inline-flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}
            <div>
              <Label htmlFor="trainer-specialization">Spesialisasi</Label>
              <Input id="trainer-specialization" name="specialization" type="text" required minLength={2} maxLength={150} placeholder="Contoh: Strength & Hypertrophy" defaultValue={editingTrainer?.specialization} />
            </div>
            <div>
              <Label htmlFor="trainer-rate">Tarif per Jam (Rp)</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500">
                  Rp
                </span>
                <Input
                  id="trainer-rate"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                  placeholder="250.000"
                  className="pl-11"
                  value={rateDigits ? Number(rateDigits).toLocaleString("id-ID") : ""}
                  onChange={(e) => setRateDigits(e.target.value.replace(/\D/g, ""))}
                />
                {/* Nilai angka murni untuk server; tampilan rupiah hanya di input di atas */}
                <input type="hidden" name="hourlyRate" value={rateDigits} />
              </div>
            </div>
            <div>
              <Label htmlFor="trainer-photo">Foto Trainer</Label>
              <input
                id="trainer-photo"
                name="photo"
                type="file"
                required={!editingTrainer}
                accept="image/jpeg,image/png,image/webp"
                onChange={onPhotoChange}
                className="w-full min-h-[48px] rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:font-semibold file:text-white"
              />
              <p className="mt-1 text-xs text-slate-500">
                {editingTrainer
                  ? "Kosongkan jika tidak ingin mengganti foto. JPG, PNG, atau WebP, maks. 2 MB."
                  : "JPG, PNG, atau WebP. Maksimal 2 MB."}
              </p>
            </div>
            {editingTrainer && photoImg && !cropOpen && (
              <div className="sm:col-span-2">
                <Button variant="outline" onClick={() => setCropOpen(true)}>
                  Atur ulang crop foto
                </Button>
              </div>
            )}
            {photoImg && crop && (cropOpen || !editingTrainer) && (
              <div className="sm:col-span-2 space-y-3 rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-800">
                  {editingTrainer ? "Foto saat ini: atur ulang crop-nya" : "Atur ukuran foto"}
                </p>
                <p className="text-xs text-slate-500">
                  Geser kotak untuk memindah, tarik sudutnya untuk memperbesar atau memperkecil. Bentuk dikunci 3:4.
                </p>
                <div className="flex justify-center rounded-lg bg-slate-900 p-3">
                  <div ref={cropBoxRef} className="relative inline-block touch-none select-none overflow-hidden">
                    <img
                      src={photoImg.src}
                      alt=""
                      draggable={false}
                      style={{
                        width: `min(${photoImg.naturalWidth}px, 100%, calc(50vh * ${photoImg.naturalWidth / photoImg.naturalHeight}))`,
                      }}
                      className="block h-auto max-w-full"
                    />
                    <div
                      onPointerDown={(e) => startCrop(e, "move")}
                      onPointerMove={moveCrop}
                      onPointerUp={endCrop}
                      onPointerCancel={endCrop}
                      className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                      style={{
                        left: `${crop.x * 100}%`,
                        top: `${crop.y * 100}%`,
                        width: `${crop.w * 100}%`,
                        height: `${crop.w * cropK * 100}%`,
                      }}
                    >
                      {CROP_CORNERS.map((c) => (
                        <span
                          key={c.name}
                          onPointerDown={(e) => startCrop(e, c.name)}
                          onPointerMove={moveCrop}
                          onPointerUp={endCrop}
                          onPointerCancel={endCrop}
                          className={`absolute h-4 w-4 border-2 border-white bg-slate-900 ${c.cls}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className="sm:col-span-2">
              <Label htmlFor="trainer-bio">Bio (Opsional)</Label>
              <Input id="trainer-bio" name="bio" type="text" maxLength={1500} defaultValue={editingTrainer?.bio ?? ""} />
            </div>
            {!editingTrainer && (
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-semibold text-slate-800">Shift mingguan (WIB)</legend>
                <ScheduleRows rows={shifts} onChange={setShifts} />
                <p className="mt-1 text-xs text-slate-500">
                  Minimal satu shift. Member hanya bisa booking di jam ini. Bisa diubah nanti di Jadwal &amp; Cuti Trainer.
                </p>
              </fieldset>
            )}
            {editingTrainer && (
              <label className="sm:col-span-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  name="isAvailable"
                  defaultChecked={editingTrainer.isAvailable}
                  className="h-4 w-4"
                />
                Tersedia untuk booking
              </label>
            )}
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>
                {busy
                  ? "Menyimpan..."
                  : editingTrainer
                    ? "Simpan Perubahan"
                    : "Buat Akun Trainer"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Konfirmasi hapus trainer: wajib ketik nama trainer */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-trainer-title"
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      >
        <div className="space-y-4 p-6">
          <h2 id="delete-trainer-title" className="text-lg font-bold text-slate-900">
            Hapus trainer?
          </h2>
          <p className="text-sm text-slate-600">
            Akun <span className="font-semibold text-slate-900">{deleteTarget?.fullName}</span> akan
            dinonaktifkan dan tidak bisa login lagi. Ketik nama lengkap trainer untuk konfirmasi.
          </p>
          {deleteError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {deleteError}
            </div>
          )}
          <Input
            type="text"
            aria-label="Ketik nama trainer untuk konfirmasi"
            placeholder={deleteTarget?.fullName}
            autoComplete="off"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => deleteDialogRef.current?.close()}>
              Batal
            </Button>
            <Button
              variant="danger"
              disabled={busy || !deleteTarget || deleteConfirmText.trim() !== deleteTarget.fullName}
              onClick={() => deleteTarget && void handleDeleteTrainer(deleteTarget)}
            >
              {busy ? "Menghapus..." : "Hapus Trainer"}
            </Button>
          </div>
        </div>
      </dialog>

      {/* User Management */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">Daftar Pengguna</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter role">
            {ROLE_FILTERS.map((r) => {
              const active = userPaging.role === r.value;
              return (
                <Link
                  key={r.value}
                  href={userHref({ role: r.value })}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={`inline-flex min-h-[36px] items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {r.label} ({userPaging.counts[r.value] ?? 0})
                </Link>
              );
            })}
          </div>
        </div>

        <form action="/admin" method="get" role="search" className="relative max-w-sm">
          {userPaging.role !== "ALL" && <input type="hidden" name="role" value={userPaging.role} />}
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            key={`${userPaging.role}-${userPaging.q}`}
            type="search"
            name="q"
            aria-label="Cari pengguna"
            placeholder="Cari nama atau email..."
            defaultValue={userPaging.q}
            className="pl-9"
          />
        </form>

        {users.length === 0 ? (
          <p className="text-sm text-slate-500">Tidak ada pengguna yang cocok.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm">
                <div className="min-w-0">
                  <span className="font-bold text-slate-900">{u.fullName}</span>{" "}
                  <Badge tone={u.role === "TRAINER" ? "emerald" : u.role === "ADMIN" ? "amber" : "sky"}>
                    {u.role}
                  </Badge>
                  <p className="truncate text-xs text-slate-500">{u.email}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {userPaging.pageCount > 1 && (
          <nav aria-label="Halaman pengguna" className="flex items-center justify-between gap-3 text-sm">
            {userPaging.page > 1 ? (
              <Link href={userHref({ page: userPaging.page - 1 })} scroll={false} className="font-semibold text-slate-700 hover:underline">
                ← Sebelumnya
              </Link>
            ) : (
              <span />
            )}
            <span className="text-slate-500">
              Halaman {userPaging.page} dari {userPaging.pageCount}
            </span>
            {userPaging.page < userPaging.pageCount ? (
              <Link href={userHref({ page: userPaging.page + 1 })} scroll={false} className="font-semibold text-slate-700 hover:underline">
                Berikutnya →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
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
