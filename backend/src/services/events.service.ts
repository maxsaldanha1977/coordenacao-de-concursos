import { annotate, differences, named } from "../utils/audit-operation";
import { AttendanceChangesService } from "./attendance-changes.service";
import { progress, validateVolume, validateEvidence } from "../utils/mailbag-volumes";
import { requireWhatsApp } from "../utils/phone";
import { parseRpaSplit } from "../utils/rpa-split";
import { paymentSnapshot } from "../utils/payment";
import { hasFinancialHistory, lockMembership, recordPayment, removeMembership } from "../repositories/event-history.repository";
import { invitationMessage, noticeFields, noticeMessages } from "../utils/notices";
import type { SendCountReportDto } from "../models/team.dto";
import { listCountAlerts, deliverCountReport, previewCountReport } from "./count-report.service";
import { actionResults, presentStep } from "../utils/coordination-actions";
import * as coordination from "../repositories/coordination.repository";
import type { SessionUser } from "../models/session.model";
import * as checklistRepository from "../repositories/checklist.repository";
import * as eventFunctionsRepository from "../repositories/event-functions.repository";
import * as eventsRepository from "../repositories/events.repository";
import * as mailbagsRepository from "../repositories/mailbags.repository";
import * as teamRepository from "../repositories/team.repository";
import * as venuesRepository from "../repositories/venues.repository";
import { AccessService } from "./access.service";
import {
  AssignEventParticipantDto,
  UpdateEventParticipantDto,
  ChecklistItemDto,
  CoordinationStepsDto,
  UpdateCoordinationStepDto,
  CoordinationPhaseDto,
} from "../models/team.dto";
import { Db } from "../repositories/database.repository";
import { EventExpenseDto, EventDto, EventScheduleDetailsDto } from "../models/events.dto";
import {
  Injectable,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { InviteEventParticipantDto } from "../models/invitation.dto";
import { Prisma } from "@prisma/client";
import { deliverPaymentNotice } from "./notice-delivery.service";
import {
  getCoordinatorFunctions,
  resolveAssistantFloorSelection,
  replaceAssistantFloorAssignments,
} from "./structure.service";
import { organizerCatalog } from "../utils/organizers";
import {
  hasAllRoomCounts,
  parseRoomStudentCounts,
  roomStudentOccupancy,
  roomCountError,
  parseSpaceHasAdditionalTime,
  isSpaceType,
  defaultFunctionNameForSpace,
  parseFunctionPayAmount,
  parseAssignmentAdditionalPay,
} from "../utils/structure";
import { randomBytes, createHash } from "node:crypto";
import type { ScheduledEvent } from "../models/schedule.model";
import { scheduledEventDays, eventsOverlap, normalizeExamSchedule } from "../utils/schedule";
import {
  whatsappRecipient,
  coordinatorInstanceName,
  evolutionInstance,
  evolutionOwnerNumber,
  prepareWhatsAppInvitation,
} from "./whatsapp-invitations.service";

// Campos de compatibilidade da API, derivados dos vínculos atuais.
function presentAssignment<T extends { space: { hasAdditionalTime: boolean } }>(row: T) {
  return { ...row, additionalTime: row.space.hasAdditionalTime };
}

function presentAssistant<T extends { floorAssignments: { floorId: string; floor: unknown }[] }>(row: T) {
  const first = row.floorAssignments[0];
  return { ...row, floorId: first?.floorId ?? null, floor: first?.floor ?? null };
}

function teamContact({ id, name, email, phone, cpf }: {
  id: string; name: string; email: string; phone: string | null; cpf: string | null;
}) {
  return { id, name, email, phone, cpf };
}

@Injectable()
export class EventsService {
  constructor(
    private db: Db,
    private api: AccessService,
    private readonly attendanceChanges: AttendanceChangesService = new AttendanceChangesService(),
  ) {}

  private async requireAssignable(tx: Prisma.TransactionClient, participationId: string) {
    const member = await teamRepository.lockForAllocation(tx, participationId);
    if (!member) throw new ConflictException("Este participante já saiu da equipe.");
    if (member.attendance === "FALTOU")
      throw new ConflictException("Confirme a presença do participante antes de alocá-lo.");
  }

  private async ensureNoScheduleConflict(event: any, userId: string) {
    if (!event.date) return;
    const dates = scheduledEventDays(event)
      .map(({ date }) => date.toISOString().slice(0, 10))
      .sort();
    const end = new Date(`${dates.at(-1)}T23:59:59.999Z`);
    const existing = await teamRepository.listParticipationForEnsureNoScheduleConflict(
      this.db,
      userId,
      event,
      end,
    );
    const conflict = existing.find((participation) => eventsOverlap(event, participation.event));
    if (conflict)
      throw new ConflictException(
        "Este participante já está alocado em outro evento no mesmo horário.",
      );
  }

  async organizers(actor: SessionUser) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const events = await eventsRepository.listOrganizerNames(this.db, actor.sub);
    return organizerCatalog(events);
  }

  async list(actor: SessionUser) {
    if (actor.role === "MASTER")
      throw new ForbiddenException("O perfil master não tem acesso aos dados dos eventos");
    const rows = await eventsRepository.listVisibleEvents(this.db, actor.sub);
    return rows.map((e) => {
      const isCoordinator = e.coordinatorId === actor.sub;
      const isAssistant = e.assistants.some((a) => a.userId === actor.sub) && e.participations.some(p => p.userId === actor.sub);
      const mine = e.participations.filter((p) => p.userId === actor.sub);
      if (!isCoordinator && !isAssistant)
        return {
          id: e.id,
          name: e.name,
          organizer: e.organizer,
          date: e.date,
          scheduleDetails: e.scheduleDetails,
          assistants: [],
          venues: [],
          functions: [],
          checklist: [],
          coordinationSteps: [],
          coordinationPhases: [],
          participations: mine.map((p) => ({
            id: p.id,
            eventId: p.eventId,
            userId: p.userId,
            attendance: p.attendance === "FALTOU" ? "FALTOU" : "PRESENTE",
            user: { id: p.user.id, name: p.user.name },
            assignments: p.assignments.map((a) => ({
              id: a.id,
              function: { id: a.function.id, name: a.function.name },
              arrivalTime: a.arrivalTime,
              space: {
                id: a.space.id,
                name: a.space.name,
                type: a.space.type,
                sector: a.space.sector?.name || "Área geral",
                floor: a.space.floor.name,
                floorCode: a.space.floor.code,
                building: a.space.floor.building?.name || "Prédio A",
                venue: a.space.floor.venue.name,
              },
            })),
          })),
        };
      const results = actionResults(e);
      const { funding, expenses, mailbags, lastNoticeResult, ...event } = e;
      const teamIds = new Set(e.participations.map(member => member.userId));
      return {
        ...event,
        ...(isCoordinator ? { managementBudget: funding?.managementBudget ?? null, expenses } : {}),
        teamArrivalLabel: noticeFields(e).chegadaEquipe,
        coordinationSteps: e.coordinationSteps.map(step => presentStep(step, results)),
        assistants: e.assistants.filter(a => teamIds.has(a.userId)).map((a) => {
          const firstFloor = a.floorAssignments[0]?.floor;
          return {
            userId: a.userId,
            function: a.function,
            floorId: a.floorAssignments[0]?.floorId ?? null,
            floorIds: a.floorAssignments.map((assignment) => assignment.floorId),
            allFloors: a.allFloors,
            user: a.user,
            floors: a.floorAssignments.map(({ floor }) => ({
              id: floor.id,
              name: floor.name,
              venue: floor.venue.name,
              building: floor.building?.name || "Prédio A",
            })),
            floor: firstFloor
              ? {
                  id: firstFloor.id,
                  name: firstFloor.name,
                  venue: firstFloor.venue.name,
                  building: firstFloor.building?.name || "Prédio A",
                }
              : null,
          };
        }),
        participations: e.participations.map((p: any) => {
          return {
            ...p,
            assignments: p.assignments.map(presentAssignment),
            attendance: p.attendance === "FALTOU" ? "FALTOU" : "PRESENTE",
            paymentSnapshot: isCoordinator ? p.paymentSnapshot : undefined,
            user: isCoordinator ? p.user : teamContact(p.user),
          };
        }),
      };
    });
  }

  async create(actor: SessionUser, d: EventDto) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const { date, paymentDate, scheduleDetails, rsvpLeadDays, ...rest } = d;
    if (rest.venueWhatsapp) rest.venueWhatsapp = requireWhatsApp(rest.venueWhatsapp);
    const exam = normalizeExamSchedule(date, scheduleDetails);
    const coordinatorFunctions = await getCoordinatorFunctions(this.db, actor.sub);
    const result = await eventsRepository.createEvent(
      this.db,
      rest,
      rsvpLeadDays,
      exam,
      paymentDate,
      actor.sub,
      coordinatorFunctions,
    );
    this.attendanceChanges.publishRooms(actor.sub);
    return result;
  }

  private async requireExpenseOwner(actor: SessionUser, id: string) {
    if (actor.role !== "COORDENADOR" || !await eventsRepository.findFirstEventForUpdate(this.db, id, actor.sub))
      throw new ForbiddenException("Acesso negado ao evento");
  }

  async addExpense(actor: SessionUser, id: string, data: EventExpenseDto) {
    await this.requireExpenseOwner(actor, id);
    return eventsRepository.addExpense(this.db, id, data.description.trim(), data.amount);
  }

  async reverseExpense(actor: SessionUser, id: string, expenseId: string) {
    await this.requireExpenseOwner(actor, id);
    const result = await eventsRepository.reverseExpense(this.db, id, expenseId);
    if (!result.count) throw new BadRequestException("Despesa inexistente ou já estornada.");
    return result;
  }

  async update(actor: SessionUser, id: string, d: EventDto) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const event = await eventsRepository.eventForScheduleUpdate(this.db, id, actor.sub);
    if (!event) throw new ForbiddenException("Acesso negado ao evento");
    const { date, paymentDate, scheduleDetails, rsvpLeadDays, ...rest } = d;
    if (rest.venueWhatsapp) rest.venueWhatsapp = requireWhatsApp(rest.venueWhatsapp);
    const previousSchedule = event.scheduleDetails as EventScheduleDetailsDto | null;
    const exam = normalizeExamSchedule(
      date,
      scheduleDetails
        ? {
            ...scheduleDetails,
            additionalDays: scheduleDetails.additionalDays ?? previousSchedule?.additionalDays,
          }
        : (previousSchedule ?? undefined),
    );
    const next = { ...event, ...rest, date: exam.date, scheduleDetails: exam.schedule ?? null };
    const timing = (value: ScheduledEvent) => JSON.stringify([value.date, value.scheduleDetails, value.teamArrival,
      value.teamDeparture, value.entryTime, value.exitNormal, value.exitExtra]);
    if (exam.date && timing(event) !== timing(next)) {
      const otherEvents = await teamRepository.listOtherSchedules(this.db, id);
      if (otherEvents.some(other => eventsOverlap(next, other)))
        throw new ConflictException("A nova agenda coincide com outra escala da equipe. Revise os horários.");
    }
    const result = await eventsRepository.updateEvent(this.db, id, rest, rsvpLeadDays, exam, paymentDate);
    this.attendanceChanges.publishRooms(actor.sub);
    return annotate(result, differences(event, result));
  }

  async setCoordinatorSpace(actor: SessionUser, id: string, b: any) {
    await this.api.scoped(actor, id);
    const space = await venuesRepository.findFirstSpaceForSetCoordinatorSpace(this.db, b, id);
    if (!space) throw new BadRequestException("Selecione uma sala de coordenação deste evento");
    return annotate(await eventsRepository.updateEventForSetCoordinatorSpace(this.db, id, space), [named("Espaço", space.name)]);
  }

  async remove(actor: SessionUser, id: string) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const event = await eventsRepository.findFirstEventForRemove(this.db, id, actor.sub);
    if (!event) throw new ForbiddenException("Acesso negado ao evento");
    if (
      event.operationStatus !== "NAO_INICIADO" ||
      (await mailbagsRepository.countMailbagForRemove(this.db, id)) > 0
    )
      throw new BadRequestException(
        "Eventos iniciados ou com histórico de malotes não podem ser excluídos",
      );
    await this.db.$transaction(async (tx) => {
      if (await hasFinancialHistory(tx, [id]))
        throw new ConflictException("Eventos com histórico financeiro não podem ser excluídos.");
      await teamRepository.deleteManyAssignmentForRemove(tx, id);
      await eventsRepository.deleteEventForRemove(tx, id);
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate({ id }, [named("Evento", event.name)]);
  }

  async addVenue(actor: SessionUser, id: string, b: any) {
    await this.api.scoped(actor, id);
    return venuesRepository.createVenueForAddVenue(this.db, id, b);
  }

  async cloneVenue(actor: SessionUser, id: string, sourceVenueId: string) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const result = await this.db.$transaction(async tx => {
      const target = await eventsRepository.findFirstEventForUpdate(tx, id, actor.sub);
      if (!target) throw new ForbiddenException("Acesso negado ao evento de destino.");
      const source = await venuesRepository.findVenueToClone(tx, sourceVenueId, id, actor.sub);
      if (!source) throw new NotFoundException("Unidade indisponível. Selecione outro evento da sua coordenação.");
      return venuesRepository.cloneVenueStructure(tx, id, source);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    this.attendanceChanges.publishRooms(actor.sub);
    return result;
  }

  async updateVenue(actor: SessionUser, id: string, venueId: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const venue = await venuesRepository.findFirstVenueForUpdateVenue(this.db, venueId, id);
    if (!venue) throw new ForbiddenException("Local não pertence ao evento");
    if (!String(b.name || "").trim()) throw new BadRequestException("Informe o nome do local");
    const result = await venuesRepository.updateVenueForUpdateVenue(this.db, venueId, b);
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate(result, differences(venue, result));
  }

  async deleteVenue(actor: SessionUser, id: string, venueId: string) {
    const event = await this.api.scoped(actor, id);
    const venue = await venuesRepository.findFirstVenueForDeleteVenue(this.db, venueId, id);
    if (!venue) throw new ForbiddenException("Local não pertence ao evento");
    await this.db.$transaction(async (tx) => {
      await teamRepository.deleteManyAssignmentForDeleteVenue(tx, venueId);
      await venuesRepository.deleteVenueForDeleteVenue(tx, venueId);
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate({ id: venueId }, [named("Local", venue.name)]);
  }

  async addBuilding(actor: SessionUser, id: string, venueId: string, b: any) {
    await this.api.scoped(actor, id);
    const unit = await venuesRepository.findFirstVenueForAddBuilding(this.db, venueId, id);
    if (!unit) throw new ForbiddenException("Unidade não pertence ao evento");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do prédio");
    return venuesRepository.createBuildingForAddBuilding(this.db, venueId, name);
  }

  async updateBuilding(
    actor: SessionUser,
    id: string,
    venueId: string,
    buildingId: string,
    b: any,
  ) {
    const event = await this.api.scoped(actor, id);
    const building = await venuesRepository.findFirstBuildingForUpdateBuilding(
      this.db,
      buildingId,
      venueId,
      id,
    );
    if (!building) throw new ForbiddenException("Prédio não pertence à unidade");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do prédio");
    const result = await venuesRepository.updateBuildingForUpdateBuilding(this.db, buildingId, name);
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate(result, differences(building, result));
  }

  async deleteBuilding(actor: SessionUser, id: string, venueId: string, buildingId: string) {
    const event = await this.api.scoped(actor, id);
    const building = await venuesRepository.findFirstBuildingForDeleteBuilding(
      this.db,
      buildingId,
      venueId,
      id,
    );
    if (!building) throw new ForbiddenException("Prédio não pertence à unidade");
    await this.db.$transaction(async (tx) => {
      await teamRepository.deleteManyAssignmentForDeleteBuilding(tx, buildingId);
      await venuesRepository.deleteBuildingForDeleteBuilding(tx, buildingId);
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate({ id: buildingId }, [named("Prédio", building.name)]);
  }

  async addFloor(actor: SessionUser, id: string, buildingId: string, b: any) {
    await this.api.scoped(actor, id);
    const building = await venuesRepository.findFirstBuildingForAddFloor(this.db, buildingId, id);
    if (!building) throw new ForbiddenException("Prédio não pertence ao evento");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do pavimento");
    return venuesRepository.createFloorForAddFloor(this.db, building, buildingId, name, b);
  }

  async updateFloor(actor: SessionUser, id: string, buildingId: string, floorId: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const floor = await venuesRepository.findFirstFloorForUpdateFloor(
      this.db,
      floorId,
      buildingId,
      id,
    );
    if (!floor) throw new ForbiddenException("Pavimento não pertence ao prédio");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do pavimento");
    const result = await venuesRepository.updateFloorForUpdateFloor(this.db, floorId, name, b);
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate(result, differences(floor, result));
  }

  async deleteFloor(actor: SessionUser, id: string, buildingId: string, floorId: string) {
    const event = await this.api.scoped(actor, id);
    const floor = await venuesRepository.findFirstFloorForDeleteFloor(
      this.db,
      floorId,
      buildingId,
      id,
    );
    if (!floor) throw new ForbiddenException("Pavimento não pertence ao prédio");
    await this.db.$transaction(async (tx) => {
      await teamRepository.deleteManyAssignmentForDeleteFloor(tx, floorId);
      await venuesRepository.deleteFloorForDeleteFloor(tx, floorId);
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate({ id: floorId }, [named("Andar", floor.name)]);
  }

  async addSector(actor: SessionUser, id: string, floorId: string, b: any) {
    await this.api.scoped(actor, id);
    const floor = await venuesRepository.findFirstFloorForAddSector(this.db, floorId, id);
    if (!floor) throw new ForbiddenException("Andar não pertence ao evento");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do setor ou área");
    return venuesRepository.createSectorForAddSector(this.db, floorId, name, b);
  }

  async updateSector(actor: SessionUser, id: string, floorId: string, sectorId: string, b: any) {
    await this.api.scoped(actor, id);
    const sector = await venuesRepository.findFirstSectorForUpdateSector(
      this.db,
      sectorId,
      floorId,
      id,
    );
    if (!sector) throw new ForbiddenException("Setor não pertence ao andar");
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome do setor ou área");
    const updated = await venuesRepository.updateSectorForUpdateSector(this.db, sectorId, name, b);
    return annotate(updated, differences(sector, updated));
  }

  async deleteSector(actor: SessionUser, id: string, floorId: string, sectorId: string) {
    await this.api.scoped(actor, id);
    const sector = await venuesRepository.findFirstSectorForDeleteSector(
      this.db,
      sectorId,
      floorId,
      id,
    );
    if (!sector) throw new ForbiddenException("Setor não pertence ao andar");
    if (sector._count.spaces)
      throw new BadRequestException("Mova ou exclua os ambientes deste setor antes de excluí-lo");
    await venuesRepository.deleteSectorForDeleteSector(this.db, sectorId);
    return annotate({ id: sectorId }, [named("Setor", sector.name)]);
  }

  private async requireVacancy(tx: Prisma.TransactionClient, spaceId: string, assignmentId?: string) {
    const space = await teamRepository.lockSpaceCapacity(tx, spaceId);
    if (!space) throw new ConflictException("Ambiente indisponível.");
    const occupied = await teamRepository.countAssignmentForUpdateSpace(tx, spaceId, assignmentId);
    if (occupied >= space.requiredStaff)
      throw new ConflictException("O ambiente não tem vagas disponíveis.");
  }

  async addSpace(actor: SessionUser, id: string, floorId: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const floor = await venuesRepository.findFirstFloorForAddSpace(this.db, floorId, id);
    if (!floor) throw new ForbiddenException("Andar não pertence ao evento");
    const studentCounts = parseRoomStudentCounts(b);
    if (b.type === "SALA" && roomStudentOccupancy(studentCounts) < 0)
      throw new BadRequestException(
        "O número de transferidos não pode superar o total de alunos da sala.",
      );
    const requiredStaff = b.type === "SALA_COORDENACAO" ? 0 : Number(b.requiredStaff);
    const hasAdditionalTime = parseSpaceHasAdditionalTime(b.type, b.hasAdditionalTime);
    if (
      !isSpaceType(b.type) ||
      !Number.isInteger(requiredStaff) ||
      requiredStaff < 0 ||
      !String(b.name || "").trim()
    )
      throw new BadRequestException("Tipo de ambiente ou fiscais inválidos");
    if (b.type === "SALA_COORDENACAO" && b.participationId)
      throw new BadRequestException("Salas de coordenação não podem ter participantes alocados.");
    const name = String(b.name).trim();
    const result = await this.db.$transaction(async (tx) => {
      let participation: any = null;
      let jobFunction: any = null;
      if (b.participationId) {
        participation = await teamRepository.findFirstParticipationForAddSpace(tx, b, id);
        if (!participation)
          throw new BadRequestException(
            "O participante selecionado não está cadastrado neste evento",
          );
        await this.requireAssignable(tx, participation.id);
        const assistant = await teamRepository.findEventAssistantForAddSpace(tx, id, participation);
        if (assistant) {
          await teamRepository.deleteManyAssignmentForAddSpace(tx, participation);
          participation = null;
        } else if (participation.assignments.length)
          throw new BadRequestException(
            "O participante já possui uma alocação. Escolha outro participante ou crie o ambiente sem alocar agora.",
          );
        if (participation) await this.ensureNoScheduleConflict(event, participation.userId);
        if (participation) {
          const compatibleFunctions = await eventFunctionsRepository.listJobFunctionForAddSpace(
            tx,
            id,
            b,
          );
          const preferredName = defaultFunctionNameForSpace(b.type);
          jobFunction =
            compatibleFunctions.find(
              (fn) =>
                fn.name.toLocaleLowerCase("pt-BR") === preferredName.toLocaleLowerCase("pt-BR"),
            ) ||
            compatibleFunctions[0] ||
            null;
          if (!jobFunction)
            throw new BadRequestException(
              "Adicione ao evento uma função compatível com este tipo de ambiente antes de alocar o membro.",
            );
        }
      }
      const space = await venuesRepository.createSpaceForAddSpace(
        tx,
        floorId,
        name,
        b,
        requiredStaff,
        hasAdditionalTime,
        studentCounts,
      );
      if (participation && jobFunction) {
        await this.requireVacancy(tx, space.id);
        await teamRepository.createAssignmentForAddSpace(tx, participation, space, jobFunction);
      }
      const saved = await venuesRepository.requireSpaceForAddSpace(tx, space);
      return {
        ...saved,
        assignments: saved.assignments.map(row => ({ ...row, additionalTime: saved.hasAdditionalTime })),
      };
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate(result, [
      named("Andar", floor.name), "Equipe necessária: " + result.requiredStaff,
      "Capacidade: " + result.studentCapacity, result.hasAdditionalTime ? "Tempo adicional" : "",
    ]);
  }

  async updateSpace(actor: SessionUser, id: string, floorId: string, spaceId: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const space = await venuesRepository.findFirstSpaceForUpdateSpace(
      this.db,
      spaceId,
      floorId,
      id,
    );
    if (!space) throw new ForbiddenException("Ambiente não pertence ao andar");
    const studentCounts = parseRoomStudentCounts(b, space);
    if (b.type === "SALA" && roomStudentOccupancy(studentCounts) < 0)
      throw new BadRequestException(
        "O número de transferidos não pode superar o total de alunos da sala.",
      );
    const requiredStaff = b.type === "SALA_COORDENACAO" ? 0 : Number(b.requiredStaff);
    const hasAdditionalTime = parseSpaceHasAdditionalTime(b.type, b.hasAdditionalTime);
    if (
      !isSpaceType(b.type) ||
      !Number.isInteger(requiredStaff) ||
      requiredStaff < 0 ||
      !String(b.name || "").trim()
    )
      throw new BadRequestException("Informe ambiente, tipo e quantidade de fiscais válidos");
    if (b.type === "SALA_COORDENACAO" && b.participationId)
      throw new BadRequestException("Salas de coordenação não podem ter participantes alocados.");
    if (b.type === "SALA_COORDENACAO") {
      const assignmentCount = await teamRepository.countAssignmentForUpdateSpace(this.db, spaceId);
      if (assignmentCount)
        throw new BadRequestException(
          "Desaloque os participantes antes de definir este ambiente como sala de coordenação.",
        );
    }
    if (space.type !== b.type) {
      const currentAssignments = await teamRepository.listAssignmentForUpdateSpace(
        this.db,
        spaceId,
      );
      if (
        currentAssignments.some(
          (assignment) => assignment.function.coordinatorFunction?.spaceType !== b.type,
        )
      )
        throw new BadRequestException(
          "Altere ou remova as alocações incompatíveis antes de mudar o tipo do ambiente.",
        );
    }
    const name = String(b.name).trim();
    const result = await this.db.$transaction(async (tx) => {
      const updated = await venuesRepository.updateSpaceForUpdateSpace(
        tx,
        spaceId,
        name,
        b,
        requiredStaff,
        hasAdditionalTime,
        studentCounts,
        space.type !== b.type || space.studentCapacity !== studentCounts.studentCapacity ||
          space.studentsPresent !== studentCounts.studentsPresent || space.studentsAbsent !== studentCounts.studentsAbsent ||
          space.studentsIncluded !== studentCounts.studentsIncluded || space.studentsTransferred !== studentCounts.studentsTransferred,
      );
      if (await teamRepository.countAssignmentForUpdateSpace(tx, spaceId) > requiredStaff)
        throw new ConflictException("Desaloque os participantes excedentes antes de reduzir as vagas.");
      if (hasAdditionalTime !== space.hasAdditionalTime)
        await teamRepository.clearAdditionalPay(tx, spaceId);
      if (b.participationId) {
        const participation = await teamRepository.findFirstParticipationForUpdateSpace(tx, b, id);
        if (!participation)
          throw new BadRequestException(
            "O participante selecionado não está cadastrado neste evento",
          );
        await this.requireAssignable(tx, participation.id);
        const assistant = await teamRepository.findEventAssistantForUpdateSpace(
          tx,
          id,
          participation,
        );
        if (assistant) {
          await teamRepository.deleteManyAssignmentForUpdateSpace(tx, participation);
          return updated;
        }
        if (participation.assignments.length)
          throw new BadRequestException(
            "O participante já possui uma alocação. Escolha outro participante.",
          );
        await this.ensureNoScheduleConflict(event, participation.userId);
        const compatibleFunctions = await eventFunctionsRepository.listJobFunctionForUpdateSpace(
          tx,
          id,
          updated,
        );
        const preferredName = defaultFunctionNameForSpace(updated.type);
        const jobFunction =
          compatibleFunctions.find(
            (fn) => fn.name.toLocaleLowerCase("pt-BR") === preferredName.toLocaleLowerCase("pt-BR"),
          ) ||
          compatibleFunctions[0] ||
          null;
        if (!jobFunction)
          throw new BadRequestException(
            "Adicione ao evento uma função compatível com este tipo de ambiente antes de alocar o membro.",
          );
        await this.requireVacancy(tx, updated.id);
        await teamRepository.createAssignmentForUpdateSpace(
          tx,
          participation,
          updated,
          jobFunction,
        );
      }
      return updated;
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate(result, differences(space, result));
  }

  async countAlerts(actor: SessionUser, includeProgress = false) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    return listCountAlerts(this.db, actor.sub, includeProgress);
  }

  async sendCountReport(actor: SessionUser, id: string, body: SendCountReportDto) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const result = await deliverCountReport(this.db, actor.sub, id, body);
    this.attendanceChanges.publishRooms(actor.sub);
    return result;
  }

  async updateFloorRoomStudentCounts(actor: SessionUser, id: string, floorId: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const floor = await venuesRepository.findFirstFloorForUpdateFloorRoomStudentCounts(
      this.db,
      floorId,
      id,
    );
    if (!floor) throw new ForbiddenException("Andar não pertence ao evento");
    if (!Array.isArray(b?.rooms))
      throw new BadRequestException("Informe os quantitativos de cada sala.");
    const rooms = await venuesRepository.listSpaceForUpdateFloorRoomStudentCounts(this.db, floorId);
    if (!b.rooms.length && rooms.length)
      throw new BadRequestException("Preencha pelo menos uma sala deste andar.");
    const roomsById = new Map(rooms.map((space) => [space.id, space]));
    const entriesById = new Map<string, any>();
    for (const entry of b.rooms) {
      const spaceId = String(entry?.spaceId || "");
      if (!roomsById.has(spaceId) || entriesById.has(spaceId))
        throw new BadRequestException("A lista contém uma sala inválida ou duplicada.");
      entriesById.set(spaceId, entry);
    }
    const updates = rooms.filter(space => entriesById.has(space.id)).map((space) => {
      const entry = entriesById.get(space.id);
      if (!hasAllRoomCounts(entry))
        throw new BadRequestException(`Em ${space.name}, preencha os quatro quantitativos. Informe 0 quando não houver candidatos na categoria.`);
      const counts = parseRoomStudentCounts({ ...entry, studentCapacity: space.studentCapacity });
      const error = roomCountError(counts);
      if (error) throw new BadRequestException(`Em ${space.name}, ${error}`);
      return { spaceId: space.id, counts };
    });
    if (!updates.length) return b.includeReport === true
      ? { rooms: [], report: { status: "pending", registered: 0, rooms: 0 } } : [];
    const saved = await this.db.$transaction(
      updates.map(({ spaceId, counts }) =>
        venuesRepository.updateSpaceForUpdateFloorRoomStudentCounts(this.db, spaceId, counts),
      ),
    );
    this.attendanceChanges.publishRooms(event.coordinatorId);
    const notes = [named("Andar", floor.name), "Salas registradas: " + saved.length];
    for (const room of saved) {
      notes.push([named("Sala", room.name), ...differences(roomsById.get(room.id)!, room)].filter(Boolean).join(", "));
    }
    if (b.includeReport !== true) return annotate(saved, notes);
    const report = await previewCountReport(this.db, id).catch(() => ({ status: "unavailable" }));
    return annotate({ rooms: saved, report }, notes);
  }

  async deleteSpace(actor: SessionUser, id: string, floorId: string, spaceId: string) {
    const event = await this.api.scoped(actor, id);
    const space = await venuesRepository.findFirstSpaceForDeleteSpace(
      this.db,
      spaceId,
      floorId,
      id,
    );
    if (!space) throw new ForbiddenException("Espaço não pertence ao evento");
    await this.db.$transaction(async (tx) => {
      await teamRepository.deleteManyAssignmentForDeleteSpace(tx, spaceId);
      await venuesRepository.deleteSpaceForDeleteSpace(tx, spaceId);
    });
    this.attendanceChanges.publishRooms(event.coordinatorId);
    return annotate({ id: spaceId }, [named("Espaço", space.name)]);
  }

  async functionCatalog(actor: SessionUser, id: string) {
    const event = await this.api.scoped(actor, id);
    return (await getCoordinatorFunctions(this.db, event.coordinatorId)).filter(
      (jobFunction) => jobFunction.active,
    );
  }

  async addFunction(actor: SessionUser, id: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const coordinatorFunctionId = String(b.coordinatorFunctionId || "").trim();
    const coordinatorFunction = await eventsRepository.findFirstCoordinatorFunctionForAddFunction(
      this.db,
      coordinatorFunctionId,
      event,
    );
    if (!coordinatorFunction)
      throw new BadRequestException("Selecione uma função ativa do catálogo do coordenador.");
    const payAmount = parseFunctionPayAmount(b.payAmount);
    try {
      return await eventFunctionsRepository.createJobFunctionForAddFunction(
        this.db, id, coordinatorFunctionId, coordinatorFunction, payAmount, parseRpaSplit(b, payAmount),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new ConflictException("Esta função já foi adicionada a este evento.");
      throw error;
    }
  }

  async updateFunction(actor: SessionUser, id: string, functionId: string, b: any) {
    await this.api.scoped(actor, id);
    const fn = await eventFunctionsRepository.findFirstJobFunctionForUpdateFunction(
      this.db,
      functionId,
      id,
    );
    if (!fn) throw new ForbiddenException("Função não pertence ao evento");
    const payAmount = parseFunctionPayAmount(b.payAmount);
    const active = typeof b.active === "boolean" ? b.active : undefined;
    const updated = await eventFunctionsRepository.updateJobFunctionForUpdateFunction(
      this.db,
      functionId,
      payAmount,
      parseRpaSplit(b, payAmount === undefined ? fn.payAmount : payAmount, fn),
      active,
    );
    return annotate(updated, differences(fn, updated));
  }

  async deleteFunction(actor: SessionUser, id: string, functionId: string) {
    await this.api.scoped(actor, id);
    const fn = await eventFunctionsRepository.findFirstJobFunctionForDeleteFunction(
      this.db,
      functionId,
      id,
    );
    if (!fn) throw new ForbiddenException("Função não pertence ao evento");
    const result = await this.db.$transaction(async (tx) => {
      if (await teamRepository.countAssistantsForFunction(tx, id, functionId))
        throw new ConflictException("Função vinculada a assistente. Altere a designação antes de excluir.");
      const deletedAssignments = await teamRepository.deleteManyAssignmentForDeleteFunction(
        tx,
        functionId,
      );
      await eventFunctionsRepository.deleteJobFunctionForDeleteFunction(tx, functionId);
      return {
        id: functionId,
        removedAssignments: deletedAssignments.count,
      };
    });
    return annotate(result, [named("Função", fn.name), "Alocações removidas: " + result.removedAssignments]);
  }

  async inviteParticipant(actor: SessionUser, eventId: string, dto: InviteEventParticipantDto) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const event = await this.api.scoped(actor, eventId);
    if (event.coordinatorId !== actor.sub) throw new ForbiddenException();
    if (event.operationStatus === "ENCERRADO")
      throw new ConflictException("Não é possível convidar para um evento encerrado.");
    if (!dto.functionId) throw new BadRequestException("Selecione uma função ativa deste evento.");
    const job = await eventFunctionsRepository.findFirstJobFunctionForAssign(this.db, dto, eventId);
    if (!job) throw new BadRequestException("Selecione uma função ativa deste evento.");
    const offer = { functionId: job.id, ...noticeFields(event, [{ function: job }]) };
    const participant = await eventsRepository.findFirstUserForInviteParticipant(this.db, dto);
    if (!participant) throw new NotFoundException("Participante não encontrado.");

    const participantId = dto.participantId;
    const key = { eventId, participantId };
    const participation = await teamRepository.findParticipationForInviteParticipant(this.db, eventId, participantId);
    if (participation)
      throw new ConflictException("O participante já faz parte da equipe deste evento.");

    const recipient = whatsappRecipient(participant.phone);
    if (!recipient)
      throw new BadRequestException("O participante não pode receber o convite por WhatsApp.");

    const [account, master] = await Promise.all([
      eventsRepository.requireUserForInviteParticipant(this.db, actor.sub),
      eventsRepository.findMasterInvitationUrl(this.db),
    ]);
    const instanceName = coordinatorInstanceName(actor.sub);
    const sender = account.whatsappSenderPhone;
    const personal = whatsappRecipient(account.phone);
    if (!sender || !personal || sender === personal)
      throw new BadRequestException(
        "Configure um número exclusivo para envio em Meu perfil → WhatsApp.",
      );
    const instance = await evolutionInstance(instanceName);
    if (instance?.connectionStatus !== "open" || evolutionOwnerNumber(instance.ownerJid) !== sender)
      throw new ServiceUnavailableException(
        "Conecte o número de envio em Meu perfil → WhatsApp antes de convidar.",
      );
    const send = prepareWhatsAppInvitation(this.db, actor.sub, master?.whatsappInvitationUrl);
    const code = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(code).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const replaced =
      await eventsRepository.updateManyEventParticipantInvitationForInviteParticipant(
        this.db,
        key,
        now,
        tokenHash,
        expiresAt,
        offer,
      );
    if (!replaced.count) {
      try {
        await eventsRepository.createEventParticipantInvitationForInviteParticipant(
          this.db,
          key,
          tokenHash,
          expiresAt,
          offer,
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
          throw new ConflictException(
            "Já existe um convite válido para esse participante neste evento.",
          );
        throw error;
      }
    }
    try {
      const message = invitationMessage(noticeMessages(event.noticeMessages).invitation, {
        ...offer,
        nome: participant.name,
        evento: event.name,
        coordenador: account.name,
      });
      await send(recipient, message, code);
    } catch (error) {
      await eventsRepository.deleteManyEventParticipantInvitationForInviteParticipant(
        this.db,
        tokenHash,
      );
      throw error;
    }
    return { expiresAt };
  }

  async teamCandidates(actor: SessionUser, id: string) {
    const event = await this.api.scoped(actor, id);
    return teamRepository.teamCandidates(this.db, event.coordinatorId);
  }

  async addParticipant(actor: SessionUser, id: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const user = await eventsRepository.findFirstUserForAddParticipant(this.db, b, event.coordinatorId);
    if (!user)
      throw new ForbiddenException("O participante não está na sua lista de participantes");
    return this.db.$transaction(tx => teamRepository.ensureParticipation(tx, id, user.id));
  }

  async createParticipant(actor: SessionUser, id: string, d: AssignEventParticipantDto) {
    const event = await this.api.scoped(actor, id);
    const user = await eventsRepository.findFirstUserForCreateParticipant(
      this.db,
      d,
      event.coordinatorId,
      id,
    );
    if (!user)
      throw new ForbiddenException(
        "O participante precisa estar na sua lista ou confirmar o convite para este evento",
      );
    const space = await venuesRepository.findFirstSpaceForCreateParticipant(this.db, d, id);
    if (!space) throw new BadRequestException("Selecione um espaço deste evento");
    if (space.type === "SALA_COORDENACAO")
      throw new BadRequestException("Salas de coordenação não aceitam participantes alocados.");
    const additionalPay = parseAssignmentAdditionalPay(space, d);
    const selectedFunction =
      await eventFunctionsRepository.findFirstJobFunctionForCreateParticipant(
        this.db,
        id,
        d,
        space,
      );
    if (!selectedFunction)
      throw new BadRequestException(
        "Selecione uma função ativa compatível com o tipo do ambiente.",
      );
    const existingParticipation = await teamRepository.findParticipationForCreateParticipant(
      this.db,
      id,
      user,
    );
    if (existingParticipation && await teamRepository.findEventAssistantForCreateParticipant(this.db, id, user))
      throw new BadRequestException("Assistentes da coordenação não podem ser alocados em ambientes.");
    if (existingParticipation?.assignments.length)
      throw new ConflictException("Este participante já está alocado neste evento.");
    await this.ensureNoScheduleConflict(event, user.id);
    const jobFunction = selectedFunction;
    const result = await this.db.$transaction(async (tx) => {
      const participation = await teamRepository.ensureParticipation(tx, id, user.id);
      await this.requireAssignable(tx, participation.id);
      await this.requireVacancy(tx, space.id);
      const assignment = await teamRepository.createAssignmentForCreateParticipant(
        tx,
        participation,
        space,
        jobFunction,
        additionalPay,
      );
      return { participation, assignment };
    });
    return annotate({
      user: event.coordinatorId === actor.sub ? user : teamContact(user),
      participation: {
        ...result.participation,
        assignments: [presentAssignment(result.assignment)],
      },
    }, [named("Espaço", space.name), named("Função", jobFunction.name)]);
  }

  async addAssistant(actor: SessionUser, id: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const participation = await teamRepository.findParticipationForAddAssistant(this.db, id, b);
    if (!participation)
      throw new BadRequestException(
        "O assistente precisa estar cadastrado como participante do evento",
      );
    await this.ensureNoScheduleConflict(event, participation.userId);
    const job = b.functionId ? await eventFunctionsRepository.findFirstJobFunctionForAssign(this.db, b, id) : null;
    if (b.functionId && job?.coordinatorFunction?.spaceType !== "ANDAR")
      throw new BadRequestException("Escolha uma função ativa de andar deste evento.");
    const floorSelection = await resolveAssistantFloorSelection(this.db, id, b);
    return this.db.$transaction(async (tx) => {
      await this.requireAssignable(tx, participation.id);
      await teamRepository.deleteManyAssignmentForAddAssistant(tx, participation);
      await teamRepository.upsertEventAssistantForAddAssistant(
        tx,
        id,
        participation,
        floorSelection,
        job?.id ?? null,
      );
      await replaceAssistantFloorAssignments(tx, id, participation.userId, floorSelection.floorIds);
      return presentAssistant(await teamRepository.requireEventAssistantForAddAssistant(tx, id, participation));
    });
  }

  async setAssistantFloor(actor: SessionUser, id: string, userId: string, b: any) {
    await this.api.scoped(actor, id);
    const participation = await teamRepository.findParticipationForSetAssistantFloor(
      this.db,
      id,
      userId,
    );
    if (!participation)
      throw new BadRequestException(
        "O assistente precisa estar cadastrado como participante do evento",
      );
    const assistant = await teamRepository.findEventAssistantForSetAssistantFloor(
      this.db,
      id,
      userId,
    );
    if (!assistant)
      throw new BadRequestException("O participante não está designado como assistente");
    const floorSelection = await resolveAssistantFloorSelection(this.db, id, b);
    return this.db.$transaction(async (tx) => {
      await this.requireAssignable(tx, participation.id);
      await teamRepository.deleteManyAssignmentForSetAssistantFloor(tx, participation);
      await teamRepository.updateEventAssistantForSetAssistantFloor(tx, id, userId, floorSelection);
      await replaceAssistantFloorAssignments(tx, id, userId, floorSelection.floorIds);
      return presentAssistant(await teamRepository.requireEventAssistantForSetAssistantFloor(tx, id, userId));
    });
  }

  async removeAssistant(actor: SessionUser, id: string, userId: string) {
    await this.api.scoped(actor, id);
    await teamRepository.deleteManyEventAssistantForRemoveAssistant(this.db, id, userId);
    return { userId };
  }

  async retryCredentials(actor: SessionUser, id: string, userId: string) {
    await this.api.scoped(actor, id);
    const p = await teamRepository.findParticipationForRetryCredentials(this.db, id, userId);
    if (!p || p.user.role !== "PARTICIPANTE")
      throw new BadRequestException("Participante não está vinculado a este evento");
    const assistant = await teamRepository.findEventAssistantForRetryCredentials(
      this.db,
      id,
      userId,
    );
    if (!assistant)
      throw new ForbiddenException(
        "Somente assistentes da coordenação podem receber credenciais de acesso",
      );
    return { sent: false, message: "O titular deve usar Esqueci minha senha na tela de login para receber uma senha provisória pelo WhatsApp." };
  }

  async updateParticipant(
    actor: SessionUser,
    id: string,
    userId: string,
    d: UpdateEventParticipantDto,
  ) {
    const event = await this.api.scoped(actor, id);
    const participation = await teamRepository.findParticipationForUpdateParticipant(
      this.db,
      id,
      userId,
    );
    if (!participation)
      throw new ForbiddenException("Participante não está vinculado a este evento");
    const assistant = await teamRepository.findEventAssistantForUpdateParticipant(
      this.db,
      id,
      userId,
    );
    const absent = participation.attendance === "FALTOU";
    if (absent && (d.spaceId || d.functionId || d.floorId || d.floorIds?.length || d.allFloors))
      throw new ConflictException("Confirme a presença do participante antes de alocá-lo.");
    const space = assistant || absent
      ? null
      : await venuesRepository.findFirstSpaceForUpdateParticipant(this.db, d, id);
    const jobFunction = assistant || absent
      ? null
      : await eventFunctionsRepository.findFirstJobFunctionForUpdateParticipant(this.db, d, id);
    if (!assistant && !absent && (!space || !jobFunction))
      throw new BadRequestException("Selecione um espaço e uma função ativa deste evento");
    if (!assistant && space?.type === "SALA_COORDENACAO")
      throw new BadRequestException("Salas de coordenação não aceitam participantes alocados.");
    if (!assistant && space && jobFunction?.coordinatorFunction?.spaceType !== space.type)
      throw new BadRequestException(
        "A função selecionada não é compatível com o tipo do ambiente.",
      );
    if (!assistant && !absent) await this.ensureNoScheduleConflict(event, userId);
    const owner = event.coordinatorId === actor.sub;
    const user = owner ? participation.user : teamContact(participation.user);
    const membership = { ...participation, user: { cpf: participation.user.cpf } };
    if (absent) return annotate({ user, participation: membership }, ["Participante ausente, sem alocação"]);
    if (assistant) {
      const floorSelection = await resolveAssistantFloorSelection(this.db, id, d);
      await this.db.$transaction(async (tx) => {
        await this.requireAssignable(tx, participation.id);
        await teamRepository.updateEventAssistantForUpdateParticipant(
          tx,
          id,
          userId,
          floorSelection,
        );
        await replaceAssistantFloorAssignments(tx, id, userId, floorSelection.floorIds);
        await teamRepository.deleteManyAssignmentForUpdateParticipant(tx, participation);
      });
      return annotate({
        user,
        participation: { ...membership, assignments: [] },
      }, ["Assistente da coordenação", "Andares designados: " + floorSelection.floorIds.length]);
    }
    const additionalPay = parseAssignmentAdditionalPay(space, d);
    const updatedAssignment = await this.db.$transaction(async (tx) => {
      await this.requireAssignable(tx, participation.id);
      await this.requireVacancy(tx, space!.id, participation.assignments[0]?.id);
      let assignment;
      if (participation.assignments[0])
        assignment = await teamRepository.updateAssignmentForUpdateParticipant(
          tx,
          participation,
          space,
          jobFunction,
          d,
          additionalPay,
        );
      else
        assignment = await teamRepository.createAssignmentForUpdateParticipant(
          tx,
          participation,
          space,
          jobFunction,
          d,
          additionalPay,
        );
      return assignment;
    });
    const assignments = [presentAssignment(updatedAssignment)];
    const previous = participation.assignments[0];
    return annotate({
      user,
      participation: { ...membership, assignments },
    }, [
      named("Espaço", space!.name), named("Função", jobFunction!.name),
      ...(previous ? differences(previous, updatedAssignment) : ["Nova alocação"]),
    ]);
  }

  async deleteParticipant(actor: SessionUser, id: string, userId: string) {
    await this.api.scoped(actor, id);
    const participation = await teamRepository.findParticipationForDeleteParticipant(
      this.db,
      id,
      userId,
    );
    if (!participation)
      throw new ForbiddenException("Participante não está vinculado a este evento");
    await this.db.$transaction(async (tx) => {
      await removeMembership(tx, participation, actor.sub, "DESLIGAMENTO");
    });
    return { userId };
  }

  async unassign(actor: SessionUser, id: string, userId: string) {
    await this.api.scoped(actor, id);
    const participation = await teamRepository.findParticipationForUnassign(this.db, id, userId);
    if (!participation)
      throw new BadRequestException("Participante não está vinculado a este evento");
    await teamRepository.deleteManyAssignmentForUnassign(this.db, participation);
    return { userId, assignments: [] };
  }

  async unassignAssignment(actor: SessionUser, id: string, assignmentId: string) {
    await this.api.scoped(actor, id);
    const assignment = await teamRepository.findFirstAssignmentForUnassignAssignment(
      this.db,
      assignmentId,
      id,
    );
    if (!assignment)
      throw new BadRequestException("A alocação não pertence a este evento ou já foi removida");
    await teamRepository.deleteAssignmentForUnassignAssignment(this.db, assignment);
    return annotate({
      id: assignment.id,
      participationId: assignment.participationId,
      userId: assignment.participation.userId,
    }, [named("Espaço", assignment.space?.name), named("Função", assignment.function?.name)]);
  }

  async assign(actor: SessionUser, id: string, b: any) {
    const event = await this.api.scoped(actor, id);
    const participation = await teamRepository.findFirstParticipationForAssign(this.db, b, id);
    const space = await venuesRepository.findFirstSpaceForAssign(this.db, b, id);
    const fn = await eventFunctionsRepository.findFirstJobFunctionForAssign(this.db, b, id);
    if (!participation || !space || !fn)
      throw new ForbiddenException(
        "Atribuição precisa usar participante, espaço e função ativa do mesmo evento",
      );
    if (space.type === "SALA_COORDENACAO")
      throw new BadRequestException("Salas de coordenação não aceitam participantes alocados.");
    if (fn.coordinatorFunction?.spaceType !== space.type)
      throw new BadRequestException(
        "A função selecionada não é compatível com o tipo do ambiente.",
      );
    const assistant = await teamRepository.findEventAssistantForAssign(this.db, id, participation);
    if (assistant) {
      await teamRepository.deleteManyAssignmentForAssign(this.db, participation);
      throw new BadRequestException(
        "Assistente da coordenação atua somente na unidade e no andar, sem alocação em ambiente.",
      );
    }
    if (participation.assignments.length)
      throw new BadRequestException(
        "Cada participante pode ter somente uma alocação por evento. Edite a alocação existente.",
      );
    await this.ensureNoScheduleConflict(event, participation.userId);
    const additionalPay = parseAssignmentAdditionalPay(space, b);
    return this.db.$transaction(async tx => {
      await this.requireAssignable(tx, participation.id);
      await this.requireVacancy(tx, space.id);
      const assignment = await teamRepository.createAssignmentForAssign(tx, participation, space, fn, b, additionalPay);
      return annotate({ ...assignment, additionalTime: space.hasAdditionalTime },
        [named("Espaço", space.name), named("Função", fn.name)], participation.userId);
    });
  }

  async dashboard(actor: SessionUser, id: string) {
    await this.api.scoped(actor, id);
    const e = await eventsRepository.requireEventForDashboard(this.db, id);
    const floors = e.venues.flatMap((v) => v.buildings.flatMap((b) => b.floors));
    const spaces = floors.flatMap((f) => f.spaces);
    const staffSpaces = spaces.filter((space) => space.type !== "SALA_COORDENACAO");
    const needed = staffSpaces.reduce((s, x) => s + x.requiredStaff, 0);
    const assigned = new Set(
      staffSpaces.flatMap((x) => x.assignments.map((a) => a.participationId)),
    ).size;
    return {
      event: e.name,
      participantsNeeded: needed,
      participantsAssigned: assigned,
      spaces: staffSpaces.map((x) => {
        const count = new Set(x.assignments.map((a) => a.participationId)).size;
        return {
          id: x.id,
          name: x.name,
          type: x.type,
          sector: x.sector?.name || "Área geral",
          needed: x.requiredStaff,
          assigned: count,
          status: count >= x.requiredStaff ? "COMPLETE" : count ? "PARTIAL" : "EMPTY",
        };
      }),
      checklist: {
        total: e.checklist.length,
        checked: e.checklist.filter((x) => x.checked).length,
        pending: e.checklist.filter((x) => !x.checked).length,
      },
      absent: e.participations
        .filter((p) => p.attendance === "FALTOU")
        .map((p) => ({
          participant: p.user.name,
          event: e.name,
          date: e.date,
          assignments: p.assignments.map((a) => ({
            function: a.function.name,
            arrivalTime: a.arrivalTime,
            space: `${a.space.floor.venue.name} · ${a.space.floor.building?.name || "Prédio A"} · ${a.space.floor.name} · ${a.space.sector?.name || "Área geral"} · ${a.space.name}`,
          })),
        })),
    };
  }

  async addItem(actor: SessionUser, id: string, b: any) {
    await this.api.scoped(actor, id);
    return checklistRepository.createChecklistItemForAddItem(this.db, id, b);
  }

  async savePhase(actor: SessionUser, id: string, prefix: string, data: CoordinationPhaseDto) {
    await this.api.scoped(actor, id);
    return coordination.savePhase(this.db, id, prefix, {
      title: data.title.trim(), time: data.time.trim(), group: data.group, position: data.position,
    });
  }

  async deletePhase(actor: SessionUser, id: string, prefix: string, expectedSteps: number) {
    await this.api.scoped(actor, id);
    return this.db.$transaction(async tx => {
      const removed = await coordination.removePhase(tx, id, prefix);
      if (removed.steps !== expectedSteps)
        throw new ConflictException("Os passos da etapa mudaram. Atualize o roteiro antes de excluir.");
      if (!removed.steps && !removed.phases) throw new NotFoundException("Etapa não encontrada neste evento.");
      return { prefix, steps: removed.steps };
    });
  }

  private validateStep(input: UpdateCoordinationStepDto) {
    if ((!input.action || input.action === "none") && (input.automatic || input.showResult))
      throw new BadRequestException("Selecione uma ação para exibir o resultado ou concluir automaticamente.");
  }

  async addSteps(actor: SessionUser, id: string, body: CoordinationStepsDto) {
    await this.api.scoped(actor, id);
    body.steps.forEach(step => this.validateStep(step));
    return coordination.insert(this.db, id, body.steps);
  }

  async editStep(actor: SessionUser, id: string, stepId: string, input: UpdateCoordinationStepDto) {
    await this.api.scoped(actor, id);
    this.validateStep(input);
    const result = await coordination.edit(this.db, id, stepId, input);
    if (!result.count) throw new NotFoundException("Passo não encontrado neste evento.");
    return { id: stepId, description: input.description.trim() };
  }

  async deleteStep(actor: SessionUser, id: string, stepId: string) {
    await this.api.scoped(actor, id);
    const result = await coordination.remove(this.db, id, stepId);
    if (!result.count) throw new NotFoundException("Passo não encontrado neste evento.");
    return { id: stepId };
  }

  async toggleStep(actor: SessionUser, id: string, stepId: string) {
    await this.api.scoped(actor, id);
    const [step] = await coordination.toggle(this.db, id, stepId);
    if (!step) throw new NotFoundException("Passo manual não encontrado neste evento.");
    return step;
  }

  async updateItem(actor: SessionUser, id: string, itemId: string, d: ChecklistItemDto) {
    await this.api.scoped(actor, id);
    const item = await checklistRepository.findFirstChecklistItemForUpdateItem(this.db, itemId, id);
    if (!item) throw new ForbiddenException("Item não pertence ao evento");
    const updated = await checklistRepository.updateChecklistItemForUpdateItem(this.db, itemId, d);
    return annotate(updated, differences(item, updated));
  }

  async deleteItem(actor: SessionUser, id: string, itemId: string) {
    await this.api.scoped(actor, id);
    const item = await checklistRepository.findFirstChecklistItemForDeleteItem(this.db, itemId, id);
    if (!item) throw new ForbiddenException("Item não pertence ao evento");
    await checklistRepository.deleteChecklistItemForDeleteItem(this.db, itemId);
    return { id: itemId };
  }

  async toggle(actor: SessionUser, id: string, itemId: string) {
    await this.api.scoped(actor, id);
    const i = await checklistRepository.requireFirstChecklistItemForToggle(this.db, itemId, id);
    return checklistRepository.updateChecklistItemForToggle(this.db, itemId, i);
  }

  async presence(actor: SessionUser, id: string, b: any) {
    const event = await this.api.scoped(actor, id);
    if (
      actor.role !== "COORDENADOR" &&
      !(await teamRepository.findEventAssistantForPresence(this.db, id, actor.sub))
    )
      throw new ForbiddenException();
    if (!["PRESENTE", "FALTOU"].includes(b?.attendance))
      throw new BadRequestException("Status inválido");
    const { updated, assistants } = await this.db.$transaction(async tx => {
      const updated = await teamRepository.updateParticipationForPresence(tx, id, b, actor.sub);
      if (updated.attendance === "FALTOU") await teamRepository.releaseAllocation(tx, updated);
      return { updated, assistants: await teamRepository.eventAssistantIds(tx, id) };
    });
    this.attendanceChanges.publish(event.coordinatorId, updated.userId, assistants);
    return annotate(updated, updated.attendance === "FALTOU" ? ["Participante sem alocação após a falta"] : []);
  }

  async payment(actor: SessionUser, id: string, userId: string, b: any) {
    await this.api.scoped(actor, id);
    if (
      actor.role !== "COORDENADOR" &&
      !(await teamRepository.findEventAssistantForPayment(this.db, id, actor.sub))
    )
      throw new ForbiddenException();
    if (typeof b.paymentDone !== "boolean")
      throw new BadRequestException("Informe o status do pagamento");

    if (Object.keys(b).some(key => key !== "paymentDone"))
      throw new BadRequestException("Informe apenas o status do pagamento.");

    const { updated, deliveryId, before, history } = await this.db.$transaction(async (tx) => {
      await lockMembership(tx, id, userId);
      const before = await teamRepository.findParticipationForPayment(tx, id, userId);
      if (!before) throw new BadRequestException("Participação não encontrada");
      if (b.paymentDone && before.attendance === "FALTOU")
        throw new ConflictException({
          code: "PARTICIPANT_ABSENT",
          message: "Pagamento bloqueado. O participante está ausente neste evento.",
        });
      if (before.paymentDone === b.paymentDone)
        throw new ConflictException("O status já foi alterado. Atualize a lista de pagamentos.");
      let history;
      if (!b.paymentDone) {
        history = await recordPayment(tx, before.id, actor.sub, "ESTORNO");
      }
      const changed = await teamRepository.updateManyParticipationForPayment(tx, before, {
        paymentDone: b.paymentDone, paymentSnapshot: b.paymentDone ? paymentSnapshot(before, actor.sub) : null,
      });
      const updated = await teamRepository.requireParticipationForPayment(tx, before);
      const delivery =
        changed.count && b.paymentDone
          ? await eventsRepository.createNotificationDeliveryForPayment(tx, id, userId)
          : null;
      if (b.paymentDone) history = await recordPayment(tx, before.id, actor.sub, "PAGO");
      return { updated, deliveryId: delivery?.id, before, history };
    });
    let notificationSent = true;
    if (deliveryId) {
      try {
        notificationSent = await deliverPaymentNotice(this.db, { ...before, paymentSnapshot: updated.paymentSnapshot }, deliveryId);
      } catch {
        notificationSent = false;
      }
    }
    return {
      ...updated,
      paymentSnapshot: actor.role === "COORDENADOR" ? updated.paymentSnapshot : undefined,
      history: actor.role === "COORDENADOR" ? history : undefined,
      notificationSent,
    };
  }

  async retryPaymentNotification(actor: SessionUser, id: string, userId: string) {
    await this.api.scoped(actor, id);
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const participation = await teamRepository.findParticipationForRetryPaymentNotification(
      this.db,
      id,
      userId,
    );
    if (!participation?.paymentDone)
      throw new BadRequestException("O pagamento precisa estar marcado como realizado");
    let log = await eventsRepository.findFirstNotificationDeliveryForRetryPaymentNotification(
      this.db,
      id,
      userId,
    );
    if (log)
      log = await eventsRepository.updateNotificationDeliveryForRetryPaymentNotification(
        this.db,
        log,
      );
    else
      log = await eventsRepository.createNotificationDeliveryForRetryPaymentNotification(
        this.db,
        id,
        userId,
      );
    const sent = await deliverPaymentNotice(this.db, participation, log.id);
    return {
      sent,
      ...(sent
        ? {}
        : { message: "O pagamento continua salvo. O WhatsApp ainda não confirmou o envio." }),
    };
  }

  async notificationStatus(actor: SessionUser, id: string) {
    const event = await eventsRepository.findFirstEventForNotificationStatus(
      this.db,
      id,
      actor.sub,
    );
    if (!event) throw new ForbiddenException();
    return eventsRepository.listNotificationDeliveryForNotificationStatus(this.db, id);
  }

  async openEvent(actor: SessionUser, id: string) {
    await this.api.scoped(actor, id);
    const e = await eventsRepository.requireEventForOpenEvent(this.db, id);
    if (e.operationStatus !== "NAO_INICIADO")
      throw new BadRequestException("O evento já foi iniciado ou encerrado");
    const updated = await eventsRepository.updateEventForOpenEvent(this.db, id);
    this.attendanceChanges.publishRooms(e.coordinatorId);
    return updated;
  }

  async reopenEvent(actor: SessionUser, id: string) {
    await this.api.scoped(actor, id);
    const e = await eventsRepository.requireEventForReopenEvent(this.db, id);
    if (e.operationStatus !== "ENCERRADO")
      throw new BadRequestException("Somente uma operação encerrada pode voltar ao status inicial");
    const updated = await eventsRepository.updateEventForReopenEvent(this.db, id);
    this.attendanceChanges.publishRooms(e.coordinatorId);
    return updated;
  }

  private requireMailbags(event: { mailbagsEnabled: boolean }) {
    if (event.mailbagsEnabled === false)
      throw new ConflictException("O uso de malotes está desativado neste evento.");
  }

  async getMailbags(actor: SessionUser, id: string, archived = false) {
    this.requireMailbags(await this.api.scoped(actor, id));
    const bags = await mailbagsRepository.listMailbagForGetMailbags(this.db, id, archived);
    const ids = new Set(bags.flatMap(bag => bag.checks.map(check => check.userId)));
    const authors = await mailbagsRepository.listCheckAuthors(this.db, ids);
    const names = new Map(authors.map(author => [author.id, author.name]));
    return bags.map(bag => ({
      ...bag, checks: bag.checks.map(check => ({ ...check, authorName: names.get(check.userId) })),
    }));
  }

  async restartMailbags(actor: SessionUser, id: string, stage: string, checkIds: string[]) {
    await this.api.scoped(actor, id);
    if (stage !== "ABERTURA" && stage !== "FECHAMENTO")
      throw new BadRequestException("Etapa de malotes inválida.");
    return this.db.$transaction(async tx => {
      const event = await mailbagsRepository.lockOperation(tx, id);
      this.requireMailbags(event);
      if (event.operationStatus !== "EM_ANDAMENTO")
        throw new BadRequestException("A operação precisa estar em andamento.");
      const checks = event.mailbags.flatMap(bag => bag.checks);
      if (stage === "ABERTURA" && checks.some(c => c.stage === "FECHAMENTO"))
        throw new ConflictException("Reinicie o envio antes de reiniciar o recebimento.");
      const current = checks.filter(c => c.stage === stage);
      const expected = new Set(Array.isArray(checkIds) ? checkIds : []);
      if (!current.length || current.length !== expected.size || current.some(c => !expected.has(c.id)))
        throw new ConflictException("As conferências mudaram. Atualize a página antes de reiniciar.");
      return mailbagsRepository.archiveChecks(tx, id, stage, actor.sub);
    });
  }

  async updateMailbagCheck(actor: SessionUser, id: string, bagId: string, checkId: string, b: any) {
    await this.api.scoped(actor, id);
    const event = await eventsRepository.requireEventForUpdateMailbagCheck(this.db, id);
    const bag = await mailbagsRepository.findFirstMailbagForUpdateMailbagCheck(this.db, bagId, id);
    if (!bag) throw new ForbiddenException("Malote não pertence a este evento");
    const check = await mailbagsRepository.findFirstMailbagCheckForUpdateMailbagCheck(
      this.db,
      checkId,
      bag,
    );
    if (!check) throw new ForbiddenException("Conferência não pertence a este malote");
    const closingCheck = await mailbagsRepository.findClosingCheck(this.db, bag);
    if (event.operationStatus !== "ENCERRADO" && !closingCheck)
      throw new BadRequestException("A edição fica disponível depois do fechamento do malote");
    if (!["INTEGRO", "VIOLADO", "AUSENTE"].includes(b.sealStatus))
      throw new BadRequestException("Informe um estado válido para o lacre");
    const observation = String(b.observation || "").trim();
    const occurrence = check.stage === "FECHAMENTO" ? String(b.occurrence || "").trim() : "";
    const photoData = b.photoData === undefined ? check.photoData : b.photoData;
    const visualConfirmed =
      b.visualConfirmed === undefined ? check.visualConfirmed : b.visualConfirmed === true;
    const sealPhotoData = b.sealPhotoData === undefined ? check.sealPhotoData : b.sealPhotoData;
    if (check.volumeCode || sealPhotoData)
      validateEvidence(photoData, sealPhotoData, visualConfirmed);
    if (photoData && !String(photoData).startsWith("data:image/"))
      throw new BadRequestException("A foto da conferência é inválida");
    if (check.stage === "ABERTURA" && (!photoData || !visualConfirmed))
      throw new BadRequestException(
        "A conferência de abertura precisa manter foto e confirmação visual",
      );
    if (check.stage === "FECHAMENTO" && !occurrence && (!photoData || !visualConfirmed))
      throw new BadRequestException(
        "Informe uma foto com confirmação visual ou registre uma ocorrência",
      );
    if (check.stage === "FECHAMENTO") {
      const opening = await mailbagsRepository.findOpeningCheck(this.db, bag);
      if (
        opening &&
        opening.sealStatus !== b.sealStatus &&
        !observation
      )
        throw new BadRequestException("Descreva a divergência do lacre");
    }
    const reason = String(b.correctionReason || "").trim();
    if (!reason) throw new BadRequestException("Informe a justificativa da correção.");
    return this.db.$transaction(async tx => {
      this.requireMailbags(await mailbagsRepository.lockOperation(tx, id));
      const latest = await mailbagsRepository.lockLatestCheck(tx, bag, check);
      if (latest?.id !== check.id) throw new ConflictException("Conferência já corrigida. Atualize o malote.");
      return mailbagsRepository.updateMailbagCheckForUpdateMailbagCheck(
        tx, check, actor.sub, reason, check.sealId, { ...b, sealPhotoData }, observation, occurrence, photoData, visualConfirmed,
      );
    });
  }

  async addMailbag(actor: SessionUser, id: string, b: any) {
    await this.api.scoped(actor, id);
    return this.recordVolume(id, actor.sub, b);
  }

  async closeMailbagCheck(actor: SessionUser, id: string, bagId: string, b: any) {
    await this.api.scoped(actor, id);
    return this.recordVolume(id, actor.sub, b, bagId);
  }

  private recordVolume(id: string, userId: string, b: any, bagId?: string) {
    if (!["INTEGRO", "VIOLADO", "AUSENTE"].includes(b.sealStatus))
      throw new BadRequestException("Informe um estado válido para o lacre.");
    validateEvidence(b.photoData, b.sealPhotoData, b.visualConfirmed);
    return this.db.$transaction(async tx => {
      const event = await mailbagsRepository.lockOperation(tx, id);
      this.requireMailbags(event);
      if (event.operationStatus !== "EM_ANDAMENTO")
        throw new BadRequestException("O evento não está em andamento");
      validateVolume(event.mailbags, bagId ? "FECHAMENTO" : "ABERTURA", b.labelId);
      if (!bagId) return mailbagsRepository.createMailbagForAddMailbag(tx, id, b, userId);
      const bag = event.mailbags.find(item => item.id === bagId);
      if (!bag) throw new ForbiddenException("Malote não pertence a este evento");
      if (bag.checks.some(c => c.stage === "FECHAMENTO"))
        throw new ConflictException("Este malote já foi enviado.");
      const opening = bag.checks.find(c => c.stage === "ABERTURA")!;
      if (opening.sealStatus !== b.sealStatus
          && !String(b.observation || "").trim())
        throw new BadRequestException("Descreva a divergência do lacre");
      return mailbagsRepository.createMailbagCheckForCloseMailbagCheck(
        tx, bag, b, String(b.occurrence || "").trim(), userId,
      );
    });
  }

  async closeEvent(actor: SessionUser, id: string) {
    const scopedEvent = await this.api.scoped(actor, id);
    const closed = await this.db.$transaction(async tx => {
      const event = await mailbagsRepository.lockOperation(tx, id);
      if (event.operationStatus !== "EM_ANDAMENTO")
        throw new BadRequestException("O evento não está em andamento");
      const bags = event.mailbags;
      if (bags.length && (!progress(bags, "ABERTURA").complete || !progress(bags, "FECHAMENTO").complete))
        throw new BadRequestException(event.mailbagsEnabled === false
          ? "Reative o uso de malotes na edição do evento e conclua as conferências pendentes."
          : "Conclua o recebimento e o envio de todas as sacolas informadas.");
      return eventsRepository.updateEventForCloseEvent(tx, id);
    });
    this.attendanceChanges.publishRooms(scopedEvent.coordinatorId);
    return closed;
  }
}
