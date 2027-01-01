import { annotate, differences } from "../utils/audit-operation";
import type { SessionUser } from "../models/session.model";
import * as coordinatorFunctionsRepository from "../repositories/coordinator-functions.repository";
import { Db } from "../repositories/database.repository";
import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { getCoordinatorFunctions, synchronizeCoordinatorFunctionEvents } from "./structure.service";
import { isCoordinatorFunctionSpaceType, isSpaceType } from "../utils/structure";

function validateCategory(category: unknown) {
  if (category !== undefined && category !== "FISCAL" && category !== "APOIO")
    throw new BadRequestException("Selecione Fiscal ou Apoio.");
}

@Injectable()
export class CoordinatorFunctionsService {
  constructor(private db: Db) {}

  async list(actor: SessionUser) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    return getCoordinatorFunctions(this.db, actor.sub);
  }

  async create(actor: SessionUser, b: any) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    validateCategory(b.category);
    const name = String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome da função.");
    if (!isCoordinatorFunctionSpaceType(b.spaceType))
      throw new BadRequestException("Selecione um tipo de ambiente ou escopo válido.");
    const duplicate = await coordinatorFunctionsRepository.findFirstCoordinatorFunctionForCreate(
      this.db,
      actor.sub,
      name,
    );
    if (duplicate) throw new ConflictException("Esta função já existe no catálogo.");
    return coordinatorFunctionsRepository.createCoordinatorFunctionForCreate(
      this.db,
      actor.sub,
      name,
      b,
    );
  }

  async update(actor: SessionUser, functionId: string, b: any) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    const fn = await coordinatorFunctionsRepository.findFirstCoordinatorFunctionForUpdate(
      this.db,
      functionId,
      actor.sub,
    );
    if (!fn) throw new NotFoundException("Função não encontrada no catálogo.");
    validateCategory(b.category);
    const name = b.name === undefined ? fn.name : String(b.name || "").trim();
    if (!name) throw new BadRequestException("Informe o nome da função.");
    const duplicate = await coordinatorFunctionsRepository.findConflictingFunction(
      this.db,
      actor.sub,
      functionId,
      name,
    );
    if (duplicate) throw new ConflictException("Esta função já existe no catálogo.");
    if (b.spaceType !== undefined && !isCoordinatorFunctionSpaceType(b.spaceType))
      throw new BadRequestException("Selecione um tipo de ambiente ou escopo válido.");
    if (isCoordinatorFunctionSpaceType(b.spaceType) && b.spaceType !== fn.spaceType) {
      const eventFunctions = await coordinatorFunctionsRepository.listJobFunctionForUpdate(
        this.db,
        functionId,
      );
      const functionIds = eventFunctions.map((entry) => entry.id);
      const assigned =
        functionIds.length === 0
          ? null
          : !isSpaceType(b.spaceType)
            ? await coordinatorFunctionsRepository.findFirstAssignmentForUpdate(
                this.db,
                functionIds,
              )
            : await coordinatorFunctionsRepository.findIncompatibleAssignment(
                this.db,
                functionIds,
                b,
              );
      if (assigned)
        throw new BadRequestException(
          "Não é possível alterar o tipo enquanto houver membros alocados em ambientes incompatíveis.",
        );
    }
    const active = typeof b.active === "boolean" ? b.active : undefined;
    return this.db.$transaction(async (tx) => {
      const updated = await coordinatorFunctionsRepository.updateCoordinatorFunctionForUpdate(
        tx,
        functionId,
        name,
        b,
        active,
      );
      if (active !== undefined) await synchronizeCoordinatorFunctionEvents(tx, functionId, active);
      return annotate(updated, differences(fn, updated));
    });
  }

  async remove(actor: SessionUser, functionId: string) {
    if (actor.role !== "COORDENADOR") throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const result = await coordinatorFunctionsRepository.updateManyCoordinatorFunctionForRemove(
        tx,
        functionId,
        actor.sub,
      );
      if (!result.count) throw new NotFoundException("Função não encontrada no catálogo.");
      await synchronizeCoordinatorFunctionEvents(tx, functionId, false);
      return { id: functionId, active: false };
    });
  }
}
