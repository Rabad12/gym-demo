import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import type { AdminLandingRow } from "@/components/admin/admin-types";

export function AdminLanding({ contents }: { contents: AdminLandingRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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

  return (
    <Card className="space-y-4">
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}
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
  );
}
