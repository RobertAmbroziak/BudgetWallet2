using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Api.Finance;

/// <summary>Accounts, categories, budgets, expenses (with splits), deposits and internal transfers.</summary>
public static class FinanceEndpoints
{
    /// <summary>
    /// Suggestions only: nothing is created automatically. Names already in use are hidden.
    /// Returned in the request language (Polish or English).
    /// </summary>
    private static readonly (string Pl, string En, decimal MinValue)[] DefaultAccounts =
    [
        ("Revolut", "Revolut", 0m),
        ("Konto osobiste", "Personal account", 0m),
        ("Konto firmowe", "Business account", 0m),
        ("Portfel", "Wallet", 0m),
        ("Karta kredytowa", "Credit card", -10000m),
    ];

    private static readonly (string Pl, string En)[] DefaultCategories =
    [
        ("Opłaty", "Bills"),
        ("Raty", "Loan installments"),
        ("Jedzenie", "Food"),
        ("Transport", "Transport"),
        ("Dom", "Home"),
        ("Chemia", "Household supplies"),
        ("Imprezy", "Parties"),
        ("Odzież", "Clothing"),
    ];

    public static IEndpointRouteBuilder MapFinanceEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/finance").RequireAuthorization();
        MapAccounts(api);
        MapCategories(api);
        MapBudgets(api);
        MapExpenses(api);
        MapTransfers(api);
        return app;
    }

    // ======================================================================
    // Accounts
    // ======================================================================

    private static void MapAccounts(RouteGroupBuilder api)
    {
        var group = api.MapGroup("/accounts");

        group.MapGet("/", async (ClaimsPrincipal user, AppDbContext db, bool includeInactive = false) =>
        {
            var userId = UserId(user);
            var query = db.Accounts.Where(a => a.UserId == userId);
            if (!includeInactive) query = query.Where(a => a.IsActive);
            var list = await query.OrderBy(a => a.Name)
                .Select(a => new AccountDto(a.Id, a.Name, a.Description, a.MinValue, a.IsActive))
                .ToListAsync();
            return Results.Ok(list);
        });

        group.MapGet("/states", async (ClaimsPrincipal user, AppDbContext db) =>
            Results.Ok(await FinanceQueries.AccountStatesAsync(db, UserId(user))));

        group.MapGet("/defaults", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var existing = await db.Accounts.Where(a => a.UserId == userId).Select(a => a.Name).ToListAsync();
            var suggestions = DefaultAccounts
                .Select(d => (Name: L.T(d.Pl, d.En), d.MinValue))
                .Where(d => !existing.Contains(d.Name, StringComparer.OrdinalIgnoreCase))
                .Select(d => new AccountRequest(d.Name, null, d.MinValue, true));
            return Results.Ok(suggestions);
        });

        group.MapPost("/", async (AccountRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var errors = await ValidateAccountAsync(db, UserId(user), request, null);
            if (errors.Count > 0) return Bad(errors);

            var account = new Account
            {
                UserId = UserId(user),
                Name = request.Name!.Trim(),
                Description = Clean(request.Description),
                MinValue = BudgetRules.Round(request.MinValue),
                IsActive = request.IsActive,
            };
            db.Accounts.Add(account);
            await db.SaveChangesAsync();
            return Results.Ok(new AccountDto(account.Id, account.Name, account.Description, account.MinValue, account.IsActive));
        });

        group.MapPut("/{id:int}", async (int id, AccountRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var account = await db.Accounts.SingleOrDefaultAsync(a => a.Id == id && a.UserId == UserId(user));
            if (account is null) return NotFound();

            var errors = await ValidateAccountAsync(db, UserId(user), request, id);
            if (errors.Count > 0) return Bad(errors);

            account.Name = request.Name!.Trim();
            account.Description = Clean(request.Description);
            account.MinValue = BudgetRules.Round(request.MinValue);
            account.IsActive = request.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(new AccountDto(account.Id, account.Name, account.Description, account.MinValue, account.IsActive));
        });
    }

    private static async Task<List<string>> ValidateAccountAsync(AppDbContext db, Guid userId, AccountRequest request, int? exceptId)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(request.Name)) errors.Add(L.T("Podaj nazwę konta.", "Enter the account name."));
        else if (request.Name.Trim().Length > 200) errors.Add(L.T("Nazwa konta może mieć najwyżej 200 znaków.", "The account name can be at most 200 characters long."));
        else if (await db.Accounts.AnyAsync(a => a.UserId == userId && a.Id != exceptId && a.Name.ToLower() == request.Name.Trim().ToLower()))
            errors.Add(L.T("Konto o tej nazwie już istnieje.", "An account with this name already exists."));
        if (request.Description is { Length: > 1000 }) errors.Add(L.T("Opis może mieć najwyżej 1000 znaków.", "The description can be at most 1000 characters long."));
        return errors;
    }

    // ======================================================================
    // Categories
    // ======================================================================

    private static void MapCategories(RouteGroupBuilder api)
    {
        var group = api.MapGroup("/categories");

        group.MapGet("/", async (ClaimsPrincipal user, AppDbContext db, bool includeInactive = false) =>
        {
            var userId = UserId(user);
            var query = db.Categories.Where(c => c.UserId == userId);
            if (!includeInactive) query = query.Where(c => c.IsActive);
            var list = await query.OrderBy(c => c.Name)
                .Select(c => new CategoryDto(c.Id, c.Name, c.Description, c.IsActive))
                .ToListAsync();
            return Results.Ok(list);
        });

        group.MapGet("/defaults", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var existing = await db.Categories.Where(c => c.UserId == userId).Select(c => c.Name).ToListAsync();
            var suggestions = DefaultCategories
                .Select(d => L.T(d.Pl, d.En))
                .Where(name => !existing.Contains(name, StringComparer.OrdinalIgnoreCase))
                .Select(name => new CategoryRequest(name, null, true));
            return Results.Ok(suggestions);
        });

        group.MapPost("/", async (CategoryRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var errors = await ValidateCategoryAsync(db, UserId(user), request, null);
            if (errors.Count > 0) return Bad(errors);

            var category = new Category
            {
                UserId = UserId(user),
                Name = request.Name!.Trim(),
                Description = Clean(request.Description),
                IsActive = request.IsActive,
            };
            db.Categories.Add(category);
            await db.SaveChangesAsync();
            return Results.Ok(new CategoryDto(category.Id, category.Name, category.Description, category.IsActive));
        });

        group.MapPut("/{id:int}", async (int id, CategoryRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var category = await db.Categories.SingleOrDefaultAsync(c => c.Id == id && c.UserId == UserId(user));
            if (category is null) return NotFound();

            var errors = await ValidateCategoryAsync(db, UserId(user), request, id);
            if (errors.Count > 0) return Bad(errors);

            category.Name = request.Name!.Trim();
            category.Description = Clean(request.Description);
            category.IsActive = request.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(new CategoryDto(category.Id, category.Name, category.Description, category.IsActive));
        });
    }

    internal static async Task<List<string>> ValidateCategoryAsync(AppDbContext db, Guid userId, CategoryRequest request, int? exceptId)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(request.Name)) errors.Add(L.T("Podaj nazwę kategorii.", "Enter the category name."));
        else if (request.Name.Trim().Length > 200) errors.Add(L.T("Nazwa kategorii może mieć najwyżej 200 znaków.", "The category name can be at most 200 characters long."));
        else if (await db.Categories.AnyAsync(c => c.UserId == userId && c.Id != exceptId && c.Name.ToLower() == request.Name.Trim().ToLower()))
            errors.Add(L.T("Kategoria o tej nazwie już istnieje.", "A category with this name already exists."));
        if (request.Description is { Length: > 1000 }) errors.Add(L.T("Opis może mieć najwyżej 1000 znaków.", "The description can be at most 1000 characters long."));
        return errors;
    }

    // ======================================================================
    // Budgets
    // ======================================================================

    private static void MapBudgets(RouteGroupBuilder api)
    {
        var group = api.MapGroup("/budgets");

        group.MapGet("/", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var list = await db.Budgets.Where(b => b.UserId == userId)
                .OrderByDescending(b => b.ValidFrom)
                .Select(b => new BudgetSummaryDto(b.Id, b.Name, b.Description, b.ValidFrom, b.ValidTo, b.IsActive))
                .ToListAsync();
            return Results.Ok(list);
        });

        // The budget covering "now" (active), otherwise the most recent active budget. Null when there is none.
        group.MapGet("/current", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var now = DateTime.Now;
            var id = await db.Budgets
                .Where(b => b.UserId == userId && b.IsActive && b.ValidFrom <= now && now < b.ValidTo)
                .Select(b => (int?)b.Id)
                .FirstOrDefaultAsync()
                ?? await db.Budgets
                    .Where(b => b.UserId == userId && b.IsActive)
                    .OrderByDescending(b => b.ValidFrom)
                    .Select(b => (int?)b.Id)
                    .FirstOrDefaultAsync();

            if (id is null) return Results.Ok((BudgetDto?)null);
            var budget = await FinanceQueries.LoadBudgetAsync(db, userId, id.Value);
            return Results.Ok(budget is null ? null : FinanceQueries.ToDto(budget, await FinanceQueries.CategoryNamesAsync(db, userId)));
        });

        group.MapGet("/{id:int}", async (int id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var budget = await FinanceQueries.LoadBudgetAsync(db, userId, id);
            if (budget is null) return NotFound();
            return Results.Ok(FinanceQueries.ToDto(budget, await FinanceQueries.CategoryNamesAsync(db, userId)));
        });

        // Unsaved proposal: the next range after the latest budget with its limits and thresholds,
        // or (no budget yet) the current month with the default limit for every active category.
        group.MapPost("/proposal", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var active = await ActiveCategoryIdsAsync(db, userId);
            if (active.Count == 0)
            {
                return Bad(L.T("Najpierw dodaj co najmniej jedną aktywną kategorię.", "Add at least one active category first."));
            }

            var latestId = await db.Budgets
                .Where(b => b.UserId == userId && b.IsActive)
                .OrderByDescending(b => b.ValidFrom)
                .Select(b => (int?)b.Id)
                .FirstOrDefaultAsync();

            BudgetDto? latest = null;
            if (latestId is not null)
            {
                var budget = await FinanceQueries.LoadBudgetAsync(db, userId, latestId.Value);
                if (budget is not null)
                    latest = FinanceQueries.ToDto(budget, await FinanceQueries.CategoryNamesAsync(db, userId));
            }

            var names = await db.Budgets.Where(b => b.UserId == userId).Select(b => b.Name).ToListAsync();
            return Results.Ok(BudgetRules.DefaultProposal(DateTime.Now, latest, active, names));
        });

        group.MapPost("/validate", async (BudgetRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var active = await ActiveCategoryIdsAsync(db, UserId(user));
            return Results.Ok(new { errors = BudgetRules.ValidateBudget(request, active) });
        });

        group.MapPost("/", async (BudgetRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var active = await ActiveCategoryIdsAsync(db, userId);
            var errors = BudgetRules.ValidateBudget(request, active);
            if (errors.Count > 0) return Bad(errors);

            var budget = new Budget
            {
                UserId = userId,
                IsActive = true,
            };
            ApplyBudgetFields(budget, request);
            db.Budgets.Add(budget);
            AddBudgetChildren(db, budget, request);
            await db.SaveChangesAsync();

            return Results.Ok(await ReloadAsync(db, userId, budget.Id));
        });

        group.MapPut("/{id:int}", async (int id, BudgetRequest request, ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
        {
            var userId = UserId(user);
            var budget = await FinanceQueries.LoadBudgetAsync(db, userId, id);
            if (budget is null) return NotFound();

            var active = await ActiveCategoryIdsAsync(db, userId);
            var errors = BudgetRules.ValidateBudget(request, active);
            if (errors.Count > 0) return Bad(errors);

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            // Replace the budget categories (their thresholds go by cascade) in one transaction.
            db.BudgetCategories.RemoveRange(await db.BudgetCategories.Where(x => x.BudgetId == id).ToListAsync(ct));
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();

            budget = await db.Budgets.SingleAsync(b => b.Id == id, ct);
            ApplyBudgetFields(budget, request);
            AddBudgetChildren(db, budget, request);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return Results.Ok(await ReloadAsync(db, userId, id));
        });

        // Next budget after an existing one: starts where it ends, in the same rhythm, with the same limits and
        // thresholds (inactive categories are left out). Saved immediately (as in the old app).
        group.MapPost("/{id:int}/clone", async (int id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var (budget, errors) = await CloneBudgetAsync(db, UserId(user), id);
            if (budget is null && errors.Count == 0) return NotFound();
            if (budget is null) return Bad(errors);
            return Results.Created($"/api/finance/budgets/{budget.Id}", budget);
        });
    }

    /// <summary>Saves the next budget after <paramref name="sourceId"/>. (null, []) = not found.</summary>
    internal static async Task<(BudgetDto? Budget, List<string> Errors)> CloneBudgetAsync(AppDbContext db, Guid userId, int sourceId)
    {
        var source = await FinanceQueries.LoadBudgetAsync(db, userId, sourceId);
        if (source is null) return (null, []);

        var names = await db.Budgets.Where(b => b.UserId == userId).Select(b => b.Name).ToListAsync();
        var active = await ActiveCategoryIdsAsync(db, userId);
        var proposal = BudgetRules.Clone(FinanceQueries.ToDto(source, await FinanceQueries.CategoryNamesAsync(db, userId)), active, names);
        if (proposal.Categories.Count == 0) return (null, [L.T("Budżet nie ma żadnej aktywnej kategorii do skopiowania.", "The budget has no active category to copy.")]);

        var errors = BudgetRules.ValidateBudget(proposal, active);
        if (errors.Count > 0) return (null, errors);

        var budget = new Budget { UserId = userId, IsActive = true };
        ApplyBudgetFields(budget, proposal);
        db.Budgets.Add(budget);
        AddBudgetChildren(db, budget, proposal);
        await db.SaveChangesAsync();
        return (await ReloadAsync(db, userId, budget.Id), []);
    }

    internal static void ApplyBudgetFields(Budget budget, BudgetRequest request)
    {
        budget.Name = request.Name!.Trim();
        budget.Description = Clean(request.Description);
        budget.ValidFrom = request.ValidFrom.Date;
        budget.ValidTo = request.ValidTo.Date;
        budget.IsActive = request.IsActive;
    }

    internal static void AddBudgetChildren(AppDbContext db, Budget budget, BudgetRequest request)
    {
        db.BudgetCategories.AddRange(request.Categories.Select(c => new BudgetCategory
        {
            Budget = budget,
            CategoryId = c.CategoryId,
            MaxValue = BudgetRules.Round(c.MaxValue),
            Thresholds = (c.Thresholds ?? [])
                .OrderBy(t => t.Day)
                .Select(t => new BudgetCategoryThreshold { Day = t.Day, Value = BudgetRules.Round(t.Value) })
                .ToList(),
        }));
    }

    internal static async Task<BudgetDto> ReloadAsync(AppDbContext db, Guid userId, int budgetId)
    {
        db.ChangeTracker.Clear();
        var budget = await FinanceQueries.LoadBudgetAsync(db, userId, budgetId);
        return FinanceQueries.ToDto(budget!, await FinanceQueries.CategoryNamesAsync(db, userId));
    }

    internal static async Task<HashSet<int>> ActiveCategoryIdsAsync(AppDbContext db, Guid userId) =>
        (await db.Categories.Where(c => c.UserId == userId && c.IsActive).Select(c => c.Id).ToListAsync()).ToHashSet();

    // ======================================================================
    // Expenses (transfers of type Expense with splits)
    // ======================================================================

    private static void MapExpenses(RouteGroupBuilder api)
    {
        var group = api.MapGroup("/expenses");

        // Expense table with summary and chart for a budget, optionally narrowed by a date range [from, to),
        // a category or an account. The budget value of a range follows the planned curve (thresholds).
        group.MapGet("/", async (
            int budgetId,
            DateTime? from,
            DateTime? to,
            int? categoryId,
            int? accountId,
            ClaimsPrincipal user,
            AppDbContext db) =>
        {
            var userId = UserId(user);
            var budget = await FinanceQueries.LoadBudgetAsync(db, userId, budgetId);
            if (budget is null) return Bad(L.T("Nie znaleziono budżetu.", "Budget not found."));

            // The range is clamped to the budget; no dates = the whole budget.
            var rangeFrom = from?.Date ?? budget.ValidFrom.Date;
            var rangeTo = to?.Date ?? budget.ValidTo.Date;
            if (rangeFrom < budget.ValidFrom.Date) rangeFrom = budget.ValidFrom.Date;
            if (rangeTo > budget.ValidTo.Date) rangeTo = budget.ValidTo.Date;
            if (rangeTo <= rangeFrom) return Bad(L.T("Wybrany zakres dat nie należy do tego budżetu.", "The selected date range is outside this budget."));
            var wholeBudget = rangeFrom == budget.ValidFrom.Date && rangeTo == budget.ValidTo.Date;
            if (categoryId is not null && !budget.Categories.Any(c => c.CategoryId == categoryId))
                return Bad(L.T("Wybrana kategoria nie należy do tego budżetu.", "The selected category is not part of this budget."));
            if (accountId is not null && !await db.Accounts.AnyAsync(a => a.Id == accountId && a.UserId == userId))
                return Bad(L.T("Nie znaleziono konta.", "Account not found."));

            var query = db.Splits.Where(s =>
                s.Transfer.UserId == userId
                && s.Transfer.IsActive
                && s.Transfer.Type == TransferType.Expense
                && s.Transfer.BudgetId == budgetId);

            if (!wholeBudget)
            {
                query = query.Where(s => s.Transfer.TransferDate >= rangeFrom && s.Transfer.TransferDate < rangeTo);
            }
            if (categoryId is not null) query = query.Where(s => s.CategoryId == categoryId);
            if (accountId is not null) query = query.Where(s => s.Transfer.SourceAccountId == accountId);

            var raw = await query
                .OrderBy(s => s.Transfer.TransferDate).ThenBy(s => s.TransferId).ThenBy(s => s.Id)
                .Select(s => new
                {
                    s.Id,
                    s.Name,
                    s.Value,
                    s.CategoryId,
                    s.TransferId,
                    TransferName = s.Transfer.Name,
                    TransferDescription = s.Transfer.Description,
                    TransferDate = s.Transfer.TransferDate,
                    TransferValue = s.Transfer.Value,
                    AccountId = s.Transfer.SourceAccountId,
                })
                .ToListAsync();

            var categoryNames = await FinanceQueries.CategoryNamesAsync(db, userId);
            var accountNames = await db.Accounts.Where(a => a.UserId == userId).ToDictionaryAsync(a => a.Id, a => a.Name);
            var byAccount = accountId is not null;
            var budgetValue = FinanceQueries.BudgetValue(budget, rangeFrom, rangeTo, categoryId, byAccount);
            var plannedToDate = FinanceQueries.PlannedToDate(budget, rangeFrom, rangeTo, categoryId, byAccount, DateTime.Now);

            decimal running = 0m;
            var rows = raw.Select(r =>
            {
                running += r.Value;
                return new ExpenseRowDto(
                    r.TransferId,
                    r.Id,
                    r.TransferName,
                    r.TransferDescription,
                    r.Name,
                    r.CategoryId,
                    categoryNames.GetValueOrDefault(r.CategoryId, L.T("(usunięta)", "(deleted)")),
                    r.AccountId ?? 0,
                    accountNames.GetValueOrDefault(r.AccountId ?? 0, ""),
                    r.TransferDate,
                    r.TransferValue,
                    r.Value,
                    budgetValue > 0 ? BudgetRules.Round(running / budgetValue * 100m) : 0m);
            }).ToList();

            var splitsValue = BudgetRules.Round(rows.Sum(r => r.SplitValue));
            var summary = new SplitSummaryDto(
                splitsValue,
                BudgetRules.Round(budgetValue),
                budgetValue > 0 ? BudgetRules.Round(splitsValue / budgetValue * 100m) : 0m,
                plannedToDate);

            ChartDto? chart = byAccount
                ? null
                : FinanceQueries.BuildChart(budget, rangeFrom, rangeTo, categoryId, rows.Select(r => (r.TransferDate, r.SplitValue)));

            return Results.Ok(new ExpensesResponse(rows, summary, chart));
        });

        group.MapGet("/{id:int}", async (int id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var expense = await LoadExpenseAsync(db, userId, id);
            if (expense is null) return NotFound();
            return Results.Ok(await ToExpenseDtoAsync(db, userId, expense));
        });

        group.MapPost("/", async (ExpenseRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var (errors, _) = await ValidateExpenseAsync(db, userId, request);
            if (errors.Count > 0) return Bad(errors);

            var transfer = new Transfer
            {
                UserId = userId,
                Type = TransferType.Expense,
                IsActive = true,
            };
            ApplyExpenseFields(transfer, request);
            db.Transfers.Add(transfer);
            await db.SaveChangesAsync();
            return Results.Ok(await ToExpenseDtoAsync(db, userId, transfer));
        });

        group.MapPut("/{id:int}", async (int id, ExpenseRequest request, ClaimsPrincipal user, AppDbContext db, CancellationToken ct) =>
        {
            var userId = UserId(user);
            if (!await db.Transfers.AnyAsync(t => t.Id == id && t.UserId == userId && t.Type == TransferType.Expense, ct))
                return NotFound();

            var (errors, _) = await ValidateExpenseAsync(db, userId, request);
            if (errors.Count > 0) return Bad(errors);

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            db.Splits.RemoveRange(await db.Splits.Where(s => s.TransferId == id).ToListAsync(ct));
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();

            var transfer = await db.Transfers.SingleAsync(t => t.Id == id, ct);
            ApplyExpenseFields(transfer, request);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            db.ChangeTracker.Clear();
            var saved = await LoadExpenseAsync(db, userId, id);
            return Results.Ok(await ToExpenseDtoAsync(db, userId, saved!));
        });

        // Soft delete: the expense disappears from lists and balances but stays in the database.
        group.MapDelete("/{id:int}", async (int id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var transfer = await db.Transfers.SingleOrDefaultAsync(t => t.Id == id && t.UserId == UserId(user) && t.Type == TransferType.Expense);
            if (transfer is null) return NotFound();
            transfer.IsActive = false;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    internal static void ApplyExpenseFields(Transfer transfer, ExpenseRequest request)
    {
        transfer.Name = request.Name!.Trim();
        transfer.Description = Clean(request.Description);
        transfer.BudgetId = request.BudgetId;
        transfer.SourceAccountId = request.SourceAccountId;
        transfer.DestinationAccountId = null;
        transfer.TransferDate = request.TransferDate.Date;
        transfer.Value = BudgetRules.Round(request.Value);
        transfer.Splits = request.Splits.Select(s => new Split
        {
            CategoryId = s.CategoryId,
            Name = Clean(s.Name),
            Description = Clean(s.Description),
            Value = BudgetRules.Round(s.Value),
        }).ToList();
    }

    internal static async Task<(List<string> Errors, Budget? Budget)> ValidateExpenseAsync(AppDbContext db, Guid userId, ExpenseRequest request)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(request.Name)) errors.Add(L.T("Podaj nazwę wydatku.", "Enter the expense name."));
        else if (request.Name.Trim().Length > 200) errors.Add(L.T("Nazwa wydatku może mieć najwyżej 200 znaków.", "The expense name can be at most 200 characters long."));
        if (request.Description is { Length: > 1000 }) errors.Add(L.T("Opis może mieć najwyżej 1000 znaków.", "The description can be at most 1000 characters long."));
        if (request.Value <= 0) errors.Add(L.T("Kwota wydatku musi być większa od zera.", "The expense amount must be greater than zero."));

        Budget? budget = null;
        if (request.BudgetId is null)
        {
            errors.Add(L.T("Wybierz budżet.", "Choose a budget."));
        }
        else
        {
            budget = await db.Budgets
                .Include(b => b.Categories)
                .SingleOrDefaultAsync(b => b.Id == request.BudgetId && b.UserId == userId);
            if (budget is null) errors.Add(L.T("Wybrany budżet nie istnieje.", "The selected budget does not exist."));
            else if (!budget.IsActive) errors.Add(L.T("Wybrany budżet jest nieaktywny.", "The selected budget is inactive."));
        }

        if (request.SourceAccountId is null)
        {
            errors.Add(L.T("Wybierz konto, z którego zapłacono.", "Choose the account the expense was paid from."));
        }
        else if (!await db.Accounts.AnyAsync(a => a.Id == request.SourceAccountId && a.UserId == userId && a.IsActive))
        {
            errors.Add(L.T("Wybrane konto nie istnieje lub jest nieaktywne.", "The selected account does not exist or is inactive."));
        }

        if (request.Splits.Count == 0) errors.Add(L.T("Dodaj co najmniej jeden podział.", "Add at least one split."));

        var activeCategories = await ActiveCategoryIdsAsync(db, userId);
        var budgetCategories = budget?.Categories.Select(c => c.CategoryId).ToHashSet() ?? [];
        foreach (var split in request.Splits)
        {
            if (split.Value <= 0) errors.Add(L.T("Każdy podział musi mieć kwotę większą od zera.", "Every split must have an amount greater than zero."));
            if (!activeCategories.Contains(split.CategoryId))
                errors.Add(L.T("Podział zawiera kategorię, która nie istnieje lub jest nieaktywna.", "A split has a category that does not exist or is inactive."));
            else if (budget is not null && !budgetCategories.Contains(split.CategoryId))
                errors.Add(L.T("Podział zawiera kategorię, która nie należy do wybranego budżetu.", "A split has a category that is not part of the selected budget."));
        }

        if (request.Splits.Count > 0 && BudgetRules.Round(request.Splits.Sum(s => s.Value)) != BudgetRules.Round(request.Value))
            errors.Add(L.T("Suma podziałów musi być równa kwocie wydatku.", "The splits must add up to the expense amount."));

        return (errors.Distinct().ToList(), budget);
    }

    internal static async Task<Transfer?> LoadExpenseAsync(AppDbContext db, Guid userId, int id) =>
        await db.Transfers.Include(t => t.Splits)
            .SingleOrDefaultAsync(t => t.Id == id && t.UserId == userId && t.Type == TransferType.Expense);

    internal static async Task<ExpenseDto> ToExpenseDtoAsync(AppDbContext db, Guid userId, Transfer transfer)
    {
        var categoryNames = await FinanceQueries.CategoryNamesAsync(db, userId);
        var accountName = transfer.SourceAccountId is null
            ? null
            : await db.Accounts.Where(a => a.Id == transfer.SourceAccountId).Select(a => a.Name).FirstOrDefaultAsync();

        return new ExpenseDto(
            transfer.Id,
            transfer.Name,
            transfer.Description,
            transfer.BudgetId,
            transfer.SourceAccountId,
            accountName,
            transfer.TransferDate,
            transfer.Value,
            transfer.IsActive,
            transfer.Splits
                .OrderBy(s => s.Id)
                .Select(s => new SplitDto(s.Id, s.CategoryId, categoryNames.GetValueOrDefault(s.CategoryId, L.T("(usunięta)", "(deleted)")), s.Name, s.Description, s.Value))
                .ToList());
    }

    // ======================================================================
    // Deposits and internal transfers
    // ======================================================================

    private static void MapTransfers(RouteGroupBuilder api)
    {
        var group = api.MapGroup("/transfers");

        group.MapGet("/", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var accounts = await db.Accounts.Where(a => a.UserId == userId).ToDictionaryAsync(a => a.Id, a => a.Name);
            var list = await db.Transfers
                .Where(t => t.UserId == userId && t.Type != TransferType.Expense && t.IsActive)
                .OrderByDescending(t => t.TransferDate).ThenByDescending(t => t.Id)
                .ToListAsync();
            return Results.Ok(list.Select(t => ToInternalDto(t, accounts)));
        });

        group.MapPost("/", async (InternalRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var errors = await ValidateInternalAsync(db, userId, request);
            if (errors.Count > 0) return Bad(errors);

            var transfer = new Transfer { UserId = userId, IsActive = true };
            ApplyInternalFields(transfer, request);
            db.Transfers.Add(transfer);
            await db.SaveChangesAsync();
            return Results.Ok(ToInternalDto(transfer, await AccountNamesAsync(db, userId)));
        });

        group.MapPut("/{id:int}", async (int id, InternalRequest request, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var transfer = await db.Transfers.SingleOrDefaultAsync(t => t.Id == id && t.UserId == userId && t.Type != TransferType.Expense);
            if (transfer is null) return NotFound();

            var errors = await ValidateInternalAsync(db, userId, request);
            if (errors.Count > 0) return Bad(errors);

            ApplyInternalFields(transfer, request);
            await db.SaveChangesAsync();
            return Results.Ok(ToInternalDto(transfer, await AccountNamesAsync(db, userId)));
        });

        group.MapDelete("/{id:int}", async (int id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var userId = UserId(user);
            var transfer = await db.Transfers.SingleOrDefaultAsync(t => t.Id == id && t.UserId == userId && t.Type != TransferType.Expense);
            if (transfer is null) return NotFound();
            transfer.IsActive = false;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    internal static void ApplyInternalFields(Transfer transfer, InternalRequest request)
    {
        var isDeposit = request.Type == "deposit";
        transfer.Name = request.Name!.Trim();
        transfer.Description = Clean(request.Description);
        transfer.Type = isDeposit ? TransferType.Deposit : TransferType.InternalTransfer;
        transfer.BudgetId = null;
        transfer.SourceAccountId = isDeposit ? null : request.SourceAccountId;
        transfer.DestinationAccountId = request.DestinationAccountId;
        transfer.TransferDate = request.TransferDate.Date;
        transfer.Value = BudgetRules.Round(request.Value);
    }

    internal static async Task<List<string>> ValidateInternalAsync(AppDbContext db, Guid userId, InternalRequest request)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(request.Name)) errors.Add(L.T("Podaj nazwę operacji.", "Enter the transaction name."));
        else if (request.Name.Trim().Length > 200) errors.Add(L.T("Nazwa operacji może mieć najwyżej 200 znaków.", "The transaction name can be at most 200 characters long."));
        if (request.Description is { Length: > 1000 }) errors.Add(L.T("Opis może mieć najwyżej 1000 znaków.", "The description can be at most 1000 characters long."));

        async Task<bool> OwnedActiveAccount(int? accountId) =>
            accountId is not null && await db.Accounts.AnyAsync(a => a.Id == accountId && a.UserId == userId && a.IsActive);

        switch (request.Type)
        {
            case "deposit":
                if (request.SourceAccountId is not null) errors.Add(L.T("Wpłata nie ma konta źródłowego.", "A deposit has no source account."));
                if (!await OwnedActiveAccount(request.DestinationAccountId)) errors.Add(L.T("Wybierz konto, na które wpływają pieniądze.", "Choose the account that receives the money."));
                if (request.Value == 0) errors.Add(L.T("Kwota nie może być zerem.", "The amount cannot be zero."));
                break;

            case "internal":
                if (!await OwnedActiveAccount(request.SourceAccountId)) errors.Add(L.T("Wybierz konto źródłowe.", "Choose the source account."));
                if (!await OwnedActiveAccount(request.DestinationAccountId)) errors.Add(L.T("Wybierz konto docelowe.", "Choose the destination account."));
                if (request.SourceAccountId is not null && request.SourceAccountId == request.DestinationAccountId)
                    errors.Add(L.T("Konto źródłowe i docelowe muszą być różne.", "The source and destination accounts must be different."));
                if (request.Value <= 0) errors.Add(L.T("Kwota przelewu musi być większa od zera.", "The transfer amount must be greater than zero."));
                break;

            default:
                errors.Add(L.T("Nieznany typ operacji. Dozwolone: deposit, internal.", "Unknown transaction type. Allowed: deposit, internal."));
                break;
        }

        return errors;
    }

    internal static async Task<Dictionary<int, string>> AccountNamesAsync(AppDbContext db, Guid userId) =>
        await db.Accounts.Where(a => a.UserId == userId).ToDictionaryAsync(a => a.Id, a => a.Name);

    internal static InternalDto ToInternalDto(Transfer t, IReadOnlyDictionary<int, string> accounts) => new(
        t.Id,
        t.Name,
        t.Description,
        t.Type == TransferType.Deposit ? "deposit" : "internal",
        t.SourceAccountId,
        t.SourceAccountId is { } s ? accounts.GetValueOrDefault(s) : null,
        t.DestinationAccountId,
        t.DestinationAccountId is { } d ? accounts.GetValueOrDefault(d) : null,
        t.TransferDate,
        t.Value,
        t.IsActive);

    // ======================================================================
    // Helpers
    // ======================================================================

    private static Guid UserId(ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(JwtRegisteredClaimNames.Sub)!);

    internal static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static IResult Bad(string message) => Results.BadRequest(new FinanceErrorDto("validation", message, [message]));

    private static IResult Bad(List<string> errors) =>
        Results.BadRequest(new FinanceErrorDto("validation", errors.FirstOrDefault() ?? L.T("Błąd walidacji.", "Validation error."), errors));

    private static IResult NotFound() => Results.NotFound();
}
