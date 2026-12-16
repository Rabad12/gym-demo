import { prisma } from "./prisma";
import { createSupabaseAdminClient } from "./supabase/admin";

// Email akun yang sudah dihapus diganti, supaya email aslinya bisa dipakai daftar lagi.
// Riwayat booking dan pembayaran tetap memakai id lama.
export function deletedEmail(userId: string): string {
  return `deleted-${userId}@deleted.invalid`;
}

// Login Supabase dicabut lebih dulu: kalau ini gagal, data di database tidak ikut berubah.
export async function removeSupabaseLogin(userId: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(userId);
  if (error && error.status !== 404) {
    throw new Error(`Gagal menghapus login akun: ${error.message}`);
  }
}

// Akun yang dihapus sebelum perbaikan ini masih memegang email-nya di Supabase.
// Hanya dilepas kalau database sudah menandainya sebagai dihapus.
export async function releaseDeletedEmail(email: string): Promise<boolean> {
  const old = await prisma.user.findUnique({ where: { email } });
  if (!old?.deletedAt) return false;
  await removeSupabaseLogin(old.id);
  await prisma.user.update({ where: { id: old.id }, data: { email: deletedEmail(old.id) } });
  return true;
}
