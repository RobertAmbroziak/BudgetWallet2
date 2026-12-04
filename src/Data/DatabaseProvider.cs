using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Data;

public enum DatabaseProvider
{
    SqlServer,
    PostgreSql
}

public static class DatabaseProviderParser
{
    /// <summary>
    /// Accepts SqlServer / mssql or PostgreSql / postgres / npgsql (case-insensitive).
    /// </summary>
    public static DatabaseProvider Parse(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        "sqlserver" or "mssql" => DatabaseProvider.SqlServer,
        "postgresql" or "postgres" or "npgsql" => DatabaseProvider.PostgreSql,
        _ => throw new InvalidOperationException(
            $"Nieznana wartość Database:Provider '{value}'. Dozwolone: SqlServer, PostgreSql.")
    };
}

public static class DatabaseConfiguration
{
    public const string SqlServerMigrationsAssembly = "BudgetWallet2.Migrations.SqlServer";
    public const string PostgreSqlMigrationsAssembly = "BudgetWallet2.Migrations.PostgreSql";

    public static void UseDatabase(this DbContextOptionsBuilder options, DatabaseProvider provider, string connectionString)
    {
        switch (provider)
        {
            case DatabaseProvider.SqlServer:
                options.UseSqlServer(connectionString, b => b.MigrationsAssembly(SqlServerMigrationsAssembly));
                break;
            case DatabaseProvider.PostgreSql:
                options.UseNpgsql(connectionString, b => b.MigrationsAssembly(PostgreSqlMigrationsAssembly));
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(provider), provider, null);
        }
    }
}
