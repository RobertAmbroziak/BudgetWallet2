export interface UserDto {
  id: string;
  userName: string;
  email: string;
  displayName: string;
  pictureUrl: string | null;
  hasPassword: boolean;
  providers: string[];
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: UserDto;
}

export interface ProvidersResponse {
  google: boolean;
  facebook: boolean;
}

export interface MessageResponse {
  message: string;
}

// ---------- Finance (mirrors Api/Finance/FinanceContracts.cs; dates are ISO strings from the API) ----------

export interface AccountDto {
  id: number;
  name: string;
  description: string | null;
  minValue: number;
  isActive: boolean;
}

export interface AccountRequest {
  name: string;
  description: string | null;
  minValue: number;
  isActive: boolean;
}

export interface AccountStateDto {
  accountId: number;
  name: string;
  isActive: boolean;
  minValue: number;
  currentState: number;
}

export interface CategoryDto {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface CategoryRequest {
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface BudgetSummaryDto {
  id: number;
  name: string;
  description: string | null;
  validFrom: string;
  /** Exclusive: the first day after the budget. */
  validTo: string;
  isActive: boolean;
}

/** Point of the planned spending curve: by the end of budget day `day` (from 1) up to `value` in total. */
export interface BudgetThreshold {
  day: number;
  value: number;
}

export interface BudgetCategoryDto {
  categoryId: number;
  categoryName: string;
  maxValue: number;
  thresholds: BudgetThreshold[];
}

export interface BudgetDto extends BudgetSummaryDto {
  categories: BudgetCategoryDto[];
}

export interface BudgetCategoryRequest {
  categoryId: number;
  maxValue: number;
  thresholds: BudgetThreshold[];
}

export interface BudgetRequest {
  name: string;
  description: string | null;
  validFrom: string;
  validTo: string;
  isActive: boolean;
  categories: BudgetCategoryRequest[];
}

export interface BudgetValidationResult {
  errors: string[];
}

export interface SplitRequest {
  categoryId: number;
  name: string | null;
  description: string | null;
  value: number;
}

export interface ExpenseRequest {
  name: string;
  description: string | null;
  budgetId: number;
  sourceAccountId: number;
  transferDate: string;
  value: number;
  splits: SplitRequest[];
}

export interface SplitDto {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string | null;
  description: string | null;
  value: number;
}

export interface ExpenseDto {
  id: number;
  name: string;
  description: string | null;
  budgetId: number | null;
  sourceAccountId: number | null;
  sourceAccountName: string | null;
  transferDate: string;
  value: number;
  isActive: boolean;
  splits: SplitDto[];
}

/** One row of the expense table: one split together with its transfer. */
export interface ExpenseRowDto {
  transferId: number;
  splitId: number;
  transferName: string;
  transferDescription: string | null;
  splitName: string | null;
  categoryId: number;
  categoryName: string;
  accountId: number;
  accountName: string;
  transferDate: string;
  transferValue: number;
  splitValue: number;
  percentOfBudget: number;
}

export interface SplitSummaryDto {
  splitsValue: number;
  budgetValue: number;
  percentage: number;
  /** How much the plan allowed by the end of today; null when today is outside the range. */
  plannedToDate: number | null;
}

export interface ChartDto {
  labels: string[];
  budget: number[];
  spent: number[];
}

export interface ExpensesResponse {
  rows: ExpenseRowDto[];
  summary: SplitSummaryDto;
  chart: ChartDto | null;
}

/** "deposit" = money from outside (no source account); "internal" = between two own accounts. */
export type TransferType = "deposit" | "internal";

export interface InternalRequest {
  name: string;
  description: string | null;
  type: TransferType;
  sourceAccountId: number | null;
  destinationAccountId: number | null;
  transferDate: string;
  value: number;
}

export interface InternalDto {
  id: number;
  name: string;
  description: string | null;
  type: TransferType;
  sourceAccountId: number | null;
  sourceAccountName: string | null;
  destinationAccountId: number | null;
  destinationAccountName: string | null;
  transferDate: string;
  value: number;
  isActive: boolean;
}

export interface FinanceErrorDto {
  code: string;
  message: string;
  errors: string[];
}
