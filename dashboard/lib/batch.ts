// Pembagian batch untuk submit: batch pertama 1-20 (maks 20 per kiriman), lalu 10 per batch.
export type BatchRange = { from: number; to: number; label: string };

export function batchRanges(total: number): BatchRange[] {
  const out: BatchRange[] = [];
  let from = 1;
  let size = 20;
  while (from <= total) {
    const to = Math.min(total, from + size - 1);
    out.push({ from, to, label: `${from}–${to}` });
    from = to + 1;
    size = 10;
  }
  return out;
}
