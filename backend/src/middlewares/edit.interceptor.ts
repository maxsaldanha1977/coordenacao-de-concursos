import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { lastValueFrom, of } from "rxjs";
import { Db } from "../repositories/database.repository";
import { assignmentMember, editHeader, reserve, startView } from "../repositories/edit-revision.repository";
import { editResources } from "../utils/edit-resources";

@Injectable()
export class EditInterceptor implements NestInterceptor {
  constructor(private readonly db: Db) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const req = http.getRequest();
    if (!req.user) return next.handle();
    const view = req.get(editHeader);
    if (req.method === "GET") {
      if (view === "new") http.getResponse().set(editHeader, await startView(this.db));
      return next.handle();
    }
    if (view !== undefined && !/^\d{16}\.[a-f0-9-]{36}$/.test(view))
      throw new BadRequestException("Identificação da tela inválida. Recarregue a página.");
    const keys = editResources(req);
    if (req.params.assignmentId) {
      const member = await assignmentMember(this.db, req.params.id, req.params.assignmentId);
      if (member) keys.push(member);
    }
    if (!keys.length) return next.handle();
    // Clientes anteriores à implantação usam a emissão do JWT como referência conservadora.
    const baseline = view ?? String(req.user.iat * 1_000_000) + ".session-" + req.user.sub;
    const release = await reserve(this.db, keys, baseline);
    let saved = false;
    try {
      const result = await lastValueFrom(next.handle());
      saved = true;
      return of(result);
    } finally {
      await release(saved);
    }
  }
}
