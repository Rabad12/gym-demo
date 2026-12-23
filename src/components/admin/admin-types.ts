export type RoleFilter = "ALL" | "MEMBER" | "TRAINER" | "ADMIN";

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
