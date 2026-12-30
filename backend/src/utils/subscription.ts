// Competências são meses civis em UTC, com limite final exclusivo.
export function monthStart(date: Date) {
  const start = new Date(date);
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

export function monthEnd(date: Date) {
  const end = monthStart(date);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return end;
}

export function presentInvoice<T extends { periodStart: Date }>(invoice: T) {
  return { ...invoice, periodEnd: monthEnd(invoice.periodStart) };
}
