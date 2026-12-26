type Money = number | string | null;
export interface RpaJob {
  payAmount?: Money;
  rpaFirstAmount?: Money;
  rpaFirstPercent?: Money;
}

export function rpaParts(job?: RpaJob | null) {
  if (job?.payAmount == null) return null;
  const cents = Math.round(Number(job.payAmount) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) return null;
  const percent = job.rpaFirstPercent;
  const fixed = job.rpaFirstAmount;
  if (fixed == null && percent == null) return { first: cents / 100, second: 0 };
  if (fixed != null && percent != null) return null;
  if (![job.payAmount, fixed ?? percent].every(value => /^\d+(\.\d{1,2})?$/.test(String(value)))) return null;
  // A porcentagem é expressa em centésimos. Só a primeira parte é arredondada.
  const first = percent == null ? Math.round(Number(fixed) * 100)
    : Math.round(cents * Math.round(Number(percent) * 100) / 10000);
  if (first <= 0 || first >= cents) return null;
  return { first: first / 100, second: (cents - first) / 100 };
}
