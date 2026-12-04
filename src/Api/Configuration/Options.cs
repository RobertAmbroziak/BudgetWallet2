using System.ComponentModel.DataAnnotations;

namespace BudgetWallet2.Api.Configuration;

/// <summary>JWT access tokens and refresh token lifetime. Key must come from the environment (Jwt__Key).</summary>
public sealed class JwtOptions
{
    public const string Section = "Jwt";

    [Required]
    public string Issuer { get; set; } = string.Empty;

    [Required]
    public string Audience { get; set; } = string.Empty;

    [Required, MinLength(32, ErrorMessage = "Jwt:Key musi mieć co najmniej 32 znaki.")]
    public string Key { get; set; } = string.Empty;

    [Range(5, 120)]
    public int AccessTokenMinutes { get; set; } = 15;

    [Range(1, 90)]
    public int RefreshTokenDays { get; set; } = 30;
}

/// <summary>Where the SPA lives and which origins may call the API (CORS).</summary>
public sealed class AppUrlOptions
{
    public const string Section = "App";

    /// <summary>Public URL of the frontend, e.g. https://app.example.pl (no trailing slash).</summary>
    [Required, Url]
    public string FrontendUrl { get; set; } = string.Empty;

    /// <summary>Public URL of this API, used for OAuth redirect URIs. e.g. https://api.example.pl</summary>
    [Required, Url]
    public string PublicApiUrl { get; set; } = string.Empty;

    /// <summary>Comma-separated list of allowed browser origins for CORS (env-friendly).</summary>
    public string AllowedOrigins { get; set; } = string.Empty;
}

public sealed class SmtpOptions
{
    public const string Section = "Email:Smtp";

    /// <summary>If empty, emails are only written to the log (development).</summary>
    public string Host { get; set; } = string.Empty;

    public int Port { get; set; } = 587;

    public string User { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;

    public string FromAddress { get; set; } = string.Empty;

    public string FromName { get; set; } = "BudgetWallet";

    public bool UseStartTls { get; set; } = true;

    /// <summary>Development only, used when Host is empty: folder (relative to the API project) for .eml files.</summary>
    public string PickupDirectory { get; set; } = string.Empty;
}

public sealed class AuthOptions
{
    public const string Section = "Auth";

    /// <summary>Refresh cookie requires HTTPS. Turn off only for plain-http local development.</summary>
    public bool SecureCookies { get; set; } = true;
}

public sealed class DatabaseOptions
{
    public const string Section = "Database";

    /// <summary>SqlServer or PostgreSql.</summary>
    [Required]
    public string Provider { get; set; } = "PostgreSql";

    /// <summary>Apply pending EF migrations at startup. Keep false in production and run migrations in the deploy pipeline.</summary>
    public bool ApplyMigrationsOnStartup { get; set; }
}
