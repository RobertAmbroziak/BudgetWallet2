using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using BudgetWallet2.Api.Configuration;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace BudgetWallet2.Api.Auth;

/// <summary>
/// Access tokens are short-lived JWTs returned in the body (kept in memory by the SPA).
/// Refresh tokens are random, stored hashed, rotated on every use and sent only in an httpOnly cookie.
/// </summary>
public sealed class SessionService(
    AppDbContext db,
    IOptions<JwtOptions> jwtOptions,
    IOptions<AuthOptions> authOptions)
{
    public const string RefreshCookieName = "bw_rt";
    public const string RefreshCookiePath = "/api/auth";

    private readonly JwtOptions _jwt = jwtOptions.Value;
    private readonly AuthOptions _auth = authOptions.Value;

    public (string Token, int ExpiresInSeconds) CreateAccessToken(ApplicationUser user)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new("name", user.DisplayName),
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.Key));
        var expires = DateTime.UtcNow.AddMinutes(_jwt.AccessTokenMinutes);
        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expires,
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));

        return (new JwtSecurityTokenHandler().WriteToken(token), _jwt.AccessTokenMinutes * 60);
    }

    /// <summary>Creates a new refresh token row and writes the cookie to the response.</summary>
    public async Task IssueRefreshTokenAsync(ApplicationUser user, HttpContext http, CancellationToken ct = default)
    {
        var raw = NewRawToken();
        var now = DateTime.UtcNow;
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = Hash(raw),
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(_jwt.RefreshTokenDays),
        });
        await db.SaveChangesAsync(ct);
        WriteCookie(http, raw, now.AddDays(_jwt.RefreshTokenDays));
    }

    /// <summary>
    /// Validates the refresh cookie, rotates it and returns the owning user.
    /// Reuse of an already revoked token revokes every session of that user (token theft signal).
    /// </summary>
    public async Task<ApplicationUser?> RotateAsync(HttpContext http, CancellationToken ct = default)
    {
        if (!http.Request.Cookies.TryGetValue(RefreshCookieName, out var raw) || string.IsNullOrEmpty(raw))
        {
            return null;
        }

        var hash = Hash(raw);
        var stored = await db.RefreshTokens
            .Include(t => t.User)
            .SingleOrDefaultAsync(t => t.TokenHash == hash, ct);

        if (stored is null)
        {
            ClearCookie(http);
            return null;
        }

        if (stored.RevokedAtUtc is not null)
        {
            // Old token presented again: revoke all sessions of this user.
            await RevokeAllForUserAsync(stored.UserId, ct);
            ClearCookie(http);
            return null;
        }

        if (!stored.IsActive)
        {
            ClearCookie(http);
            return null;
        }

        var newRaw = NewRawToken();
        var newHash = Hash(newRaw);
        var now = DateTime.UtcNow;

        stored.RevokedAtUtc = now;
        stored.ReplacedByTokenHash = newHash;
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = stored.UserId,
            TokenHash = newHash,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(_jwt.RefreshTokenDays),
        });
        await db.SaveChangesAsync(ct);

        WriteCookie(http, newRaw, now.AddDays(_jwt.RefreshTokenDays));
        return stored.User;
    }

    public async Task RevokeCurrentAsync(HttpContext http, CancellationToken ct = default)
    {
        if (http.Request.Cookies.TryGetValue(RefreshCookieName, out var raw) && !string.IsNullOrEmpty(raw))
        {
            var hash = Hash(raw);
            var stored = await db.RefreshTokens.SingleOrDefaultAsync(t => t.TokenHash == hash, ct);
            if (stored is not null && stored.RevokedAtUtc is null)
            {
                stored.RevokedAtUtc = DateTime.UtcNow;
                await db.SaveChangesAsync(ct);
            }
        }
        ClearCookie(http);
    }

    public async Task RevokeAllForUserAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var active = await db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAtUtc == null)
            .ToListAsync(ct);
        foreach (var token in active)
        {
            token.RevokedAtUtc = now;
        }
        await db.SaveChangesAsync(ct);
    }

    public void WriteCookie(HttpContext http, string raw, DateTime expiresUtc)
    {
        http.Response.Cookies.Append(RefreshCookieName, raw, new CookieOptions
        {
            HttpOnly = true,
            Secure = _auth.SecureCookies,
            SameSite = SameSiteMode.Strict,
            Path = RefreshCookiePath,
            Expires = expiresUtc,
            IsEssential = true,
        });
    }

    public void ClearCookie(HttpContext http)
    {
        http.Response.Cookies.Delete(RefreshCookieName, new CookieOptions
        {
            HttpOnly = true,
            Secure = _auth.SecureCookies,
            SameSite = SameSiteMode.Strict,
            Path = RefreshCookiePath,
        });
    }

    private static string NewRawToken() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(64));

    public static string Hash(string raw) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();
}
