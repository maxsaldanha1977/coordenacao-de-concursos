import { environment } from "../../../environments/environment";
import { throwError } from "rxjs";
import { FeedbackService } from "../services/feedback.service";
import { HttpErrorResponse, HttpContext, HttpContextToken, HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { SessionService } from "../services/session.service";

const requiresSession = new HttpContextToken(() => false);

const background = new HttpContextToken(() => false);

export function authenticated(options: { background?: boolean } = {}) {
  return { context: new HttpContext().set(requiresSession, true).set(background, !!options.background) };
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (environment.preview && request.url.startsWith(environment.apiUrl)) {
    return throwError(() => new HttpErrorResponse({
      status: 503, error: { message: "API indisponível nesta prévia." },
    }));
  }
  if (!request.context.get(requiresSession)) return next(request);
  const token = inject(SessionService).token;
  const authorized = request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  if (request.method !== "GET" || request.context.get(background)) return next(authorized);
  return inject(FeedbackService).loads.track(() => next(authorized));
};
