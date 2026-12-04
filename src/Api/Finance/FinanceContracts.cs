namespace BudgetWallet2.Api.Finance;

// ---------- Accounts ----------

public sealed record AccountDto(int Id, string Name, string? Description, decimal MinValue, bool IsActive);

public sealed record AccountRequest(string? Name, string? Description, decimal MinValue, bool IsActive = true);

public sealed record AccountStateDto(int AccountId, string Name, bool IsActive, decimal MinValue, decimal CurrentState);

// ---------- Categories ----------

public sealed record CategoryDto(int Id, string Name, string? Description, bool IsActive);

public sealed record CategoryRequest(string? Name, string? Description, bool IsActive = true);

// ---------- Budgets ----------

public sealed record BudgetSummaryDto(int Id, string Name, string? Description, DateTime ValidFrom, DateTime ValidTo, bool IsActive);

/// <summary>Point of the planned spending curve: by the end of budget day <c>Day</c> (from 1) up to <c>Value</c> in total.</summary>
public sealed record BudgetThresholdDto(int Day, decimal Value);

public sealed record BudgetCategoryDto(int CategoryId, string CategoryName, decimal MaxValue, List<BudgetThresholdDto> Thresholds);

public sealed record BudgetDto(
    int Id,
    string Name,
    string? Description,
    DateTime ValidFrom,
    DateTime ValidTo,
    bool IsActive,
    List<BudgetCategoryDto> Categories);

/// <summary>Budget as sent by the client. Also used for proposals (defaults, clone) before saving.</summary>
public sealed record BudgetRequest(
    string? Name,
    string? Description,
    DateTime ValidFrom,
    DateTime ValidTo,
    bool IsActive,
    List<BudgetCategoryRequest> Categories);

public sealed record BudgetCategoryRequest(int CategoryId, decimal MaxValue, List<BudgetThresholdDto>? Thresholds = null);

// ---------- Expenses ----------

public sealed record SplitRequest(int CategoryId, string? Name, string? Description, decimal Value);

public sealed record ExpenseRequest(
    string? Name,
    string? Description,
    int? BudgetId,
    int? SourceAccountId,
    DateTime TransferDate,
    decimal Value,
    List<SplitRequest> Splits);

public sealed record SplitDto(int Id, int CategoryId, string CategoryName, string? Name, string? Description, decimal Value);

public sealed record ExpenseDto(
    int Id,
    string Name,
    string? Description,
    int? BudgetId,
    int? SourceAccountId,
    string? SourceAccountName,
    DateTime TransferDate,
    decimal Value,
    bool IsActive,
    List<SplitDto> Splits);

/// <summary>One row of the expense table: one split with its transfer data.</summary>
public sealed record ExpenseRowDto(
    int TransferId,
    int SplitId,
    string TransferName,
    string? TransferDescription,
    string? SplitName,
    int CategoryId,
    string CategoryName,
    int AccountId,
    string AccountName,
    DateTime TransferDate,
    decimal TransferValue,
    decimal SplitValue,
    decimal PercentOfBudget);

/// <summary>
/// Totals of the selected range. <c>PlannedToDate</c> is how much the plan allowed by the end of today
/// (null when today is outside the range or there is no budget value to compare with).
/// </summary>
public sealed record SplitSummaryDto(decimal SplitsValue, decimal BudgetValue, decimal Percentage, decimal? PlannedToDate);

public sealed record ChartDto(List<string> Labels, List<decimal> Budget, List<decimal> Spent);

public sealed record ExpensesResponse(List<ExpenseRowDto> Rows, SplitSummaryDto Summary, ChartDto? Chart);

// ---------- Internal transfers and deposits ----------

/// <summary>Type is "deposit" (money from outside) or "internal" (between two accounts of the user).</summary>
public sealed record InternalRequest(
    string? Name,
    string? Description,
    string? Type,
    int? SourceAccountId,
    int? DestinationAccountId,
    DateTime TransferDate,
    decimal Value);

public sealed record InternalDto(
    int Id,
    string Name,
    string? Description,
    string Type,
    int? SourceAccountId,
    string? SourceAccountName,
    int? DestinationAccountId,
    string? DestinationAccountName,
    DateTime TransferDate,
    decimal Value,
    bool IsActive);

// ---------- Common ----------

public sealed record FinanceErrorDto(string Code, string Message, List<string> Errors);
