export interface EventExpense {
  id: string;
  description: string;
  amount: string | number;
  createdAt: string;
  reversedAt: string | null;
}

export interface FinanceEvent {
  id: string;
  managementBudget?: string | number | null;
  expenses?: EventExpense[];
}

export function eventFinance(event: FinanceEvent, paid: number) {
  const cents = (value: number | string) => Math.round(Number(value) * 100);
  const budget = event.managementBudget == null ? null : cents(event.managementBudget);
  const costs = (event.expenses ?? []).reduce(
    (sum, expense) => expense.reversedAt ? sum : sum + cents(expense.amount), 0,
  );
  const out = cents(paid) + costs;
  return {
    budget: budget === null ? null : budget / 100,
    production: costs / 100,
    outflow: out / 100,
    balance: budget === null ? null : (budget - out) / 100,
  };
}
