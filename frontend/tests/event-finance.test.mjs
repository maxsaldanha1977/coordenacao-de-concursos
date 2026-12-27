import test from "node:test";
import assert from "node:assert/strict";
import { eventFinance } from "../src/app/features/payments/models/event-finance.ts";

test("saldo desconta equipe paga e despesas sem estornos, em centavos", () => {
  const expenses = [{ amount: "20.10" }, { amount: 5, reversedAt: "2026-12-26" }];
  assert.deepEqual(eventFinance({ managementBudget: "100.30", expenses }, 80.2),
    { budget: 100.3, production: 20.1, outflow: 100.3, balance: 0 });
});

test("verba ausente é diferente de zero e permite mostrar as saídas", () => {
  assert.equal(eventFinance({}, 12).balance, null);
  assert.equal(eventFinance({}, 12).outflow, 12);
  assert.equal(eventFinance({ managementBudget: 0 }, 12).balance, -12);
});
