"use client";

import Link from "next/link";
import { useRef } from "react";
import { X } from "lucide-react";
import { formatRupiah } from "@/lib/utils";

export interface TrainerBioInfo {
  id: string;
  fullName: string;
  specialization: string;
  bio: string | null;
  hourlyRate: number;
  photoUrl: string | null;
}

// Untuk pengunjung yang belum login: "Booking Sesi" membuka biodata lengkap trainer.
// Lebar popup dibuat melebar: foto di kiri, teks di kanan (di HP ditumpuk).
export function TrainerBioButton({ trainer }: { trainer: TrainerBioInfo }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = `trainer-bio-${trainer.id}`;

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="inline-flex items-center justify-center rounded-lg bg-[#C8F904] px-4 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors cursor-pointer shrink-0"
      >
        Booking Sesi
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(92vw,44rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      >
        <div className="relative grid gap-5 p-5 sm:grid-cols-[14rem_1fr] sm:p-6">
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => dialogRef.current?.close()}
            className="absolute right-3 top-3 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {trainer.photoUrl && (
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl">
              <img
                src={trainer.photoUrl}
                alt={`Foto ${trainer.fullName}`}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover object-top"
              />
            </div>
          )}

          <div className="flex flex-col pr-8 sm:self-stretch">
            <h3 id={titleId} className="text-4xl font-bold leading-tight text-slate-900">
              {trainer.fullName}
            </h3>
            <p className="mt-2 text-xl font-semibold text-emerald-700">{trainer.specialization}</p>
            {trainer.bio && (
              <p className="mt-1 line-clamp-3 text-base leading-snug text-slate-600">{trainer.bio}</p>
            )}
            <p className="mt-auto text-xl font-bold text-slate-900">
              {formatRupiah(trainer.hourlyRate)}
              <span className="text-sm font-normal text-slate-500"> / jam</span>
            </p>
            <Link
              href="/login"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Masuk untuk booking
            </Link>
          </div>
        </div>
      </dialog>
    </>
  );
}
