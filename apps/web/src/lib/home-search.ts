/**
 * Locale-free catalog href for a homepage search. The catalog reads `q` from
 * the URL and runs the existing GET /products?q= search; next-intl adds the
 * locale prefix when navigating.
 */
export function catalogSearchHref(rawQuery: string): string {
  const q = rawQuery.trim();
  if (!q) return '/catalog';
  return `/catalog?${new URLSearchParams({ q }).toString()}`;
}
