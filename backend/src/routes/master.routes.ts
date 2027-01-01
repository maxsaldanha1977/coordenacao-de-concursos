import { Get, Post, Patch, Delete } from "@nestjs/common";

export const masterRoutes = {
  base: "master",
  updateMasterCredentials: Patch("credentials"),
  registrations: Get("coordinator-registrations"),
  rejectRegistration: Delete("coordinator-registrations/:id"),
  createCoordinator: Post("coordinators"),
  coordinators: Get("coordinators"),
  updateCoordinator: Patch("coordinators/:id"),
  markInvoicePaid: Post("coordinators/:id/invoices/:invoiceId/paid"),
  createInvoice: Post("coordinators/:id/invoices"),
  deleteCoordinator: Delete("coordinators/:id"),
  finance: Get("finance"),
  addExpense: Post("expenses"),
  editExpense: Patch("expenses/:id"),
  payExpense: Post("expenses/:id/paid"),
  reopenExpense: Delete("expenses/:id/paid"),
  deleteExpense: Delete("expenses/:id"),
  logs: Get("logs"),
  logUsers: Get("logs/users"),
  logsPdf: Get("logs/pdf"),
} as const;
