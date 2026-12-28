export type TableAction = "above" | "below" | "left" | "right" | "removeRow" | "removeColumn" | "removeTable";

export function selectedCell(range?: Range): HTMLTableCellElement | null {
  const node = range?.commonAncestorContainer;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node as Element : node?.parentElement;
  return element?.closest<HTMLTableCellElement>("td, th") ?? null;
}

function emptyCell(doc: Document, header: boolean) {
  const cell = doc.createElement(header ? "th" : "td");
  cell.append(doc.createElement("br"));
  return cell;
}

export function newTable(doc: Document, rows: number, columns: number) {
  const table = doc.createElement("table");
  const body = table.createTBody();
  for (let i = 0; i < rows; i++) {
    const row = body.insertRow();
    for (let j = 0; j < columns; j++) row.append(emptyCell(doc, false));
  }
  return table;
}

// Modifique uma cópia para aplicar toda a operação em uma única etapa de desfazer.
export function changeTable(cell: HTMLTableCellElement, action: TableAction) {
  const original = cell.closest("table")!;
  const table = original.cloneNode(true) as HTMLTableElement;
  let rowIndex = cell.closest("tr")!.rowIndex;
  let column = cell.cellIndex;
  const row = table.rows[rowIndex];
  const rows = Array.from(table.rows);
  const width = Math.max(...rows.map(item => item.cells.length));
  if (action === "removeTable" || (action === "removeRow" && rows.length === 1)
    || (action === "removeColumn" && width === 1)) return null;

  const doc = cell.ownerDocument;
  if (action === "removeRow") {
    const section = row.parentElement!;
    row.remove();
    if (!section.children.length) section.remove();
  } else if (action === "above" || action === "below") {
    const added = doc.createElement("tr");
    for (const source of Array.from(row.cells)) {
      const next = emptyCell(doc, source.localName === "th");
      if (source.classList.contains("amount")) next.className = "amount";
      added.append(next);
    }
    if (action === "above") row.before(added);
    else row.after(added);
    rowIndex = added.rowIndex;
  } else {
    if (action === "right") column++;
    for (const item of rows) {
      if (action === "removeColumn") {
        item.cells[column]?.remove();
        if (!item.cells.length) item.append(emptyCell(doc, item.parentElement?.localName === "thead"));
      } else {
        const header = item.parentElement?.localName === "thead";
        while (item.cells.length < column) item.append(emptyCell(doc, header));
        item.insertBefore(emptyCell(doc, header), item.cells.item(column));
      }
    }
  }
  return { table, rowIndex: Math.min(rowIndex, table.rows.length - 1), column };
}
