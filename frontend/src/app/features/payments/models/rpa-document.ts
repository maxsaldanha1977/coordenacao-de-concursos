import type { RpaTemplateConfig } from "./payments.model";

export const RPA_FIELDS = [
  ["nome", "Nome do prestador"], ["cpf", "CPF"], ["email", "E-mail"],
  ["contratante", "Contratante"], ["evento", "Evento"], ["data_evento", "Data do evento"],
  ["funcao", "Função"], ["ambiente", "Ambiente"], ["valor_base", "Valor base"],
  ["valor_parte_1", "Valor base · 1ª parte"], ["valor_parte_2", "Valor base · 2ª parte"],
  ["adicional", "Adicional"], ["valor_total", "Valor total"], ["status", "Status do pagamento"],
  ["data_emissao", "Data de emissão"],
];

function text(value: string) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML.replace(/\r?\n/g, "<br>");
}

// Converte os modelos antigos sem gravar alterações no cadastro.
export function templateHtml(t: RpaTemplateConfig) {
  return t.html ?? `<h1>${text(t.title)}</h1>
<p class="subtitle">RPA · {{evento}}</p>
<p class="status">{{status}}</p>
<section class="section"><h2>Prestador(a) do serviço</h2>
<div class="details"><p><strong>Nome:</strong> {{nome}}</p><p><strong>CPF:</strong> {{cpf}}</p>
<p><strong>E-mail:</strong> {{email}}</p><p><strong>Contratante:</strong> {{contratante}}</p></div></section>
<section class="section"><h2>Identificação do serviço</h2>
<div class="details"><p><strong>Evento:</strong> {{evento}}</p><p><strong>Data do evento:</strong> {{data_evento}}</p>
<p><strong>Função:</strong> {{funcao}}</p><p><strong>Ambiente:</strong> {{ambiente}}</p></div></section>
<table><thead><tr><th>Discriminação do pagamento</th><th>Valor</th></tr></thead>
<tbody><tr><td>Serviço de {{funcao}}</td><td class="amount">{{valor_base}}</td></tr>
<tr class="additional"><td>Adicional por tempo adicional</td><td class="amount">{{adicional}}</td></tr></tbody>
<tfoot><tr><th>Total bruto</th><td>{{valor_total}}</td></tr></tfoot></table>
<p class="statement">${text(t.firstStatement)}</p><div class="signature">${text(t.firstSignature)}</div>
<p class="statement">${text(t.secondStatement)}</p><div class="signature">${text(t.secondSignature)}</div>
<p class="note">Emitido em {{data_emissao}}.</p>`;
}

export function fillRpaFields(content: string, values: Record<string, string>) {
  return content.replace(/{{([a-z_][a-z_0-9]*)}}/g, (token, key) =>
    Object.hasOwn(values, key) ? values[key] : token);
}

const tags = new Set("p br div span b strong i em u s strike sub sup h1 h2 h3 h4 blockquote ul ol li hr section table thead tbody tfoot tr th td font".split(" "));
const classes = new Set("subtitle status section details amount additional statement signature note".split(" "));
const styles = ["font-family", "font-size", "font-weight", "font-style", "color", "background-color",
  "text-align", "text-decoration-line", "line-height", "margin-left", "vertical-align"];

// Reconstrói somente elementos de texto e formatação. Os valores nunca são interpretados como HTML.
export function rpaContent(html: string, values?: Record<string, string>, hideAdditional = false) {
  const source = document.createElement("template");
  source.innerHTML = html;
  const result = document.createElement("div");
  function copy(node: Node, parent: HTMLElement, depth: number) {
    if (depth > 60) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const content = node.textContent ?? "";
      parent.append(values ? fillRpaFields(content, values) : content);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (!tags.has(el.localName) || el.namespaceURI !== "http://www.w3.org/1999/xhtml") return;
    if (hideAdditional && el.matches("tr.additional") && el.textContent?.includes("{{adicional}}")) return;
    const out = document.createElement(el.localName);
    if (classes.has(el.className)) out.className = el.className;
    if (el.localName === "font") {
      for (const attr of ["size", "face", "color"]) {
        const value = el.getAttribute(attr);
        if (value) out.setAttribute(attr, value);
      }
    }
    if (el.hasAttribute("align")) out.style.textAlign = el.getAttribute("align")!;
    for (const property of styles) {
      const value = el.style.getPropertyValue(property);
      if (value && !/url\(|var\(/i.test(value)) out.style.setProperty(property, value);
    }
    node.childNodes.forEach(child => copy(child, out, depth + 1));
    parent.append(out);
  }
  source.content.childNodes.forEach(node => copy(node, result, 0));
  return result.innerHTML;
}
