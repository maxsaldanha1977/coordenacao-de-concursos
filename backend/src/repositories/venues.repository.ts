import { randomUUID } from "node:crypto";
import { AssignEventParticipantDto, UpdateEventParticipantDto } from "../models/team.dto";
import { Prisma, $Enums } from "@prisma/client";
import { RoomStudentCounts } from "../models/structure.model";

export function findFirstSpaceForSetCoordinatorSpace(
  db: Prisma.TransactionClient,
  b: any,
  id: string,
) {
  return db.space.findFirst({
    where: {
      id: String(b.spaceId || ""),
      type: "SALA_COORDENACAO",
      floor: { venue: { eventId: id } },
    },
    select: { id: true },
  });
}

export function createVenueForAddVenue(db: Prisma.TransactionClient, id: string, b: any) {
  return db.venue.create({
    data: {
      eventId: id,
      name: String(b.name),
      address: b.address ? String(b.address) : undefined,
      notes: b.notes ? String(b.notes) : undefined,
    },
  });
}

export function findVenueToClone(
  tx: Prisma.TransactionClient, sourceId: string, targetEventId: string, coordinatorId: string,
) {
  return tx.venue.findFirst({
    where: { id: sourceId, eventId: { not: targetEventId }, event: { coordinatorId } },
    select: {
      name: true, address: true, notes: true,
      buildings: { select: { id: true, name: true } },
      floors: { select: {
        name: true, code: true, buildingId: true,
        sectors: { select: { id: true, name: true, code: true } },
        spaces: { select: {
          name: true, type: true, sectorId: true, studentCapacity: true,
          requiredStaff: true, hasAdditionalTime: true,
        } },
      } },
    },
  });
}

export async function cloneVenueStructure(
  tx: Prisma.TransactionClient, eventId: string, source: NonNullable<Awaited<ReturnType<typeof findVenueToClone>>>,
) {
  const venue = await tx.venue.create({
    data: { eventId, name: source.name, address: source.address, notes: source.notes },
  });
  const venueId = venue.id;
  const buildingIds = new Map<string | null, string>();
  const buildings: Prisma.BuildingCreateManyInput[] = [];
  const floors: Prisma.FloorCreateManyInput[] = [];
  const sectors: Prisma.SectorCreateManyInput[] = [];
  const spaces: Prisma.SpaceCreateManyInput[] = [];
  for (const building of source.buildings) {
    const id = randomUUID();
    buildingIds.set(building.id, id);
    buildings.push({ id, venueId, name: building.name });
  }
  // Andares antigos sem prédio precisam de um prédio para aparecer no mapa.
  if (source.floors.some(floor => floor.buildingId === null)) {
    const id = randomUUID();
    buildingIds.set(null, id);
    buildings.push({ id, venueId, name: "Prédio A" });
  }
  for (const floor of source.floors) {
    const floorId = randomUUID();
    const buildingId = buildingIds.get(floor.buildingId);
    if (!buildingId) throw new Error("Prédio de origem não pertence à unidade.");
    floors.push({ id: floorId, venueId, buildingId, name: floor.name, code: floor.code });
    const sectorIds = new Map<string, string>();
    for (const sector of floor.sectors) {
      const id = randomUUID();
      sectorIds.set(sector.id, id);
      sectors.push({ id, floorId, name: sector.name, code: sector.code });
    }
    for (const room of floor.spaces) {
      const sectorId = room.sectorId ? sectorIds.get(room.sectorId) : null;
      if (sectorId === undefined) throw new Error("Setor de origem não pertence ao andar.");
      spaces.push({
        floorId, sectorId, name: room.name, type: room.type, requiredStaff: room.requiredStaff,
        studentCapacity: room.studentCapacity, hasAdditionalTime: room.hasAdditionalTime,
      });
    }
  }
  if (buildings.length) await tx.building.createMany({ data: buildings });
  if (floors.length) await tx.floor.createMany({ data: floors });
  if (sectors.length) await tx.sector.createMany({ data: sectors });
  if (spaces.length) await tx.space.createMany({ data: spaces });
  return venue;
}

export function findFirstVenueForUpdateVenue(
  db: Prisma.TransactionClient,
  venueId: string,
  id: string,
) {
  return db.venue.findFirst({
    where: { id: venueId, eventId: id },
  });
}

export function updateVenueForUpdateVenue(db: Prisma.TransactionClient, venueId: string, b: any) {
  return db.venue.update({
    where: { id: venueId },
    data: {
      name: String(b.name).trim(),
      address: b.address ? String(b.address).trim() : null,
      notes: b.notes ? String(b.notes).trim() : null,
    },
  });
}

export function findFirstVenueForDeleteVenue(
  db: Prisma.TransactionClient,
  venueId: string,
  id: string,
) {
  return db.venue.findFirst({
    where: { id: venueId, eventId: id },
  });
}

export function deleteVenueForDeleteVenue(db: Prisma.TransactionClient, venueId: string) {
  return db.venue.delete({ where: { id: venueId } });
}

export function findFirstVenueForAddBuilding(
  db: Prisma.TransactionClient,
  venueId: string,
  id: string,
) {
  return db.venue.findFirst({
    where: { id: venueId, eventId: id },
  });
}

export function createBuildingForAddBuilding(
  db: Prisma.TransactionClient,
  venueId: string,
  name: string,
) {
  return db.building.create({
    data: { venueId, name },
  });
}

export function findFirstBuildingForUpdateBuilding(
  db: Prisma.TransactionClient,
  buildingId: string,
  venueId: string,
  id: string,
) {
  return db.building.findFirst({
    where: { id: buildingId, venueId, venue: { eventId: id } },
  });
}

export function updateBuildingForUpdateBuilding(
  db: Prisma.TransactionClient,
  buildingId: string,
  name: string,
) {
  return db.building.update({
    where: { id: buildingId },
    data: { name },
  });
}

export function findFirstBuildingForDeleteBuilding(
  db: Prisma.TransactionClient,
  buildingId: string,
  venueId: string,
  id: string,
) {
  return db.building.findFirst({
    where: { id: buildingId, venueId, venue: { eventId: id } },
  });
}

export function deleteBuildingForDeleteBuilding(db: Prisma.TransactionClient, buildingId: string) {
  return db.building.delete({ where: { id: buildingId } });
}

export function findFirstBuildingForAddFloor(
  db: Prisma.TransactionClient,
  buildingId: string,
  id: string,
) {
  return db.building.findFirst({
    where: { id: buildingId, venue: { eventId: id } },
  });
}

export function createFloorForAddFloor(
  db: Prisma.TransactionClient,
  building: { id: string; venueId: string; name: string },
  buildingId: string,
  name: string,
  b: any,
) {
  return db.floor.create({
    data: {
      venueId: building.venueId,
      buildingId,
      name,
      code: b.code ? String(b.code).trim() : null,
    },
  });
}

export function findFirstFloorForUpdateFloor(
  db: Prisma.TransactionClient,
  floorId: string,
  buildingId: string,
  id: string,
) {
  return db.floor.findFirst({
    where: { id: floorId, buildingId, building: { venue: { eventId: id } } },
  });
}

export function updateFloorForUpdateFloor(
  db: Prisma.TransactionClient,
  floorId: string,
  name: string,
  b: any,
) {
  return db.floor.update({
    where: { id: floorId },
    data: { name, code: b.code ? String(b.code).trim() : null },
  });
}

export function findFirstFloorForDeleteFloor(
  db: Prisma.TransactionClient,
  floorId: string,
  buildingId: string,
  id: string,
) {
  return db.floor.findFirst({
    where: { id: floorId, buildingId, building: { venue: { eventId: id } } },
  });
}

export function deleteFloorForDeleteFloor(db: Prisma.TransactionClient, floorId: string) {
  return db.floor.delete({ where: { id: floorId } });
}

export function findFirstFloorForAddSector(
  db: Prisma.TransactionClient,
  floorId: string,
  id: string,
) {
  return db.floor.findFirst({
    where: { id: floorId, venue: { eventId: id } },
  });
}

export function createSectorForAddSector(
  db: Prisma.TransactionClient,
  floorId: string,
  name: string,
  b: any,
) {
  return db.sector.create({
    data: { floorId, name, code: b.code ? String(b.code).trim() : null },
  });
}

export function findFirstSectorForUpdateSector(
  db: Prisma.TransactionClient,
  sectorId: string,
  floorId: string,
  id: string,
) {
  return db.sector.findFirst({
    where: { id: sectorId, floorId, floor: { venue: { eventId: id } } },
  });
}

export function updateSectorForUpdateSector(
  db: Prisma.TransactionClient,
  sectorId: string,
  name: string,
  b: any,
) {
  return db.sector.update({
    where: { id: sectorId },
    data: { name, code: b.code ? String(b.code).trim() : null },
  });
}

export function findFirstSectorForDeleteSector(
  db: Prisma.TransactionClient,
  sectorId: string,
  floorId: string,
  id: string,
) {
  return db.sector.findFirst({
    where: { id: sectorId, floorId, floor: { venue: { eventId: id } } },
    include: { _count: { select: { spaces: true } } },
  });
}

export function deleteSectorForDeleteSector(db: Prisma.TransactionClient, sectorId: string) {
  return db.sector.delete({ where: { id: sectorId } });
}

export function findFirstFloorForAddSpace(
  db: Prisma.TransactionClient,
  floorId: string,
  id: string,
) {
  return db.floor.findFirst({
    where: { id: floorId, venue: { eventId: id } },
  });
}

export function createSpaceForAddSpace(
  db: Prisma.TransactionClient,
  floorId: string,
  name: string,
  b: any,
  requiredStaff: number,
  hasAdditionalTime: boolean,
  studentCounts: RoomStudentCounts,
) {
  return db.space.create({
    data: {
      floorId,
      name,
      type: b.type,
      requiredStaff,
      hasAdditionalTime,
      ...(b.type === "SALA" ? studentCounts : {}),
    },
  });
}

export function requireSpaceForAddSpace(
  db: Prisma.TransactionClient,
  space: import("@prisma/client").Space,
) {
  return db.space.findUniqueOrThrow({
    where: { id: space.id },
    include: {
      assignments: {
        include: { function: true },
      },
    },
  });
}

export function findFirstSpaceForUpdateSpace(
  db: Prisma.TransactionClient,
  spaceId: string,
  floorId: string,
  id: string,
) {
  return db.space.findFirst({
    where: { id: spaceId, floorId, floor: { venue: { eventId: id } } },
  });
}

export function updateSpaceForUpdateSpace(
  db: Prisma.TransactionClient,
  spaceId: string,
  name: string,
  b: any,
  requiredStaff: number,
  hasAdditionalTime: boolean,
  studentCounts: RoomStudentCounts,
  resetRegistration: boolean,
) {
  return db.space.update({
    where: { id: spaceId },
    data: {
      sectorId: null,
      name,
      type: b.type,
      requiredStaff,
      hasAdditionalTime,
      ...studentCounts,
      countsRegisteredAt: resetRegistration ? null : undefined,
    },
  });
}

export function findFirstFloorForUpdateFloorRoomStudentCounts(
  db: Prisma.TransactionClient,
  floorId: string,
  id: string,
) {
  return db.floor.findFirst({
    where: { id: floorId, venue: { eventId: id } },
  });
}

export function listSpaceForUpdateFloorRoomStudentCounts(
  db: Prisma.TransactionClient,
  floorId: string,
) {
  return db.space.findMany({
    where: { floorId, type: "SALA" },
  });
}

export function updateSpaceForUpdateFloorRoomStudentCounts(
  db: Prisma.TransactionClient,
  spaceId: string,
  counts: RoomStudentCounts,
) {
  return db.space.update({
    where: { id: spaceId },
    data: {
      countsRegisteredAt: new Date(),
      studentsPresent: counts.studentsPresent,
      studentsAbsent: counts.studentsAbsent,
      studentsIncluded: counts.studentsIncluded,
      studentsTransferred: counts.studentsTransferred,
    },
  });
}

export function findFirstSpaceForDeleteSpace(
  db: Prisma.TransactionClient,
  spaceId: string,
  floorId: string,
  id: string,
) {
  return db.space.findFirst({
    where: { id: spaceId, floorId, floor: { venue: { eventId: id } } },
  });
}

export function deleteSpaceForDeleteSpace(db: Prisma.TransactionClient, spaceId: string) {
  return db.space.delete({ where: { id: spaceId } });
}

export function findFirstSpaceForCreateParticipant(
  db: Prisma.TransactionClient,
  d: AssignEventParticipantDto,
  id: string,
) {
  return db.space.findFirst({
    where: { id: d.spaceId, floor: { venue: { eventId: id } } },
  });
}

export function findFirstSpaceForUpdateParticipant(
  db: Prisma.TransactionClient,
  d: UpdateEventParticipantDto,
  id: string,
) {
  return db.space.findFirst({
    where: { id: d.spaceId, floor: { venue: { eventId: id } } },
  });
}

export function findFirstSpaceForAssign(db: Prisma.TransactionClient, b: any, id: string) {
  return db.space.findFirst({
    where: { id: String(b.spaceId), floor: { venue: { eventId: id } } },
  });
}
