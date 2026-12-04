using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Api.Finance;

/// <summary>Read-side calculations: budgets as DTOs, account balances, expense table, summary and chart.</summary>
internal static class FinanceQueries
{
    public static async Task<Dictionary<int, string>> CategoryNamesAsync(AppDbContext db, Guid userId) =>
        await db.Categories.Where(c => c.UserId == userId).ToDictionaryAsync(c => c.Id, c => c.Name);

    public static async Task<Budget?> LoadBudgetAsync(AppDbContext db, Guid userId, int budgetId) =>
        await db.Budgets
            .Include(b => b.Categories).ThenInclude(c => c.Thresholds)
            .AsSplitQuery()
            .SingleOrDefaultAsync(b => b.Id == budgetId && b.UserId == userId);

    public static BudgetDto ToDto(Budget b, IReadOnlyDictionary<int, string> categoryNames) => new(
        b.Id,
        b.Name,
        b.Description,
        b.ValidFrom,
        b.ValidTo,
        b.IsActive,
        b.Categories
            .Select(c => new BudgetCategoryDto(
                c.CategoryId,
                categoryNames.GetValueOrDefault(c.CategoryId, L.T("(usunięta)", "(deleted)")),
                c.MaxValue,
                c.Thresholds.OrderBy(t => t.Day).Select(t => new BudgetThresholdDto(t.Day, t.Value)).ToList()))
            .OrderBy(c => c.CategoryName)
            .ToList());

    /// <summary>Balance = incoming minus outgoing amounts of active transfers. Starts at zero (deposits set it).</summary>
    public static async Task<List<AccountStateDto>> AccountStatesAsync(AppDbContext db, Guid userId)
    {
        var accounts = await db.Accounts.Where(a => a.UserId == userId).OrderBy(a => a.Name).ToListAsync();
        var balances = accounts.ToDictionary(a => a.Id, _ => 0m);

        var transfers = await db.Transfers
            .Where(t => t.UserId == userId && t.IsActive)
            .Select(t => new { t.Type, t.SourceAccountId, t.DestinationAccountId, t.Value })
            .ToListAsync();

        foreach (var t in transfers)
        {
            if (t.SourceAccountId is { } source && balances.ContainsKey(source))
                balances[source] -= t.Value;
            if (t.Type != TransferType.Expense && t.DestinationAccountId is { } destination && balances.ContainsKey(destination))
                balances[destination] += t.Value;
        }

        return accounts
            .Select(a => new AccountStateDto(a.Id, a.Name, a.IsActive, a.MinValue, BudgetRules.Round(balances[a.Id])))
            .ToList();
    }

    /// <summary>
    /// Planned cumulative spending of the budget after <paramref name="elapsedDays"/> days: one category, or the sum
    /// of all categories. Each category follows its own curve (straight line or bent by thresholds).
    /// </summary>
    public static decimal PlannedAt(Budget budget, int? categoryId, int elapsedDays)
    {
        var totalDays = BudgetRules.TotalDays(budget.ValidFrom, budget.ValidTo);
        return budget.Categories
            .Where(c => categoryId is null || c.CategoryId == categoryId)
            .Sum(c => BudgetRules.PlannedAt(c.MaxValue, c.Thresholds.Select(t => (t.Day, t.Value)), totalDays, elapsedDays));
    }

    /// <summary>Days of the budget before <paramref name="date"/>, clamped to the budget.</summary>
    public static int ElapsedDays(Budget budget, DateTime date) =>
        Math.Clamp((date.Date - budget.ValidFrom.Date).Days, 0, BudgetRules.TotalDays(budget.ValidFrom, budget.ValidTo));

    /// <summary>
    /// Budget value of the range [from, to) that the expenses are compared to: the growth of the planned curve
    /// over the range (the whole limit for the whole budget). Filtering by account has no budget (old behaviour).
    /// </summary>
    public static decimal BudgetValue(Budget budget, DateTime from, DateTime to, int? categoryId, bool byAccount)
    {
        if (byAccount) return 0m;
        return BudgetRules.Round(
            PlannedAt(budget, categoryId, ElapsedDays(budget, to)) - PlannedAt(budget, categoryId, ElapsedDays(budget, from)));
    }

    /// <summary>How much the plan allowed from <paramref name="from"/> to the end of today; null when today is outside the range.</summary>
    public static decimal? PlannedToDate(Budget budget, DateTime from, DateTime to, int? categoryId, bool byAccount, DateTime today)
    {
        if (byAccount || today.Date < from.Date || today.Date >= to.Date) return null;
        return BudgetValue(budget, from, today.Date.AddDays(1), categoryId, byAccount);
    }

    /// <summary>
    /// Chart over the days of [from, to). The budget line is the planned curve (cumulative from the start of the
    /// range), so it bends where thresholds are set.
    /// </summary>
    public static ChartDto BuildChart(
        Budget budget,
        DateTime from,
        DateTime to,
        int? categoryId,
        IEnumerable<(DateTime Date, decimal Value)> splitValues)
    {
        var start = from.Date;
        var end = to.Date;

        var perDay = splitValues
            .GroupBy(x => x.Date.Date)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Value));

        var labels = new List<string>();
        var budgetLine = new List<decimal>();
        var spentLine = new List<decimal>();
        var baseline = PlannedAt(budget, categoryId, ElapsedDays(budget, start));
        decimal spent = 0m;

        for (var day = start; day < end; day = day.AddDays(1))
        {
            labels.Add(day.ToString("dd.MM"));
            budgetLine.Add(BudgetRules.Round(PlannedAt(budget, categoryId, ElapsedDays(budget, day.AddDays(1))) - baseline));
            spent += perDay.GetValueOrDefault(day);
            spentLine.Add(BudgetRules.Round(spent));
        }

        return new ChartDto(labels, budgetLine, spentLine);
    }
}
