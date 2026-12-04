using System.Globalization;

namespace BudgetWallet2.Api.Finance;

/// <summary>
/// Pure budget rules (no database).
///
/// A budget covers [ValidFrom, ValidTo) – any range, e.g. a month or the 10th to the 9th of the next month.
/// Each category has one limit. Optional thresholds ("by day 5 up to 1800") bend the planned spending curve:
/// the plan grows linearly between (day 0, 0), each threshold and (last day, limit). No thresholds = a straight line.
/// </summary>
public static class BudgetRules
{
    public const int MaxNameLength = 100;
    public const int MaxDescriptionLength = 1000;
    public const decimal DefaultCategoryLimit = 500m;
    public const int MaxThresholdsPerCategory = 60;

    // ------------------------------------------------------------------
    // Validation
    // ------------------------------------------------------------------

    public static List<string> ValidateBudget(BudgetRequest request, IReadOnlySet<int> activeCategoryIds)
    {
        var errors = new List<string>();

        if (string.IsNullOrWhiteSpace(request.Name))
            errors.Add(L.T("Podaj nazwę budżetu.", "Enter the budget name."));
        else if (request.Name.Trim().Length > MaxNameLength)
            errors.Add(L.T($"Nazwa budżetu może mieć najwyżej {MaxNameLength} znaków.", $"The budget name can be at most {MaxNameLength} characters long."));

        if (request.Description is { Length: > MaxDescriptionLength })
            errors.Add(L.T($"Opis może mieć najwyżej {MaxDescriptionLength} znaków.", $"The description can be at most {MaxDescriptionLength} characters long."));

        var days = TotalDays(request.ValidFrom, request.ValidTo);
        if (days < 1)
            errors.Add(L.T("Budżet musi trwać co najmniej jeden dzień.", "A budget must last at least one day."));
        else if (days > 366)
            errors.Add(L.T("Budżet może trwać najwyżej rok.", "A budget can last at most one year."));

        if (request.Categories.Count == 0)
            errors.Add(L.T("Budżet musi mieć co najmniej jedną kategorię.", "A budget must have at least one category."));

        var categoryIds = request.Categories.Select(c => c.CategoryId).ToList();
        if (categoryIds.Distinct().Count() != categoryIds.Count)
            errors.Add(L.T("Ta sama kategoria występuje w budżecie więcej niż raz.", "The same category appears in the budget more than once."));

        foreach (var category in request.Categories)
        {
            if (!activeCategoryIds.Contains(category.CategoryId))
                errors.Add(L.T("Budżet zawiera kategorię, która nie istnieje lub jest nieaktywna.", "The budget has a category that does not exist or is inactive."));
            if (category.MaxValue <= 0)
                errors.Add(L.T("Limit każdej kategorii musi być większy od zera.", "Every category limit must be greater than zero."));
            if (days >= 1)
                errors.AddRange(ValidateThresholds(category, days));
        }

        return errors.Distinct().ToList();
    }

    private static IEnumerable<string> ValidateThresholds(BudgetCategoryRequest category, int days)
    {
        var thresholds = category.Thresholds ?? [];
        if (thresholds.Count == 0) yield break;

        if (thresholds.Count > MaxThresholdsPerCategory)
            yield return L.T($"Kategoria może mieć najwyżej {MaxThresholdsPerCategory} progów.", $"A category can have at most {MaxThresholdsPerCategory} thresholds.");

        if (thresholds.Select(t => t.Day).Distinct().Count() != thresholds.Count)
            yield return L.T("Dzień progu nie może się powtarzać w jednej kategorii.", "A threshold day cannot repeat within one category.");

        foreach (var t in thresholds)
        {
            if (t.Day < 1 || t.Day >= days)
                yield return L.T($"Dzień progu musi być między 1 a {days - 1} (ostatni dzień budżetu to zawsze pełny limit).", $"A threshold day must be between 1 and {days - 1} (the last day of the budget is always the full limit).");
            if (t.Value < 0)
                yield return L.T("Kwota progu nie może być ujemna.", "A threshold amount cannot be negative.");
            if (Round(t.Value) > Round(category.MaxValue))
                yield return L.T("Kwota progu nie może być większa niż limit kategorii.", "A threshold amount cannot exceed the category limit.");
        }

        var ordered = thresholds.OrderBy(t => t.Day).ToList();
        for (var i = 1; i < ordered.Count; i++)
        {
            if (ordered[i].Value < ordered[i - 1].Value)
            {
                yield return L.T("Kwoty progów muszą rosnąć (lub być równe) wraz z kolejnymi dniami.", "Threshold amounts must rise (or stay equal) with later days.");
                break;
            }
        }
    }

    // ------------------------------------------------------------------
    // Planned spending curve
    // ------------------------------------------------------------------

    /// <summary>Number of days of [from, to). The end date is exclusive.</summary>
    public static int TotalDays(DateTime from, DateTime to) => (to.Date - from.Date).Days;

    /// <summary>
    /// Planned cumulative spending of one category after <paramref name="elapsedDays"/> full days of the budget
    /// (0 = before the first day, <paramref name="totalDays"/> = the whole limit). Not rounded.
    /// </summary>
    public static decimal PlannedAt(decimal maxValue, IEnumerable<(int Day, decimal Value)> thresholds, int totalDays, int elapsedDays)
    {
        if (totalDays <= 0) return maxValue;
        if (elapsedDays <= 0) return 0m;
        if (elapsedDays >= totalDays) return maxValue;

        var prevDay = 0;
        var prevValue = 0m;
        foreach (var (day, value) in thresholds
                     .Where(t => t.Day > 0 && t.Day < totalDays)
                     .OrderBy(t => t.Day))
        {
            if (elapsedDays <= day)
                return Interpolate(prevDay, prevValue, day, value, elapsedDays);
            prevDay = day;
            prevValue = value;
        }
        return Interpolate(prevDay, prevValue, totalDays, maxValue, elapsedDays);
    }

    private static decimal Interpolate(int fromDay, decimal fromValue, int toDay, decimal toValue, int day) =>
        toDay == fromDay ? toValue : fromValue + (toValue - fromValue) * (day - fromDay) / (toDay - fromDay);

    // ------------------------------------------------------------------
    // Proposals: defaults and cloning
    // ------------------------------------------------------------------

    /// <summary>
    /// Proposal of a new budget (not saved).
    /// With a previous budget: the next range in the same rhythm (e.g. the 10th to the 9th) that has not ended yet,
    /// with the previous limits and thresholds of the still active categories.
    /// Without one: the current calendar month, every active category with the default limit and no thresholds.
    /// </summary>
    public static BudgetRequest DefaultProposal(
        DateTime now,
        BudgetDto? previous,
        IReadOnlyCollection<int> activeCategoryIds,
        IEnumerable<string> existingNames)
    {
        var today = now.Date;

        if (previous is not null)
        {
            var range = NextRange(previous.ValidFrom, previous.ValidTo);
            for (var guard = 0; range.To <= today && guard < 500; guard++)
                range = NextRange(range.From, range.To);

            var categories = CarryCategories(previous, activeCategoryIds, TotalDays(range.From, range.To));
            if (categories.Count > 0)
            {
                return new BudgetRequest(
                    UniqueName(RangeName(range.From, range.To), existingNames),
                    previous.Description,
                    range.From,
                    range.To,
                    true,
                    categories);
            }
        }

        var from = new DateTime(today.Year, today.Month, 1);
        var to = from.AddMonths(1);
        return new BudgetRequest(
            UniqueName(RangeName(from, to), existingNames),
            null,
            from,
            to,
            true,
            activeCategoryIds.Select(id => new BudgetCategoryRequest(id, DefaultCategoryLimit, [])).ToList());
    }

    /// <summary>
    /// Next budget after <paramref name="source"/>: starts where it ends, in the same rhythm, with the same
    /// description, limits and thresholds. Inactive categories are left out, so the copy can always be saved.
    /// </summary>
    public static BudgetRequest Clone(BudgetDto source, IReadOnlyCollection<int> activeCategoryIds, IEnumerable<string> existingNames)
    {
        var (from, to) = NextRange(source.ValidFrom, source.ValidTo);
        return new BudgetRequest(
            UniqueName(RangeName(from, to), existingNames),
            source.Description,
            from,
            to,
            true,
            CarryCategories(source, activeCategoryIds, TotalDays(from, to)));
    }

    /// <summary>Limits and thresholds of the active categories, with thresholds fitted to a budget of <paramref name="days"/> days.</summary>
    private static List<BudgetCategoryRequest> CarryCategories(BudgetDto source, IReadOnlyCollection<int> activeCategoryIds, int days) =>
        source.Categories
            .Where(c => activeCategoryIds.Contains(c.CategoryId))
            .Select(c => new BudgetCategoryRequest(c.CategoryId, c.MaxValue, FitThresholds(c.Thresholds, c.MaxValue, days)))
            .ToList();

    /// <summary>
    /// Keeps the day numbers (bills are tied to dates). A threshold past the end of a shorter budget moves to its
    /// last allowed day; when two land on the same day the higher amount wins.
    /// </summary>
    public static List<BudgetThresholdDto> FitThresholds(IEnumerable<BudgetThresholdDto> thresholds, decimal maxValue, int days)
    {
        if (days < 2) return [];
        return thresholds
            .Select(t => new BudgetThresholdDto(Math.Clamp(t.Day, 1, days - 1), Math.Min(Round(t.Value), Round(maxValue))))
            .GroupBy(t => t.Day)
            .Select(g => g.MaxBy(t => t.Value)!)
            .OrderBy(t => t.Day)
            .ToList();
    }

    /// <summary>
    /// Range that follows [from, to) in the same rhythm. Whole months keep their day of month (the 10th stays the
    /// 10th; a budget anchored at the 31st uses the last day of shorter months). Other ranges keep their length.
    /// </summary>
    public static (DateTime From, DateTime To) NextRange(DateTime from, DateTime to)
    {
        from = from.Date;
        to = to.Date;
        if (MonthlyRhythm(from, to) is { } rhythm)
            return (to, AnchoredDate(to.Year, to.Month, rhythm.Months, rhythm.AnchorDay));
        return (to, to.AddDays(Math.Max(1, TotalDays(from, to))));
    }

    /// <summary>Months and anchor day when [from, to) spans whole months (allowing end-of-month clamping), else null.</summary>
    private static (int Months, int AnchorDay)? MonthlyRhythm(DateTime from, DateTime to)
    {
        var months = (to.Year - from.Year) * 12 + to.Month - from.Month;
        if (months < 1 || months > 12) return null;

        var anchor = from.Day >= 28 && to.Day >= 28 ? Math.Max(from.Day, to.Day) : from.Day;
        var fromOk = AnchoredDate(from.Year, from.Month, 0, anchor) == from;
        var toOk = AnchoredDate(from.Year, from.Month, months, anchor) == to;
        return fromOk && toOk ? (months, anchor) : null;
    }

    private static DateTime AnchoredDate(int year, int month, int addMonths, int anchorDay)
    {
        var first = new DateTime(year, month, 1).AddMonths(addMonths);
        return first.AddDays(Math.Min(anchorDay, DateTime.DaysInMonth(first.Year, first.Month)) - 1);
    }

    /// <summary>"2026-11" for a calendar month, otherwise the first and last day, e.g. "2026-10-10 – 2026-11-09".</summary>
    public static string RangeName(DateTime from, DateTime to)
    {
        if (from.Day == 1 && to == from.AddMonths(1))
            return from.ToString("yyyy-MM", CultureInfo.InvariantCulture);
        var last = to.AddDays(-1);
        return $"{from.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)} – {last.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}";
    }

    public static string UniqueName(string baseName, IEnumerable<string> existingNames)
    {
        var taken = existingNames.ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (!taken.Contains(baseName)) return baseName;
        for (var i = 2; ; i++)
        {
            var candidate = $"{baseName} v{i}";
            if (!taken.Contains(candidate)) return candidate;
        }
    }

    public static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
}
