using BudgetWallet2.Data.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Data;

public class AppDbContext : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    public DbSet<Account> Accounts => Set<Account>();

    public DbSet<Category> Categories => Set<Category>();

    public DbSet<Budget> Budgets => Set<Budget>();

    public DbSet<BudgetCategory> BudgetCategories => Set<BudgetCategory>();

    public DbSet<BudgetCategoryThreshold> BudgetCategoryThresholds => Set<BudgetCategoryThreshold>();

    public DbSet<Transfer> Transfers => Set<Transfer>();

    public DbSet<Split> Splits => Set<Split>();

    public DbSet<McpAccessToken> McpAccessTokens => Set<McpAccessToken>();

    public DbSet<McpOperation> McpOperations => Set<McpOperation>();

    public DbSet<McpOAuthClient> McpOAuthClients => Set<McpOAuthClient>();

    public DbSet<McpOAuthRequest> McpOAuthRequests => Set<McpOAuthRequest>();

    public DbSet<McpOAuthAuthorizationCode> McpOAuthAuthorizationCodes => Set<McpOAuthAuthorizationCode>();

    public DbSet<McpOAuthToken> McpOAuthTokens => Set<McpOAuthToken>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Budget dates and transfer dates are calendar dates with no time zone (datetime2 on SQL Server).
        // On PostgreSQL they must be "timestamp without time zone": a "with time zone" column accepts only UTC
        // values, and these come from date inputs and DateTime.Now. The *Utc audit fields stay "with time zone".
        if (Database.IsNpgsql())
        {
            builder.Entity<Budget>().Property(x => x.ValidFrom).HasColumnType("timestamp without time zone");
            builder.Entity<Budget>().Property(x => x.ValidTo).HasColumnType("timestamp without time zone");
            builder.Entity<Transfer>().Property(x => x.TransferDate).HasColumnType("timestamp without time zone");
        }

        builder.Entity<ApplicationUser>(e =>
        {
            e.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
            e.Property(x => x.PictureUrl).HasMaxLength(500);
            e.Property(x => x.McpInstructions).HasMaxLength(2000).IsRequired().HasDefaultValue(string.Empty);
        });

        builder.Entity<RefreshToken>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // Every finance row belongs to one user. Deleting a user removes their data.
        builder.Entity<Account>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.MinValue).HasPrecision(18, 2);
            e.HasIndex(x => new { x.UserId, x.Name });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Category>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(1000);
            e.HasIndex(x => new { x.UserId, x.Name });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Budget>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(1000);
            e.HasIndex(x => new { x.UserId, x.ValidFrom });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<BudgetCategory>(e =>
        {
            e.Property(x => x.MaxValue).HasPrecision(18, 2);
            e.HasIndex(x => new { x.BudgetId, x.CategoryId }).IsUnique();
            e.HasOne(x => x.Budget).WithMany(b => b.Categories).HasForeignKey(x => x.BudgetId).OnDelete(DeleteBehavior.Cascade);
            // Category rows are soft-deleted (IsActive), so a restrict here only guards against hard deletes.
            e.HasOne<Category>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<BudgetCategoryThreshold>(e =>
        {
            e.Property(x => x.Value).HasPrecision(18, 2);
            e.HasIndex(x => new { x.BudgetCategoryId, x.Day }).IsUnique();
            e.HasOne(x => x.BudgetCategory).WithMany(c => c.Thresholds).HasForeignKey(x => x.BudgetCategoryId).OnDelete(DeleteBehavior.Cascade);
        });

        // ---------- MCP (AI assistants) ----------

        builder.Entity<McpAccessToken>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => x.PublicId).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<McpOperation>(e =>
        {
            e.Property(x => x.Tool).HasMaxLength(64).IsRequired();
            e.Property(x => x.Fingerprint).HasMaxLength(64).IsRequired();
            e.HasIndex(x => new { x.UserId, x.OperationId }).IsUnique();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<McpOAuthClient>(e =>
        {
            e.Property(x => x.ClientId).HasMaxLength(80).IsRequired();
            e.HasIndex(x => x.ClientId).IsUnique();
            e.Property(x => x.ClientName).HasMaxLength(100).IsRequired();
            e.Property(x => x.RedirectUrisJson).HasMaxLength(8000).IsRequired();
        });

        builder.Entity<McpOAuthRequest>(e =>
        {
            e.HasIndex(x => x.PublicId).IsUnique();
            e.Property(x => x.ClientId).HasMaxLength(80).IsRequired();
            e.Property(x => x.RedirectUri).HasMaxLength(1000).IsRequired();
            e.Property(x => x.State).HasMaxLength(512).IsRequired();
            e.Property(x => x.CodeChallenge).HasMaxLength(128).IsRequired();
            e.Property(x => x.Scope).HasMaxLength(200).IsRequired();
            e.Property(x => x.Resource).HasMaxLength(500).IsRequired();
            e.HasIndex(x => x.ExpiresAtUtc);
        });

        builder.Entity<McpOAuthAuthorizationCode>(e =>
        {
            e.Property(x => x.CodeHash).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.CodeHash).IsUnique();
            e.Property(x => x.ClientId).HasMaxLength(80).IsRequired();
            e.Property(x => x.RedirectUri).HasMaxLength(1000).IsRequired();
            e.Property(x => x.CodeChallenge).HasMaxLength(128).IsRequired();
            e.Property(x => x.Scope).HasMaxLength(200).IsRequired();
            e.Property(x => x.Resource).HasMaxLength(500).IsRequired();
            e.HasIndex(x => x.ExpiresAtUtc);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<McpOAuthToken>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.Property(x => x.TokenType).HasMaxLength(16).IsRequired();
            e.Property(x => x.ClientId).HasMaxLength(80).IsRequired();
            e.Property(x => x.Scope).HasMaxLength(200).IsRequired();
            e.Property(x => x.Resource).HasMaxLength(500).IsRequired();
            e.HasIndex(x => new { x.FamilyId, x.TokenType });
            e.HasIndex(x => new { x.UserId, x.ClientId });
            e.HasIndex(x => x.ExpiresAtUtc);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Transfer>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.Value).HasPrecision(18, 2);
            e.Property(x => x.Type).HasConversion<int>();
            e.HasIndex(x => new { x.UserId, x.TransferDate });
            e.HasIndex(x => new { x.BudgetId, x.TransferDate });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Budget>().WithMany().HasForeignKey(x => x.BudgetId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Account>().WithMany().HasForeignKey(x => x.SourceAccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Account>().WithMany().HasForeignKey(x => x.DestinationAccountId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<Split>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.Value).HasPrecision(18, 2);
            e.HasOne(x => x.Transfer).WithMany(t => t.Splits).HasForeignKey(x => x.TransferId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Category>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
