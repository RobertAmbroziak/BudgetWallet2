import { request } from "../lib/api";
import type {
  AccountDto,
  AccountRequest,
  AccountStateDto,
  BudgetDto,
  BudgetRequest,
  BudgetSummaryDto,
  BudgetValidationResult,
  CategoryDto,
  CategoryRequest,
  ExpenseDto,
  ExpenseRequest,
  ExpensesResponse,
  InternalDto,
  InternalRequest,
} from "../lib/types";

/** Typed calls to /api/finance. Every call is authenticated. */

const BASE = "/api/finance";
const AUTH = { auth: true } as const;

type QueryValue = string | number | boolean | null | undefined;

function withQuery(path: string, query: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function get<T>(path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, AUTH);
}

function send<T>(method: "POST" | "PUT", path: string, body: unknown): Promise<T> {
  return request<T>(`${BASE}${path}`, { ...AUTH, method, body });
}

function remove(path: string): Promise<void> {
  return request<void>(`${BASE}${path}`, { ...AUTH, method: "DELETE" });
}

// ---------- Accounts ----------

export const getAccounts = (includeInactive: boolean) =>
  get<AccountDto[]>(withQuery("/accounts", { includeInactive }));

export const getAccountStates = () => get<AccountStateDto[]>("/accounts/states");

export const getAccountDefaults = () => get<AccountRequest[]>("/accounts/defaults");

export const createAccount = (body: AccountRequest) => send<AccountDto>("POST", "/accounts", body);

export const updateAccount = (id: number, body: AccountRequest) =>
  send<AccountDto>("PUT", `/accounts/${id}`, body);

// ---------- Categories ----------

export const getCategories = (includeInactive: boolean) =>
  get<CategoryDto[]>(withQuery("/categories", { includeInactive }));

export const getCategoryDefaults = () => get<CategoryRequest[]>("/categories/defaults");

export const createCategory = (body: CategoryRequest) => send<CategoryDto>("POST", "/categories", body);

export const updateCategory = (id: number, body: CategoryRequest) =>
  send<CategoryDto>("PUT", `/categories/${id}`, body);

// ---------- Budgets ----------

export const getBudgets = () => get<BudgetSummaryDto[]>("/budgets");

/** Budget covering today (or the latest active one). Null when there is none. */
export const getCurrentBudget = () => get<BudgetDto | null>("/budgets/current");

export const getBudget = (id: number) => get<BudgetDto>(`/budgets/${id}`);

/** Unsaved suggestion for a new month. */
export const getBudgetProposal = () => send<BudgetRequest>("POST", "/budgets/proposal", undefined);

export const validateBudget = (body: BudgetRequest) =>
  send<BudgetValidationResult>("POST", "/budgets/validate", body);

export const createBudget = (body: BudgetRequest) => send<BudgetDto>("POST", "/budgets", body);

export const updateBudget = (id: number, body: BudgetRequest) =>
  send<BudgetDto>("PUT", `/budgets/${id}`, body);

/** Saves the next budget: starts where this one ends, same rhythm, limits and thresholds. */
export const cloneBudget = (id: number) => send<BudgetDto>("POST", `/budgets/${id}/clone`, undefined);

// ---------- Expenses ----------

export interface ExpenseQuery {
  budgetId: number;
  /** "yyyy-MM-dd", inclusive. Empty = start of the budget. */
  from?: string | null;
  /** "yyyy-MM-dd", exclusive. Empty = end of the budget. */
  to?: string | null;
  categoryId?: number | null;
  accountId?: number | null;
}

export const getExpenses = (query: ExpenseQuery) =>
  get<ExpensesResponse>(
    withQuery("/expenses", {
      budgetId: query.budgetId,
      from: query.from,
      to: query.to,
      categoryId: query.categoryId,
      accountId: query.accountId,
    }),
  );

export const getExpense = (id: number) => get<ExpenseDto>(`/expenses/${id}`);

export const createExpense = (body: ExpenseRequest) => send<ExpenseDto>("POST", "/expenses", body);

export const updateExpense = (id: number, body: ExpenseRequest) =>
  send<ExpenseDto>("PUT", `/expenses/${id}`, body);

/** Soft delete. */
export const deleteExpense = (id: number) => remove(`/expenses/${id}`);

// ---------- Deposits and internal transfers ----------

/** Includes soft-deleted rows (IsActive = false): filter them in the UI. */
export const getTransfers = () => get<InternalDto[]>("/transfers");

export const createTransfer = (body: InternalRequest) => send<InternalDto>("POST", "/transfers", body);

export const updateTransfer = (id: number, body: InternalRequest) =>
  send<InternalDto>("PUT", `/transfers/${id}`, body);

/** Soft delete. */
export const deleteTransfer = (id: number) => remove(`/transfers/${id}`);
