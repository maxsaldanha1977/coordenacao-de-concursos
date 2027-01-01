import { annotation, operationNotes } from "../utils/audit-operation";
import { auditFields, requestTarget } from "../utils/audit-user";
import { describeRequest } from "../utils/audit-description";
import * as auditRepository from "../repositories/audit.repository";
import { Db } from "../repositories/database.repository";
import { Injectable } from "@nestjs/common";
import { tap } from "rxjs/operators";

@Injectable()
export class AuditInterceptor {
  constructor(private db: Db) {}
  intercept(context: any, next: any) {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(
      tap({
        next: (result: unknown) => {
          if (String(req.route?.path ?? req.originalUrl ?? "").split("?")[0].includes("/auth/")) return;
          const action = `${req.method} ${String(req.baseUrl || "")}${String(req.route?.path || "/unmatched")}`;
          const description = describeRequest(action, req.body, result as Record<string, unknown>);
          const notes = operationNotes(action, req, result);
          const targetId = annotation(result)?.targetId ?? requestTarget(action, req.params, result);
          const fields = auditFields(result);
          const status = req.res?.statusCode || 200;
          void auditRepository.recordRequest(this.db, {
            actorId: req.user?.sub || null,
            action,
            targetType: "HTTP_REQUEST",
            targetId,
            details: {
              status,
              ...(req.method !== "GET" && description && { description }),
              ...(fields && { fields }),
              ...(notes.length && { notes }),
            },
          }).catch(() => undefined);
        },
      }),
    );
  }
}
