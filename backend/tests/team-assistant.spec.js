const { EventsService } = require("../dist/services/events.service");
const { AccessService } = require("../dist/services/access.service");

const actor = { role: "PARTICIPANTE", sub: "assistente" };

function setup() {
  const db = {
    event: { findFirst: jest.fn().mockResolvedValue({ coordinatorId: "coord" }) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    participation: { findUnique: jest.fn().mockResolvedValue({ id: "vinculo" }) },
    assignment: { deleteMany: jest.fn() },
    eventAssistant: { deleteMany: jest.fn() },
  };
  return { db, service: new EventsService(db, new AccessService(db)) };
}

test("assistente consulta a lista do coordenador e gerencia a equipe do evento", async () => {
  const { db, service } = setup();
  await service.teamCandidates(actor, "prova");
  expect(db.event.findFirst).toHaveBeenCalledWith({ include: expect.objectContaining({ additionalExamDays: expect.any(Object) }), where: {
    id: "prova", OR: [
      { coordinatorId: actor.sub },
      { assistants: { some: { userId: actor.sub } }, participations: { some: { userId: actor.sub } } },
    ],
  } });
  expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { role: "PARTICIPANTE", participantRosters: { some: { coordinatorId: "coord" } } },
    select: { id: true, name: true, email: true },
  }));
  await service.unassign(actor, "prova", "membro");
  expect(db.assignment.deleteMany).toHaveBeenCalledWith({ where: { participationId: "vinculo" } });
  await service.removeAssistant(actor, "prova", "outro");
  expect(db.eventAssistant.deleteMany).toHaveBeenCalledWith({ where: { eventId: "prova", userId: "outro" } });
});

test("sem designação vigente no evento, a consulta e as alterações são bloqueadas", async () => {
  const { db, service } = setup();
  db.event.findFirst.mockResolvedValue(null);
  for (const action of ["teamCandidates", "unassign", "removeAssistant", "addAssistant",
    "setAssistantFloor", "setCoordinatorSpace", "createParticipant", "addParticipant",
    "deleteParticipant", "updateParticipant", "unassignAssignment"]) {
    await expect(service[action](actor, "outro", "membro")).rejects.toMatchObject({ status: 403 });
  }
  expect(db.user.findMany).not.toHaveBeenCalled();
  expect(db.assignment.deleteMany).not.toHaveBeenCalled();
  expect(db.eventAssistant.deleteMany).not.toHaveBeenCalled();
});
