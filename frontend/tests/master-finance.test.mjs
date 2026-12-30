import { test } from "node:test";
import assert from "node:assert/strict";
import { totals } from "../src/app/features/administration/models/finance.ts";

test("saldo por competência inclui somente baixas e previsão ignora mensalidade não gerada", () => {
  const coordinators = [
    { subscriptionInvoices: [{ amount: "10.10", paidAt: "2026-11-10" }] },
    { subscriptionInvoices: [{ amount: "20.20", paidAt: null }] },
    { monthlyFee: "100.00", subscriptionInvoices: [] },
  ];
  const expenses = [{ amount: "12.30", paidAt: "2026-11-01" }, { amount: "5.15", paidAt: null }];
  assert.deepEqual(totals({ coordinators, expenses }),
    { received: 10.1, pending: 20.2, paid: 12.3, payable: 5.15, balance: -2.2, forecast: 12.85 });
});

test("fim de vigência não repete a despesa no saldo do mês de renovação", () => {
  const result = totals({ coordinators: [], expenses: [], expirations: [{ id: "dominio", serviceUntil: "2028-02-29" }] });
  assert.equal(result.balance, 0);
  assert.equal(result.forecast, 0);
});
