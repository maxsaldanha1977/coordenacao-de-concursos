export interface ExpenseInput {
  category: string;
  description: string;
  dueDate: string;
  serviceUntil: string | null;
  paymentDate: string | null;
  amount: number;
}
export interface Expense extends Omit<ExpenseInput, "amount" | "paymentDate"> {
  id: string;
  amount: string;
  paidAt: string | null;
}
export interface Invoice {
  periodStart: string;
  reminderSentAt: string | null;
  id: string;
  amount: string;
  note: string | null;
  paidAt: string | null;
}
export interface Coordinator {
  id: string;
  name: string;
  email: string;
  monthlyFee: string | null;
  subscriptionInvoices: Invoice[];
}
export interface Finance {
  coordinators: Coordinator[];
  expenses: Expense[];
  expirations: Pick<Expense, "id" | "category" | "description" | "serviceUntil" | "dueDate">[];
}

export function totals(data: Finance) {
  let received = 0, pending = 0, paid = 0, payable = 0;
  for (const coordinator of data.coordinators) {
    for (const invoice of coordinator.subscriptionInvoices) {
      const cents = Math.round(Number(invoice.amount) * 100);
      if (invoice.paidAt) received += cents;
      else pending += cents;
    }
  }
  for (const expense of data.expenses) {
    const cents = Math.round(Number(expense.amount) * 100);
    if (expense.paidAt) paid += cents;
    else payable += cents;
  }
  return {
    received: received / 100, pending: pending / 100, paid: paid / 100, payable: payable / 100,
    balance: (received - paid) / 100, forecast: (received + pending - paid - payable) / 100,
  };
}
