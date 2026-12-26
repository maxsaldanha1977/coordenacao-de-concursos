import test from "node:test";
import assert from "node:assert/strict";
import { rpaParts } from "../src/app/features/payments/models/rpa-split.ts";

test("divide apenas a base e atribui o restante à segunda assinatura", () => {
  const job = {payAmount:"150", additionalPayAmount:"30", total:"180"};
  assert.deepEqual(rpaParts({...job,rpaFirstAmount:"64.52"}), { first:64.52,second:85.48 });
  assert.deepEqual(rpaParts({...job,rpaFirstPercent:"25"}), { first:37.5,second:112.5 });
  assert.deepEqual(rpaParts(job), {first:150,second:0});
  assert.deepEqual(rpaParts({payAmount:100.01,rpaFirstPercent:50}), {first:50.01,second:50});
});
test("rejeita partes vazias, superiores à base ou com precisão inválida", () => {
  for (const rpaFirstAmount of [0,100,110,0.001,null]) {
    assert.equal(rpaParts({payAmount:100,rpaFirstAmount,rpaFirstPercent:rpaFirstAmount===null?100:null}),null);
  }
});

import { fillRpaFields } from "../src/app/features/payments/models/rpa-document.ts";

test("preenche os campos numerados sem alterar palavras-chave desconhecidas", () => {
  const values = { valor_parte_1: "90,00", valor_parte_2: "60,00", adicional: "30,00" };
  assert.equal(fillRpaFields("{{valor_parte_1}} / {{valor_parte_2}} + {{adicional}} {{outro}}", values),
    "90,00 / 60,00 + 30,00 {{outro}}");
});
