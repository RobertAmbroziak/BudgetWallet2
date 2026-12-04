using System.ComponentModel;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using BudgetWallet2.Api.Finance;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Api.Mcp;

// ---------- Tool inputs (money in PLN with at most 2 decimals, dates as yyyy-MM-dd) ----------

public sealed record McpSplitInput(
    [property: Description("Category id from list_categories / get_budget. Must belong to the expense's budget.")] int CategoryId,
    [property: Description("Amount in PLN, > 0, at most 2 decimals.")] decimal Value,
    [property: Description("Optional short label of this part, e.g. 'Mleko, chleb'.")] string? Name = null,
    [property: Description("Optional note.")] string? Description = null);

public sealed record McpExpenseInput(
    [property: Description("Expense name, e.g. shop or payee: 'Biedronka', 'Orlen', 'Czynsz'.")] string Name,
    [property: Description("Date of the purchase, yyyy-MM-dd (receipt date).")] DateTime Date,
    [property: Description("Account id from list_accounts that paid.")] int AccountId,
    [property: Description("Total amount in PLN, > 0, at most 2 decimals. Must equal the sum of splits.")] decimal Value,
    [property: Description("One or more parts, each with its own category. Sum must equal Value.")] List<McpSplitInput> Splits,
    [property: Description("Budget id. Omit to use the active budget that covers Date.")] int? BudgetId = null,
    [property: Description("Optional note.")] string? Description = null);

public sealed record McpTransferInput(
    [property: Description("'deposit' = money from outside into DestinationAccountId (salary, initial balance; may be negative to correct); 'internal' = between two own accounts.")] string Type,
    [property: Description("Name, e.g. 'Wypłata', 'Stan początkowy', 'Przelew na oszczędności'.")] string Name,
    [property: Description("Date, yyyy-MM-dd.")] DateTime Date,
    [property: Description("Amount in PLN, at most 2 decimals.")] decimal Value,
    [property: Description("Account that receives the money.")] int DestinationAccountId,
    [property: Description("Source account; required for 'internal', must be omitted for 'deposit'.")] int? SourceAccountId = null,
    [property: Description("Optional note.")] string? Description = null);

/// <summary>Invalid input detected before anything was saved. The operation reservation is released.</summary>
public sealed class McpInputException(IEnumerable<string> errors) : Exception(string.Join(" ", errors))
{
    public McpInputException(string error) : this([error]) { }
}

/// <summary>
/// What MCP tools may do with the user's finances. Uses the same validation and persistence as the REST API
/// (FinanceEndpoints, BudgetRules, FinanceQueries). Every query is scoped to <c>userId</c>.
/// </summary>
public sealed class McpFinanceService(AppDbContext db, McpTokenService tokens)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static JsonNode? ToJson(object value) => JsonSerializer.SerializeToNode(value, Json);

    private static string D(DateTime date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static DateTime Today => DateTime.Now.Date;

    // ------------------------------------------------------------------
    // Reads
    // ------------------------------------------------------------------

    public async Task<JsonNode?> GetProfileAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, ct);
        return ToJson(new
        {
            userName = user.UserName,
            displayName = user.DisplayName,
            email = user.Email,
            today = D(Today),
            weekday = Today.ToString("dddd", new CultureInfo("pl-PL")),
            currency = "PLN",
        });
    }

    public async Task<JsonNode?> GetInstructionsAsync(Guid userId, CancellationToken ct) =>
        ToJson(new { instructions = await tokens.GetInstructionsAsync(userId, ct) });

    public async Task<JsonNode?> ListAccountsAsync(Guid userId, bool includeInactive, CancellationToken ct)
    {
        var states = await FinanceQueries.AccountStatesAsync(db, userId);
        var descriptions = await db.Accounts.Where(a => a.UserId == userId).ToDictionaryAsync(a => a.Id, a => a.Description, ct);
        return ToJson(states
            .Where(s => includeInactive || s.IsActive)
            .Select(s => new
            {
                id = s.AccountId,
                name = s.Name,
                description = descriptions.GetValueOrDefault(s.AccountId),
                isActive = s.IsActive,
                minValue = s.MinValue,
                balance = s.CurrentState,
            }));
    }

    public async Task<JsonNode?> ListCategoriesAsync(Guid userId, bool includeInactive, CancellationToken ct) =>
        ToJson(await db.Categories.AsNoTracking()
            .Where(c => c.UserId == userId && (includeInactive || c.IsActive))
            .OrderBy(c => c.Name)
            .Select(c => new { id = c.Id, name = c.Name, description = c.Description, isActive = c.IsActive })
            .ToListAsync(ct));

    public async Task<JsonNode?> ListBudgetsAsync(Guid userId, CancellationToken ct)
    {
        var currentId = await CurrentBudgetIdAsync(userId, Today, ct);
        var list = await db.Budgets.AsNoTracking().Where(b => b.UserId == userId)
            .OrderByDescending(b => b.ValidFrom).ToListAsync(ct);
        return ToJson(list.Select(b => new
        {
            id = b.Id,
            name = b.Name,
            validFrom = D(b.ValidFrom),
            lastDay = D(b.ValidTo.AddDays(-1)),
            isActive = b.IsActive,
            isCurrent = b.Id == currentId,
        }));
    }

    /// <summary>Budget definition with the status of every category as of today: spent, plan to date, remaining.</summary>
    public async Task<JsonNode?> GetBudgetAsync(Guid userId, int? budgetId, CancellationToken ct)
    {
        var id = budgetId ?? await CurrentBudgetIdAsync(userId, Today, ct)
            ?? throw new McpInputException("Nie ma aktywnego budżetu obejmującego dzisiejszą datę. Wybierz budżet z list_budgets.");
        var budget = await FinanceQueries.LoadBudgetAsync(db, userId, id) ?? throw new McpInputException("Nie znaleziono budżetu.");
        var names = await FinanceQueries.CategoryNamesAsync(db, userId);

        var spent = await db.Splits
            .Where(s => s.Transfer.UserId == userId && s.Transfer.IsActive && s.Transfer.Type == TransferType.Expense && s.Transfer.BudgetId == id)
            .GroupBy(s => s.CategoryId)
            .Select(g => new { CategoryId = g.Key, Value = g.Sum(s => s.Value) })
            .ToDictionaryAsync(x => x.CategoryId, x => x.Value, ct);

        var totalDays = BudgetRules.TotalDays(budget.ValidFrom, budget.ValidTo);
        var todayInRange = Today >= budget.ValidFrom.Date && Today < budget.ValidTo.Date;
        var elapsed = FinanceQueries.ElapsedDays(budget, Today.AddDays(1));

        var categories = budget.Categories
            .OrderBy(c => names.GetValueOrDefault(c.CategoryId, ""))
            .Select(c =>
            {
                var used = spent.GetValueOrDefault(c.CategoryId);
                decimal? planned = todayInRange ? BudgetRules.Round(FinanceQueries.PlannedAt(budget, c.CategoryId, elapsed)) : null;
                return new
                {
                    categoryId = c.CategoryId,
                    name = names.GetValueOrDefault(c.CategoryId, "(usunięta)"),
                    limit = c.MaxValue,
                    thresholds = c.Thresholds.OrderBy(t => t.Day).Select(t => new
                    {
                        day = t.Day,
                        date = D(budget.ValidFrom.AddDays(t.Day - 1)),
                        cumulativeLimit = t.Value,
                    }),
                    spent = BudgetRules.Round(used),
                    plannedToDate = planned,
                    remaining = BudgetRules.Round(c.MaxValue - used),
                };
            })
            .ToList();

        var totalLimit = categories.Sum(c => c.limit);
        var totalSpent = categories.Sum(c => c.spent);
        return ToJson(new
        {
            id = budget.Id,
            name = budget.Name,
            description = budget.Description,
            validFrom = D(budget.ValidFrom),
            lastDay = D(budget.ValidTo.AddDays(-1)),
            days = totalDays,
            today = D(Today),
            dayOfBudget = todayInRange ? (Today - budget.ValidFrom.Date).Days + 1 : (int?)null,
            isActive = budget.IsActive,
            totals = new
            {
                limit = totalLimit,
                spent = totalSpent,
                plannedToDate = todayInRange ? categories.Sum(c => c.plannedToDate ?? 0m) : (decimal?)null,
                remaining = BudgetRules.Round(totalLimit - totalSpent),
            },
            categories,
        });
    }

    public async Task<JsonNode?> ListExpensesAsync(Guid userId, int? budgetId, DateTime? from, DateTime? to,
        int? categoryId, int? accountId, string? search, int limit, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var query = db.Transfers.AsNoTracking().Include(t => t.Splits)
            .Where(t => t.UserId == userId && t.IsActive && t.Type == TransferType.Expense);
        if (budgetId is not null) query = query.Where(t => t.BudgetId == budgetId);
        if (from is not null) query = query.Where(t => t.TransferDate >= from.Value.Date);
        if (to is not null) query = query.Where(t => t.TransferDate <= to.Value.Date);
        if (categoryId is not null) query = query.Where(t => t.Splits.Any(s => s.CategoryId == categoryId));
        if (accountId is not null) query = query.Where(t => t.SourceAccountId == accountId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var text = search.Trim().ToLower();
            query = query.Where(t => t.Name.ToLower().Contains(text) || (t.Description != null && t.Description.ToLower().Contains(text))
                || t.Splits.Any(s => s.Name != null && s.Name.ToLower().Contains(text)));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(t => t.TransferDate).ThenByDescending(t => t.Id).Take(limit).ToListAsync(ct);
        var categories = await FinanceQueries.CategoryNamesAsync(db, userId);
        var accounts = await FinanceEndpoints.AccountNamesAsync(db, userId);

        return ToJson(new
        {
            total,
            returned = items.Count,
            expenses = items.Select(t => ExpenseView(t, categories, accounts)),
        });
    }

    public async Task<JsonNode?> ListTransfersAsync(Guid userId, int limit, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var accounts = await FinanceEndpoints.AccountNamesAsync(db, userId);
        var list = await db.Transfers.AsNoTracking()
            .Where(t => t.UserId == userId && t.IsActive && t.Type != TransferType.Expense)
            .OrderByDescending(t => t.TransferDate).ThenByDescending(t => t.Id)
            .Take(limit).ToListAsync(ct);
        return ToJson(list.Select(t =>
        {
            var dto = FinanceEndpoints.ToInternalDto(t, accounts);
            return new
            {
                id = dto.Id, type = dto.Type, name = dto.Name, description = dto.Description, date = D(dto.TransferDate), value = dto.Value,
                sourceAccountId = dto.SourceAccountId, sourceAccount = dto.SourceAccountName,
                destinationAccountId = dto.DestinationAccountId, destinationAccount = dto.DestinationAccountName,
            };
        }));
    }

    // ------------------------------------------------------------------
    // Expenses
    // ------------------------------------------------------------------

    /// <summary>Validates and shows what would be saved, with names and the effect on the budget. Saves nothing.</summary>
    public async Task<JsonNode?> PreviewExpenseAsync(Guid userId, McpExpenseInput input, int? replacingExpenseId, CancellationToken ct)
    {
        var (request, errors, warnings) = await PrepareExpenseAsync(userId, input, ct);
        var categories = await FinanceQueries.CategoryNamesAsync(db, userId);
        var accounts = await FinanceEndpoints.AccountNamesAsync(db, userId);

        object? impact = null;
        if (request.BudgetId is { } budgetId && errors.Count == 0)
        {
            var budget = await FinanceQueries.LoadBudgetAsync(db, userId, budgetId);
            if (budget is not null)
            {
                var ids = request.Splits.Select(s => s.CategoryId).Distinct().ToList();
                var spent = await db.Splits
                    .Where(s => s.Transfer.UserId == userId && s.Transfer.IsActive && s.Transfer.Type == TransferType.Expense
                        && s.Transfer.BudgetId == budgetId && ids.Contains(s.CategoryId)
                        && (replacingExpenseId == null || s.TransferId != replacingExpenseId))
                    .GroupBy(s => s.CategoryId)
                    .Select(g => new { CategoryId = g.Key, Value = g.Sum(s => s.Value) })
                    .ToDictionaryAsync(x => x.CategoryId, x => x.Value, ct);
                impact = ids.Select(id =>
                {
                    var limit = budget.Categories.First(c => c.CategoryId == id).MaxValue;
                    var before = spent.GetValueOrDefault(id);
                    var after = before + request.Splits.Where(s => s.CategoryId == id).Sum(s => s.Value);
                    return new
                    {
                        categoryId = id,
                        category = categories.GetValueOrDefault(id, "?"),
                        limit,
                        spentBefore = BudgetRules.Round(before),
                        spentAfter = BudgetRules.Round(after),
                        remainingAfter = BudgetRules.Round(limit - after),
                        overLimit = after > limit,
                    };
                }).ToList();
            }
        }

        return ToJson(new
        {
            valid = errors.Count == 0,
            errors,
            warnings,
            expense = new
            {
                name = request.Name,
                description = request.Description,
                date = D(request.TransferDate),
                value = request.Value,
                budgetId = request.BudgetId,
                accountId = request.SourceAccountId,
                account = request.SourceAccountId is { } a ? accounts.GetValueOrDefault(a) : null,
                splits = request.Splits.Select(s => new
                {
                    categoryId = s.CategoryId,
                    category = categories.GetValueOrDefault(s.CategoryId, "?"),
                    value = s.Value,
                    name = s.Name,
                }),
            },
            budgetImpact = impact,
        });
    }

    public async Task<JsonNode?> CreateExpenseAsync(Guid userId, McpExpenseInput input, CancellationToken ct)
    {
        var (request, errors, _) = await PrepareExpenseAsync(userId, input, ct);
        if (errors.Count > 0) throw new McpInputException(errors);

        var transfer = new Transfer { UserId = userId, Type = TransferType.Expense, IsActive = true };
        FinanceEndpoints.ApplyExpenseFields(transfer, request);
        db.Transfers.Add(transfer);
        await db.SaveChangesAsync(ct);
        return await ExpenseResultAsync(userId, transfer.Id, ct);
    }

    public async Task<JsonNode?> UpdateExpenseAsync(Guid userId, int expenseId, McpExpenseInput input, CancellationToken ct)
    {
        if (!await db.Transfers.AnyAsync(t => t.Id == expenseId && t.UserId == userId && t.Type == TransferType.Expense && t.IsActive, ct))
            throw new McpInputException("Nie znaleziono wydatku (albo został usunięty).");
        var (request, errors, _) = await PrepareExpenseAsync(userId, input, ct);
        if (errors.Count > 0) throw new McpInputException(errors);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.Splits.RemoveRange(await db.Splits.Where(s => s.TransferId == expenseId).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
        var transfer = await db.Transfers.SingleAsync(t => t.Id == expenseId, ct);
        FinanceEndpoints.ApplyExpenseFields(transfer, request);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await ExpenseResultAsync(userId, expenseId, ct);
    }

    /// <summary>Soft delete, like the web app: the expense leaves lists and balances but stays in the database.</summary>
    public async Task<JsonNode?> DeleteExpenseAsync(Guid userId, int expenseId, CancellationToken ct)
    {
        var transfer = await db.Transfers.SingleOrDefaultAsync(t => t.Id == expenseId && t.UserId == userId && t.Type == TransferType.Expense, ct)
            ?? throw new McpInputException("Nie znaleziono wydatku.");
        if (!transfer.IsActive) throw new McpInputException("Ten wydatek jest już usunięty.");
        transfer.IsActive = false;
        await db.SaveChangesAsync(ct);
        return ToJson(new { deleted = true, id = transfer.Id, name = transfer.Name, date = D(transfer.TransferDate), value = transfer.Value });
    }

    // ------------------------------------------------------------------
    // Other writes
    // ------------------------------------------------------------------

    public async Task<JsonNode?> CreateTransferAsync(Guid userId, McpTransferInput input, CancellationToken ct)
    {
        var type = input.Type?.Trim().ToLowerInvariant();
        var request = new InternalRequest(input.Name, input.Description, type, input.SourceAccountId, input.DestinationAccountId, input.Date.Date, input.Value);
        var errors = await FinanceEndpoints.ValidateInternalAsync(db, userId, request);
        if (input.Value != BudgetRules.Round(input.Value)) errors.Add("Kwota może mieć najwyżej 2 miejsca po przecinku.");
        if (errors.Count > 0) throw new McpInputException(errors);

        var transfer = new Transfer { UserId = userId, IsActive = true };
        FinanceEndpoints.ApplyInternalFields(transfer, request);
        db.Transfers.Add(transfer);
        await db.SaveChangesAsync(ct);
        var dto = FinanceEndpoints.ToInternalDto(transfer, await FinanceEndpoints.AccountNamesAsync(db, userId));
        return ToJson(new
        {
            id = dto.Id, type = dto.Type, name = dto.Name, date = D(dto.TransferDate), value = dto.Value,
            sourceAccount = dto.SourceAccountName, destinationAccount = dto.DestinationAccountName,
        });
    }

    public async Task<JsonNode?> CreateCategoryAsync(Guid userId, string name, string? description, CancellationToken ct)
    {
        var request = new CategoryRequest(name, description, true);
        var errors = await FinanceEndpoints.ValidateCategoryAsync(db, userId, request, null);
        if (errors.Count > 0) throw new McpInputException(errors);
        var category = new Category { UserId = userId, Name = name.Trim(), Description = FinanceEndpoints.Clean(description), IsActive = true };
        db.Categories.Add(category);
        await db.SaveChangesAsync(ct);
        return ToJson(new
        {
            id = category.Id,
            name = category.Name,
            description = category.Description,
            note = "Nowa kategoria nie należy jeszcze do żadnego budżetu. Dodaj ją do budżetu w aplikacji, aby przypisywać do niej wydatki.",
        });
    }

    public async Task<JsonNode?> CloneBudgetAsync(Guid userId, int budgetId, CancellationToken ct)
    {
        var (budget, errors) = await FinanceEndpoints.CloneBudgetAsync(db, userId, budgetId);
        if (budget is null) throw new McpInputException(errors.Count > 0 ? errors : ["Nie znaleziono budżetu."]);
        return ToJson(new
        {
            id = budget.Id,
            name = budget.Name,
            validFrom = D(budget.ValidFrom),
            lastDay = D(budget.ValidTo.AddDays(-1)),
            categories = budget.Categories.Select(c => new
            {
                categoryId = c.CategoryId, name = c.CategoryName, limit = c.MaxValue,
                thresholds = c.Thresholds.Select(t => new { day = t.Day, cumulativeLimit = t.Value }),
            }),
        });
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    /// <summary>Active budget covering the date (the most recent when several do).</summary>
    private Task<int?> CurrentBudgetIdAsync(Guid userId, DateTime date, CancellationToken ct) =>
        db.Budgets.Where(b => b.UserId == userId && b.IsActive && b.ValidFrom <= date && date < b.ValidTo)
            .OrderByDescending(b => b.ValidFrom)
            .Select(b => (int?)b.Id)
            .FirstOrDefaultAsync(ct);

    /// <summary>Builds the REST request from the tool input, resolves the budget and validates with the app's rules.</summary>
    private async Task<(ExpenseRequest Request, List<string> Errors, List<string> Warnings)> PrepareExpenseAsync(
        Guid userId, McpExpenseInput input, CancellationToken ct)
    {
        var warnings = new List<string>();
        var date = input.Date.Date;
        var budgetId = input.BudgetId ?? await CurrentBudgetIdAsync(userId, date, ct);

        var splits = (input.Splits ?? []).Select(s => new SplitRequest(s.CategoryId, s.Name, s.Description, s.Value)).ToList();
        var request = new ExpenseRequest(input.Name, input.Description, budgetId, input.AccountId, date, input.Value, splits);
        var (errors, budget) = await FinanceEndpoints.ValidateExpenseAsync(db, userId, request);

        if (input.BudgetId is null && budgetId is null)
        {
            errors.Remove("Wybierz budżet.");
            errors.Insert(0, $"Brak aktywnego budżetu obejmującego datę {D(date)}. Podaj budgetId (list_budgets) albo utwórz budżet w aplikacji.");
        }
        if (input.Value != BudgetRules.Round(input.Value) || splits.Any(s => s.Value != BudgetRules.Round(s.Value)))
            errors.Add("Kwoty mogą mieć najwyżej 2 miejsca po przecinku.");
        if (budget is not null && (date < budget.ValidFrom.Date || date >= budget.ValidTo.Date))
            warnings.Add($"Data {D(date)} jest poza zakresem budżetu ({D(budget.ValidFrom)} – {D(budget.ValidTo.AddDays(-1))}).");
        if (date > Today)
            warnings.Add($"Data {D(date)} jest w przyszłości.");

        return (request, errors.Distinct().ToList(), warnings);
    }

    private async Task<JsonNode?> ExpenseResultAsync(Guid userId, int id, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var transfer = await db.Transfers.AsNoTracking().Include(t => t.Splits).SingleAsync(t => t.Id == id, ct);
        return ToJson(ExpenseView(transfer, await FinanceQueries.CategoryNamesAsync(db, userId), await FinanceEndpoints.AccountNamesAsync(db, userId)));
    }

    private static object ExpenseView(Transfer t, IReadOnlyDictionary<int, string> categories, IReadOnlyDictionary<int, string> accounts) => new
    {
        id = t.Id,
        name = t.Name,
        description = t.Description,
        date = D(t.TransferDate),
        value = t.Value,
        budgetId = t.BudgetId,
        accountId = t.SourceAccountId,
        account = t.SourceAccountId is { } a ? accounts.GetValueOrDefault(a) : null,
        splits = t.Splits.OrderBy(s => s.Id).Select(s => new
        {
            categoryId = s.CategoryId,
            category = categories.GetValueOrDefault(s.CategoryId, "(usunięta)"),
            value = s.Value,
            name = s.Name,
            description = s.Description,
        }),
    };
}
