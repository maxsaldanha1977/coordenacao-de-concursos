import { environment } from "../../../environments/environment";
import { tap, throwError } from "rxjs";
import { FeedbackService } from "../services/feedback.service";
import { HttpResponse, HttpErrorResponse, HttpContext, HttpContextToken, HttpInterceptorFn } from "@angular/common/http";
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
  const session = inject(SessionService);
  const token = session.token;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (request.method === "GET") {
    if (!session.editView) headers["X-Edit-View"] = "new";
  } else if (session.editView) {
    headers["X-Edit-View"] = session.editView;
  }
  const authorized = request.clone({ setHeaders: headers });
  if (request.method !== "GET") return next(authorized);
  const load = () => next(authorized).pipe(tap(event => {
    if (!(event instanceof HttpResponse) || token !== session.token) return;
    const view = event.headers.get("X-Edit-View");
    if (view && (!session.editView || view < session.editView)) session.editView = view;
  }));
  if (request.context.get(background)) return load();
  return inject(FeedbackService).loads.track(load);
};
