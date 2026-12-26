export const RPA_STYLES = `
@page { size: A4 portrait; margin: 18mm; }
* { box-sizing: border-box; }
body { color: #172b4d; font: 13px Arial, sans-serif; margin: 0; }
h1 { font-size: 21px; margin: 0 0 6px; text-align: center; }
.subtitle { color: #526179; margin: 0 0 22px; text-align: center; }
.status { border: 1px solid #94a3b8; font-size: 11px; font-weight: 700; margin: 0 auto 20px; padding: 8px; text-align: center; width: max-content; }
.section { border: 1px solid #cbd5e1; margin: 0 0 14px; padding: 12px; }
.section h2 { font-size: 12px; margin: 0 0 10px; text-transform: uppercase; }
.details { display: grid; gap: 8px 18px; grid-template-columns: 1fr 1fr; }
.details p { margin: 0; overflow-wrap: anywhere; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #94a3b8; padding: 10px; text-align: left; }
th { background: #eef2f7; }
td.amount, tfoot td { text-align: right; white-space: nowrap; }
tfoot th, tfoot td { background: #eef2f7; font-weight: 700; }
.statement { line-height: 1.6; margin: 22px 0 30px; }
.signature { border-top: 1px solid #475569; margin: 42px auto 28px; max-width: 80%; padding-top: 8px; text-align: center; }
.note { color: #526179; font-size: 10px; line-height: 1.5; margin-top: 24px; }
.rpa-document { break-after: page; page-break-after: always; }
.rpa-document:last-child { break-after: auto; page-break-after: auto; }
.section, table, .signature { break-inside: avoid; page-break-inside: avoid; }
@media screen {
  body { margin: 20px auto; max-width: 180mm; padding-inline: 12px; overflow-wrap: anywhere; }
  @media (max-width: 480px) {
    .details { grid-template-columns: 1fr; }
    th, td { padding: 6px; }
  }
  .rpa-document + .rpa-document { margin-top: 36px; }
}
`;
