import { environment } from "../environments/environment";
import { Component } from "@angular/core";
import { LayoutComponent } from "./core/layout/layout.component";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [LayoutComponent],
  template: `
    @if (preview) {
      <aside role="status">Prévia sem conexão com a API. Login e cadastros estão indisponíveis.</aside>
    }
    <app-layout />
  `,
  styles: [`aside { position: relative; z-index: 100; background: #fff3cd; color: #593e00; padding: .6rem; text-align: center; }`],
})
export class AppComponent {
  readonly preview = environment.preview;
}
