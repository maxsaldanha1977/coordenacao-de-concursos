const { EventsService } = require("../dist/services/events.service");
const actor = { role: "COORDENADOR", sub: "coord" };

function setup() {
  const room = {
    name: "Sala 1", type: "SALA", sectorId: "setor", requiredStaff: 2, studentCapacity: 32,
    hasAdditionalTime: true, studentsPresent: 28, countsRegisteredAt: new Date(), assignments: [{ id: "x" }],
  };
  const source = {
    name: "Escola", address: "Rua A", notes: "Portão 2",
    buildings: [{ id: "predio", name: "Leste" }],
    floors: [{
      id: "andar", name: "Térreo", buildingId: "predio", code: "T",
      sectors: [{ id: "setor", name: "Azul", code: "A" }],
      spaces: [room, { ...room, name: "Coordenação", type: "SALA_COORDENACAO", sectorId: null }],
    }],
  };
  const tx = {
    event: { findFirst: jest.fn().mockResolvedValue({ id: "destino" }) },
    venue: {
      findFirst: jest.fn().mockResolvedValue(source),
      create: jest.fn(async ({ data }) => ({ ...data, id: "nova" })),
    },
    building: { createMany: jest.fn() }, floor: { createMany: jest.fn() },
    sector: { createMany: jest.fn() }, space: { createMany: jest.fn() },
  };
  const db = { $transaction: jest.fn(callback => callback(tx)) };
  return { service: new EventsService(db), tx, source, db };
}

test("clona a hierarquia em uma transação com novos vínculos e sem dados da aplicação anterior", async () => {
  const { service, tx, db } = setup();
  const venue = await service.cloneVenue(actor, "destino", "origem");
  expect(db.$transaction).toHaveBeenCalledTimes(1);
  expect(tx.event.findFirst).toHaveBeenCalledWith({ where: { id: "destino", coordinatorId: actor.sub } });
  expect(tx.venue.findFirst.mock.calls[0][0].where).toEqual({
    id: "origem", eventId: { not: "destino" }, event: { coordinatorId: actor.sub },
  });
  expect(venue).toEqual({ id: "nova", eventId: "destino", name: "Escola", address: "Rua A", notes: "Portão 2" });
  const [building] = tx.building.createMany.mock.calls[0][0].data;
  const [floor] = tx.floor.createMany.mock.calls[0][0].data;
  const [sector] = tx.sector.createMany.mock.calls[0][0].data;
  const [room, office] = tx.space.createMany.mock.calls[0][0].data;
  expect(building.id).not.toBe("predio");
  expect(building.venueId).toBe(venue.id);
  expect(floor).toMatchObject({ buildingId: building.id, venueId: venue.id, code: "T" });
  expect(floor.id).not.toBe("andar");
  expect(sector).toMatchObject({ floorId: floor.id, code: "A" });
  expect(sector.id).not.toBe("setor");
  expect(room).toEqual({
    floorId: floor.id, sectorId: sector.id, name: "Sala 1", type: "SALA", requiredStaff: 2,
    studentCapacity: 32, hasAdditionalTime: true,
  });
  expect(office).toMatchObject({ type: "SALA_COORDENACAO", sectorId: null, floorId: floor.id });
});

test("mantém andares antigos sem prédio visíveis no mapa", async () => {
  const { service, tx, source } = setup();
  source.buildings = [];
  source.floors[0].buildingId = null;
  await service.cloneVenue(actor, "destino", "origem");
  const [building] = tx.building.createMany.mock.calls[0][0].data;
  expect(tx.floor.createMany.mock.calls[0][0].data[0].buildingId).toBe(building.id);
});

test("bloqueia assistentes e unidades ou eventos fora do escopo sem gravar", async () => {
  const { service, tx } = setup();
  await expect(service.cloneVenue({ role: "PARTICIPANTE" }, "e", "v")).rejects.toMatchObject({ status: 403 });
  tx.event.findFirst.mockResolvedValueOnce(null);
  await expect(service.cloneVenue(actor, "e", "v")).rejects.toMatchObject({ status: 403 });
  tx.venue.findFirst.mockResolvedValueOnce(null);
  await expect(service.cloneVenue(actor, "e", "v")).rejects.toMatchObject({ status: 404 });
  expect(tx.venue.create).not.toHaveBeenCalled();
});
