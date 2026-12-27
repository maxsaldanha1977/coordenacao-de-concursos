type Absence = { event: string; date?: string | null; operationStatus: string };

export function overviewAbsences<T extends Absence>(rows: readonly T[]): T[] {
  const date = (row: Absence) => row.date?.slice(0, 10) || "9999-12-31";
  return rows.filter(row => row.operationStatus !== "ENCERRADO").sort((first, second) =>
    date(first).localeCompare(date(second)) ||
    first.event.localeCompare(second.event, "pt-BR", { sensitivity: "base" }),
  );
}
