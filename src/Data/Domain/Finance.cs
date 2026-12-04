namespace BudgetWallet2.Data.Domain;

/// <summary>Money source: bank account, card (may go negative), wallet, ...</summary>
public class Account
{
    public int Id { get; set; }

    public Guid UserId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    /// <summary>Lower limit of the account. Negative for debit/credit cards.</summary>
    public decimal MinValue { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Spending group, e.g. Groceries, Utilities, Fuel.</summary>
public class Category
{
    public int Id { get; set; }

    public Guid UserId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Budget for a date range [ValidFrom, ValidTo), e.g. a calendar month or the 10th to the 9th of the next month.
/// Each category has one limit for the whole range; optional thresholds shape how the limit is spent over time.
/// </summary>
public class Budget
{
    public int Id { get; set; }

    public Guid UserId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public DateTime ValidFrom { get; set; }

    /// <summary>Exclusive: the first day after the budget.</summary>
    public DateTime ValidTo { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public List<BudgetCategory> Categories { get; set; } = [];
}

/// <summary>Budget limit for one category over the whole budget.</summary>
public class BudgetCategory
{
    public int Id { get; set; }

    public int BudgetId { get; set; }

    public Budget Budget { get; set; } = null!;

    public int CategoryId { get; set; }

    public decimal MaxValue { get; set; }

    /// <summary>Zero or more points of the planned spending curve. None means a straight line.</summary>
    public List<BudgetCategoryThreshold> Thresholds { get; set; } = [];
}

/// <summary>
/// Point of the planned spending curve of a budget category: by the end of day <see cref="Day"/> of the budget
/// (counted from 1) up to <see cref="Value"/> may be spent in total. Between points the plan grows linearly;
/// the curve starts at 0 before day 1 and ends at the category limit on the last day.
/// </summary>
public class BudgetCategoryThreshold
{
    public int Id { get; set; }

    public int BudgetCategoryId { get; set; }

    public BudgetCategory BudgetCategory { get; set; } = null!;

    public int Day { get; set; }

    public decimal Value { get; set; }
}

public enum TransferType
{
    /// <summary>Expense: money leaves the source account and is split into categories.</summary>
    Expense = 1,

    /// <summary>Money arrives from outside into the destination account.</summary>
    Deposit = 2,

    /// <summary>Money moves between two of the user's accounts.</summary>
    InternalTransfer = 3,
}

/// <summary>Movement of money. Expenses have a budget and splits; deposits and internal transfers do not.</summary>
public class Transfer
{
    public int Id { get; set; }

    public Guid UserId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public TransferType Type { get; set; }

    public int? BudgetId { get; set; }

    public int? SourceAccountId { get; set; }

    public int? DestinationAccountId { get; set; }

    public DateTime TransferDate { get; set; }

    public decimal Value { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public List<Split> Splits { get; set; } = [];
}

/// <summary>Part of an expense assigned to one category.</summary>
public class Split
{
    public int Id { get; set; }

    public int TransferId { get; set; }

    public Transfer Transfer { get; set; } = null!;

    public int CategoryId { get; set; }

    public string? Name { get; set; }

    public string? Description { get; set; }

    public decimal Value { get; set; }
}
