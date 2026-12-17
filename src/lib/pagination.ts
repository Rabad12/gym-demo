export const BOOKING_PAGE_SIZE = 10;

export function pageCountFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

// Any bad page number in the URL lands on a page that exists.
export function clampPage(raw: string | undefined, pageCount: number): number {
  const page = Number.parseInt(raw ?? "", 10) || 1;
  return Math.min(Math.max(1, page), pageCount);
}
