const { ParticipantsService } = require("../dist/services/participants.service");
const { EventsService } = require("../dist/services/events.service");
const actor = { sub: "coord", role: "COORDENADOR" };
const data = { name: "Nome Atual", email: "atual@example.invalid", cpf: "52998224725",
  phone: "5521999991111", pixKeyType: "EMAIL", pixKey: "pix@example.invalid" };

test("o coordenador edita todo o cadastro da sua lista sem redirecionar a recuperação", async () => {
  const db = { coordinatorParticipant: { findUnique: jest.fn().mockResolvedValue({}) },
    user: { findUniqueOrThrow: async () => ({ role: "PARTICIPANTE", phone: "5521999992222", recoveryPhone: null }),
      findUnique: jest.fn(), update: jest.fn().mockResolvedValue({ id: "p", ...data }) } };
  const service = new ParticipantsService(db);
  const saved = await service.update(actor, "p", data);
  expect(require("../dist/utils/audit-user").auditFields(saved)).toEqual(["phone"]);
  expect(db.user.update).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: "p", participantRosters: { some: { coordinatorId: "coord" } } }),
    data: expect.objectContaining({ ...data, recoveryPhone: "5521999992222", coordinatorRecoveryHash: null }),
  }));
  db.coordinatorParticipant.findUnique.mockResolvedValue(null);
  await expect(service.update(actor, "outro", data)).rejects.toThrow(/lista/);
  expect(db.user.update).toHaveBeenCalledTimes(1);
});

test("a edição de equipe usa o contato do cadastro sem gravar dados enviados pela tela antiga", async () => {
  const user = { id: "p", ...data };
  const db = { participation: { findUnique: async () => ({ user, attendance: "FALTOU", assignments: [] }) },
    eventAssistant: { findUnique: async () => null } };
  const service = new EventsService(db, { scoped: async () => ({ coordinatorId: "coord" }) });
  const result = await service.updateParticipant(actor, "e", "p", { phone: "antigo" });
  expect(result.user).toEqual(user);
});
