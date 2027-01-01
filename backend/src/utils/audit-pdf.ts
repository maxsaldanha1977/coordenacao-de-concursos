import { detailText } from "./audit-description";
import type { AuditLog } from "@prisma/client";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type Entry = Pick<AuditLog, "createdAt" | "action" | "details"> & { id?: string; actorName: string; targetName?: string };

export async function auditPdf(rows: Entry[], start: string, end: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Logs do sistema");
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const green = rgb(0.05, 0.38, 0.29);
  const date = (day: string) => day.split("-").reverse().join("/");
  const stamp = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short", timeStyle: "medium", timeZone: "UTC",
  });
  const supported = new Set(mono.getCharacterSet());
  const wrap = (value: string, width: number) => {
    const safe = Array.from(value, c => supported.has(c.codePointAt(0)!) ? c :
      c.split("").map(unit => "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0")).join("")
    ).join("");
    const lines: string[] = [];
    let rest = safe;
    while (rest.length > width) {
      const space = rest.lastIndexOf(" ", width);
      const end = space > 0 ? space : width;
      lines.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    if (rest) lines.push(rest);
    return lines;
  };

  function newPage() {
    const page = pdf.addPage([842, 595]);
    page.drawText("Logs do sistema", { x: 32, y: 546, font: bold, size: 19, color: green });
    page.drawText(date(start) + " a " + date(end) + " (UTC)   |   Registros: " + rows.length,
      { x: 32, y: 524, font: bold, size: 10 });
    page.drawText("Página " + pdf.getPageCount(), { x: 746, y: 546, font: bold, size: 10 });
    page.drawRectangle({ x: 32, y: 483, width: 778, height: 24, color: green });
    ["Data e hora (UTC)", "Usuário", "Ação", "Detalhes"].forEach((title, i) =>
      page.drawText(title, { x: columns[i], y: 492, size: 10, font: bold, color: rgb(1, 1, 1) }));
    return page;
  }

  const columns = [38, 150, 338, 553];
  let page = newPage();
  let y = 466;
  if (!rows.length) page.drawText("Nenhum registro no período.", { x: 38, y, size: 11 });
  for (const row of rows) {
    const cells = [
      [stamp.format(row.createdAt)], wrap(row.actorName, 36),
      wrap(row.action, 41), wrap(detailText(row), 49),
    ];
    const lines = Math.max(...cells.map(cell => cell.length));
    if (y - 11 * (Math.min(lines, 40) - 1) < 34) {
      page = newPage();
      y = 466;
    }
    for (let line = 0; line < lines; line++) {
      if (y < 34) {
        page = newPage();
        y = 466;
        page.drawText("Continuação", { x: 38, y, font: bold, size: 8 });
      }
      cells.forEach((cell, i) => {
        if (cell[line]) page.drawText(cell[line], { x: columns[i], y, font: mono, size: 8.3 });
      });
      y -= 11;
    }
    page.drawLine({ start: { x: 32, y: y + 4 }, end: { x: 810, y: y + 4 },
      thickness: 0.5, color: rgb(0.8, 0.85, 0.84) });
    y -= 7;
  }
  return pdf.save();
}
