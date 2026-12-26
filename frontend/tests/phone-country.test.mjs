import { test } from "node:test";
import assert from "node:assert/strict";
import { splitPhone, whatsappDigits } from "../src/app/shared/phone-country.ts";

for (const [value, national] of [
  ["(21) 99999-1234", "21999991234"],
  ["011 3456-7890", "1134567890"],
  ["5511912345678", "11912345678"],
  ["+55 (11) 91234-5678", "11912345678"],
  ["55999991234", "55999991234"],
  ["5555999991234", "55999991234"],
]) {
  test("exibe somente DDD e telefone e envia uma vez o 55 para " + value, () => {
    assert.deepEqual(splitPhone(value), { prefix: "55", national });
    assert.equal(whatsappDigits(value), "55" + national);
    assert.equal(whatsappDigits(national), "55" + national);
  });
}

test("preserva destinatários internacionais antigos e ignora contatos incompletos", () => {
  assert.equal(whatsappDigits("+351 912345678"), "351912345678");
  assert.equal(whatsappDigits(""), "");
  assert.equal(whatsappDigits("99999-1234"), "");
});
