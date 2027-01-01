import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class SessionService {
  // Cada aba mantém a referência da primeira leitura, inclusive durante atualizações automáticas.
  editView = "";
  private accessToken = localStorage.getItem("token") || "";
  get token() { return this.accessToken; }
  set token(value: string) {
    if (this.accessToken !== value) this.editView = "";
    this.accessToken = value;
  }
}
