jest.mock("../dist/services/notice-delivery.service", () => ({ connectedNoticeSender: jest.fn() }));
const { connectedNoticeSender } = require("../dist/services/notice-delivery.service");
const { previewCountReport } = require("../dist/services/count-report.service");
const { PDFDocument } = require("pdf-lib");

const zero = { studentCapacity: 0, studentsPresent: 0, studentsAbsent: 0, studentsIncluded: 0, studentsTransferred: 0 };
function database(lastRoom) {
  return { event: { findUniqueOrThrow: jest.fn().mockResolvedValue({
    venues: [{ floors: [
      { spaces: [{ ...zero, countsRegisteredAt: new Date(), studentCapacity: 23, studentsPresent: 20, studentsAbsent: 3 }] },
      { spaces: [lastRoom] },
    ] }],
  }) } };
}

test.each([
  zero,
  { ...zero, studentCapacity: 5, studentsPresent: 5 },
  { ...zero, countsRegisteredAt: new Date(), studentCapacity: 10, studentsPresent: 11 },
])("aguarda o registro válido da última sala para gerar o PDF", async room => {
  expect(await previewCountReport(database(room), "event")).toEqual({ status: "pending", registered: 1, rooms: 2 });
});

test("gera PDF na conclusão e nas correções sem conectar ao WhatsApp", async () => {
  const room = { ...zero, countsRegisteredAt: new Date() };
  const db = database(room);
  for (const included of [0, 2]) {
    room.studentsIncluded = included;
    const report = await previewCountReport(db, "event");
    expect(report.status).toBe("ready");
    expect((await PDFDocument.load(report.pdf)).getPageCount()).toBe(1);
  }
  expect(connectedNoticeSender).not.toHaveBeenCalled();
});
