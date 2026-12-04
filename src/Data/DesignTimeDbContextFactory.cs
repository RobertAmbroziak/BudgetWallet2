using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace BudgetWallet2.Data;

/// <summary>
/// Used only by the EF Core tools (dotnet ef). Reads the provider from the environment:
///   Database__Provider=PostgreSql|SqlServer
/// Connection strings are not used for generating migrations, so placeholders are fine.
/// </summary>
public class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var provider = DatabaseProviderParser.Parse(
            Environment.GetEnvironmentVariable("Database__Provider") ?? "SqlServer");

        var connectionString = Environment.GetEnvironmentVariable("ConnectionStrings__Default")
            ?? (provider == DatabaseProvider.PostgreSql
                ? "Host=localhost;Database=budgetwallet2;Username=design;Password=design"
                : "Server=localhost;Database=budgetwallet2;Trusted_Connection=True;TrustServerCertificate=True");

        var options = new DbContextOptionsBuilder<AppDbContext>();
        options.UseDatabase(provider, connectionString);
        return new AppDbContext(options.Options);
    }
}
