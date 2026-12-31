const { ProfileService } = require("../dist/services/profile.service");

test("histórico do perfil limita eventos e pagamento ao participante autenticado", async () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-31T01:00:00Z"));
  try {
    const findUniqueOrThrow = jest.fn().mockResolvedValue({ participations: [] });
    const service = new ProfileService({ user: { findUniqueOrThrow } });
    await service.read({ sub: "p1", role: "PARTICIPANTE" });
    const {where, select} = findUniqueOrThrow.mock.calls[0][0];
    expect(where).toEqual({id: "p1"});
    const today = new Date("2026-12-30T00:00:00Z");
    expect(select.participations.where).toEqual({
      attendance: "PRESENTE",
      event: {
        assistants: { none: { userId: "p1" } },
        date: { lt: new Date("2026-12-31T00:00:00Z") },
        OR: [
          { operationStatus: "ENCERRADO" },
          { date: { lt: today }, additionalExamDays: { none: { date: { gte: today } } } },
        ],
      },
    });
    expect(select.participations.select).toEqual({
      paymentDone: true,
      event: { select: {
        id: true, name: true, organizer: true, date: true,
        additionalExamDays: { select: { date: true }, orderBy: { date: "asc" } },
      } },
    });
  } finally {
    jest.useRealTimers();
  }
});

test.each(["MASTER", "COORDENADOR", "RESPONSAVEL_BANCA"])("não inclui histórico em %s", async role => {
  const findUniqueOrThrow = jest.fn().mockResolvedValue({});
  await new ProfileService({user: {findUniqueOrThrow}}).read({sub:"u",role});
  expect(findUniqueOrThrow.mock.calls[0][0].select).not.toHaveProperty("participations");
});
