import type { AuthenticatedRequest } from "../models/session.model";
import { AuthGuard } from "../middlewares/auth.guard";
import { ExpenseDto } from "../models/finance.dto";
import { Controller, Header, StreamableFile, Query, UseGuards, Req, Body, Param } from "@nestjs/common";
import { CreateCoordinatorDto, UpdateCoordinatorDto } from "../models/master.dto";
import { MasterCredentialUpdateDto } from "../models/auth.dto";
import { MasterService } from "../services/master.service";
import { masterRoutes } from "../routes/master.routes";

@Controller(masterRoutes.base)
@UseGuards(AuthGuard)
export class MasterController {
  constructor(private readonly service: MasterService) {}

  @masterRoutes.updateMasterCredentials async updateMasterCredentials(
    @Req() r: AuthenticatedRequest,
    @Body() d: MasterCredentialUpdateDto,
  ) {
    return this.service.updateMasterCredentials(r.user, d);
  }

  @masterRoutes.registrations registrations(@Req() r: AuthenticatedRequest) {
    return this.service.registrations(r.user);
  }

  @masterRoutes.rejectRegistration rejectRegistration(@Req() r: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.rejectRegistration(r.user, id);
  }

  @masterRoutes.createCoordinator async createCoordinator(
    @Req() r: AuthenticatedRequest,
    @Body() d: CreateCoordinatorDto,
  ) {
    return this.service.createCoordinator(r.user, d);
  }

  @masterRoutes.coordinators async coordinators(@Req() r: AuthenticatedRequest) {
    return this.service.coordinators(r.user);
  }

  @masterRoutes.updateCoordinator async updateCoordinator(
    @Req() r: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() b: UpdateCoordinatorDto,
  ) {
    return this.service.updateCoordinator(r.user, id, b);
  }

  @masterRoutes.markInvoicePaid async markInvoicePaid(
    @Req() r: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("invoiceId") invoiceId: string,
    @Body() b: any,
  ) {
    return this.service.markInvoicePaid(r.user, id, invoiceId, b);
  }

  @masterRoutes.createInvoice async createInvoice(
    @Req() r: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() b: any,
  ) {
    return this.service.createInvoice(r.user, id, b);
  }

  @masterRoutes.deleteCoordinator async deleteCoordinator(
    @Req() r: AuthenticatedRequest,
    @Param("id") id: string,
  ) {
    return this.service.deleteCoordinator(r.user, id);
  }

  @masterRoutes.finance finance(@Req() r: AuthenticatedRequest, @Query("month") month: string) {
    return this.service.finance(r.user, month);
  }

  @masterRoutes.addExpense addExpense(@Req() r: AuthenticatedRequest, @Body() data: ExpenseDto) {
    return this.service.saveExpense(r.user, data);
  }

  @masterRoutes.editExpense editExpense(@Req() r: AuthenticatedRequest, @Param("id") id: string, @Body() data: ExpenseDto) {
    return this.service.saveExpense(r.user, data, id);
  }

  @masterRoutes.payExpense payExpense(@Req() r: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.expenseAction(r.user, id, "PAY");
  }

  @masterRoutes.reopenExpense reopenExpense(@Req() r: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.expenseAction(r.user, id, "REOPEN");
  }

  @masterRoutes.deleteExpense deleteExpense(@Req() r: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.expenseAction(r.user, id, "DELETE");
  }

  @masterRoutes.logUsers
  logUsers(@Req() r: AuthenticatedRequest) {
    return this.service.logUsers(r.user);
  }

  @masterRoutes.logsPdf
  @Header("Cache-Control", "no-store")
  async logsPdf(
    @Req() r: AuthenticatedRequest,
    @Query("start") start: string,
    @Query("end") end: string,
    @Query("method") method?: string,
    @Query("actorId") actorId?: string,
  ) {
    const pdf = await this.service.logsPdf(r.user, start, end, method, actorId);
    return new StreamableFile(pdf, {
      type: "application/pdf",
      disposition: 'attachment; filename="logs.pdf"',
    });
  }

  @masterRoutes.logs
  logs(@Req() r: AuthenticatedRequest, @Query() filters: import("../services/master.service").LogFilters) {
    return this.service.logs(r.user, filters);
  }
}
