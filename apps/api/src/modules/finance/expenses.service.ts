import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateExpenseRequest, Expense, UpdateExpenseRequest } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { assertNotAfter } from '../crm/crm.rules';
import { isExpenseDue } from './finance.calculations';
import type { ExpenseQuery } from './finance.schema';
import { ExpensesRepository } from './expenses.repository';

/**
 * Basic dealership expenses: record, edit, filter. No ledger. An expense not paid yet, or without a date, is a due
 * payment (a payable). Undated ones are listed whatever the date filter, first.
 */
@Injectable()
export class ExpensesService {
  constructor(private readonly expenses: ExpensesRepository) {}

  async list(query: ExpenseQuery = {}): Promise<Expense[]> {
    const term = query.search?.toLowerCase();
    return (await this.expenses.findAll())
      .filter((e) => !query.category || e.category === query.category)
      .filter((e) => !query.status || (query.status === 'due') === isExpenseDue(e))
      .filter((e) => !e.expenseDate || ((!query.from || e.expenseDate >= query.from) && (!query.to || e.expenseDate <= query.to)))
      .filter((e) => !term || [e.id, e.description, e.paidTo, e.reference].some((v) => v?.toLowerCase().includes(term)))
      .sort((a, b) => (b.expenseDate ?? '9999').localeCompare(a.expenseDate ?? '9999') || b.id.localeCompare(a.id));
  }

  async getRecord(id: string): Promise<Expense> {
    const expense = await this.expenses.findById(id);
    if (!expense) throw new NotFoundException(`Expense ${id} was not found`);
    return expense;
  }

  create(input: CreateExpenseRequest): Promise<Expense> {
    assertNotAfter(input.expenseDate, todayInIndia(), 'expenseDate', 'The expense date cannot be in the future');
    return this.expenses.create({ ...input, paid: input.paid ?? true });
  }

  async update(id: string, input: UpdateExpenseRequest): Promise<Expense> {
    await this.getRecord(id);
    if (input.expenseDate) {
      assertNotAfter(input.expenseDate, todayInIndia(), 'expenseDate', 'The expense date cannot be in the future');
    }
    const changes = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v ?? undefined])) as Partial<Expense>;
    if (input.paid === null) delete changes.paid; // paid is never cleared, only set
    return (await this.expenses.update(id, changes)) as Expense;
  }

  async remove(id: string): Promise<void> {
    await this.getRecord(id);
    await this.expenses.delete(id);
  }
}
