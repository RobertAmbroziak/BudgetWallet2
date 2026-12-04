using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.EntityFrameworkCore;

namespace BudgetWallet2.Api.Mcp;

public sealed record CreateMcpTokenRequest(string? Name, bool CanWrite = false, int ExpiresInDays = 30);

public sealed record McpTokenDto(Guid Id, string Name, bool CanWrite, DateTime CreatedAtUtc, DateTime ExpiresAtUtc, DateTime? RevokedAtUtc);

/// <summary>The secret is returned only once, at creation. The database keeps only its SHA-256 hash.</summary>
public sealed record IssuedMcpTokenDto(McpTokenDto Details, string Token);

public sealed record McpInstructionsDto(string? Instructions);

/// <summary>Manual MCP Bearer tokens ("bwm_" + 64 hex) and the user's personal instructions for AI assistants.</summary>
public sealed class McpTokenService(AppDbContext db)
{
    public const string Prefix = "bwm_";
    public const int MaxActiveTokens = 20;
    public const int MaxInstructionsLength = 2000;

    /// <summary>A user may use MCP only with a confirmed email and no active lockout.</summary>
    public static Expression<Func<ApplicationUser, bool>> IsActive(Guid userId)
    {
        var now = DateTimeOffset.UtcNow;
        return u => u.Id == userId && u.EmailConfirmed && (u.LockoutEnd == null || u.LockoutEnd <= now);
    }

    public async Task<List<McpTokenDto>> ListAsync(Guid userId, CancellationToken ct) =>
        await db.McpAccessTokens.AsNoTracking()
            .Where(x => x.UserId == userId)
            .OrderByDescending(x => x.CreatedAtUtc)
            .Select(x => new McpTokenDto(x.PublicId, x.Name, x.CanWrite, x.CreatedAtUtc, x.ExpiresAtUtc, x.RevokedAtUtc))
            .ToListAsync(ct);

    /// <summary>Returns null and an error message when the request is invalid.</summary>
    public async Task<(IssuedMcpTokenDto? Token, string? Error)> CreateAsync(Guid userId, CreateMcpTokenRequest input, CancellationToken ct)
    {
        var name = input.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 100 || input.ExpiresInDays is < 1 or > 90)
            return (null, L.T("Podaj nazwę tokena (1–100 znaków) i ważność od 1 do 90 dni.", "Enter a token name (1–100 characters) and a validity of 1 to 90 days."));

        var now = DateTime.UtcNow;
        var active = await db.McpAccessTokens.CountAsync(x => x.UserId == userId && x.RevokedAtUtc == null && x.ExpiresAtUtc > now, ct);
        if (active >= MaxActiveTokens)
            return (null, L.T($"Unieważnij istniejący token przed utworzeniem kolejnego (limit: {MaxActiveTokens}).", $"Revoke an existing token before creating another one (limit: {MaxActiveTokens})."));

        var raw = Prefix + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var token = new McpAccessToken
        {
            UserId = userId,
            Name = name,
            TokenHash = Hash(raw),
            CanWrite = input.CanWrite,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(input.ExpiresInDays),
        };
        db.McpAccessTokens.Add(token);
        await db.SaveChangesAsync(ct);
        return (new IssuedMcpTokenDto(new McpTokenDto(token.PublicId, token.Name, token.CanWrite, token.CreatedAtUtc, token.ExpiresAtUtc, null), raw), null);
    }

    public async Task<bool> RevokeAsync(Guid userId, Guid id, CancellationToken ct)
    {
        var token = await db.McpAccessTokens.SingleOrDefaultAsync(x => x.PublicId == id && x.UserId == userId, ct);
        if (token is null) return false;
        token.RevokedAtUtc ??= DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<string> GetInstructionsAsync(Guid userId, CancellationToken ct) =>
        await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.McpInstructions).SingleOrDefaultAsync(ct) ?? string.Empty;

    public async Task<(string? Instructions, string? Error)> UpdateInstructionsAsync(Guid userId, string? instructions, CancellationToken ct)
    {
        var normalized = instructions?.Trim() ?? string.Empty;
        if (normalized.Length > MaxInstructionsLength)
            return (null, L.T($"Instrukcje mogą mieć najwyżej {MaxInstructionsLength} znaków.", $"Instructions can be at most {MaxInstructionsLength} characters long."));
        var user = await db.Users.SingleAsync(u => u.Id == userId, ct);
        user.McpInstructions = normalized;
        await db.SaveChangesAsync(ct);
        return (normalized, null);
    }

    /// <summary>Valid, not expired, not revoked token of an active user. Never accepts a JWT or a token from a URL.</summary>
    public async Task<McpAccessToken?> ValidateAsync(string raw, CancellationToken ct)
    {
        if (raw.Length != Prefix.Length + 64 || !raw.StartsWith(Prefix, StringComparison.Ordinal)
            || raw.AsSpan(Prefix.Length).ContainsAnyExcept("0123456789abcdef")) return null;

        var hash = Hash(raw);
        var now = DateTime.UtcNow;
        var token = await db.McpAccessTokens.AsNoTracking()
            .SingleOrDefaultAsync(x => x.TokenHash == hash && x.RevokedAtUtc == null && x.ExpiresAtUtc > now, ct);
        if (token is null || !await db.Users.AnyAsync(IsActive(token.UserId), ct)) return null;
        return token;
    }

    public static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
}
