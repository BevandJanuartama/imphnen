// Ubah canonical (tanpa skema) menjadi URL lengkap yang bisa dibuka dan disalin.
export function fullUrl(canonical: string): string {
  return `https://${canonical}`;
}
