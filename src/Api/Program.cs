using System.Globalization;
using System.Text;
using System.Threading.RateLimiting;
using BudgetWallet2.Api.Auth;
using BudgetWallet2.Api.Configuration;
using BudgetWallet2.Api.Email;
using BudgetWallet2.Api.Finance;
using BudgetWallet2.Api.Mcp;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// --- Typed options. Missing or invalid environment variables fail at startup, not at the first request. ---
builder.Services.AddOptions<JwtOptions>().Bind(config.GetSection(JwtOptions.Section)).ValidateDataAnnotations().ValidateOnStart();
builder.Services.AddOptions<AppUrlOptions>().Bind(config.GetSection(AppUrlOptions.Section)).ValidateDataAnnotations().ValidateOnStart();
builder.Services.AddOptions<DatabaseOptions>().Bind(config.GetSection(DatabaseOptions.Section)).ValidateDataAnnotations().ValidateOnStart();
builder.Services.AddOptions<SmtpOptions>().Bind(config.GetSection(SmtpOptions.Section));
builder.Services.AddOptions<AuthOptions>().Bind(config.GetSection(AuthOptions.Section));

var jwt = config.GetSection(JwtOptions.Section).Get<JwtOptions>() ?? new JwtOptions();
var urls = config.GetSection(AppUrlOptions.Section).Get<AppUrlOptions>() ?? new AppUrlOptions();
var authOptions = config.GetSection(AuthOptions.Section).Get<AuthOptions>() ?? new AuthOptions();
var databaseOptions = config.GetSection(DatabaseOptions.Section).Get<DatabaseOptions>() ?? new DatabaseOptions();

// --- Database: SQL Server or PostgreSQL, chosen by Database__Provider ---
var provider = DatabaseProviderParser.Parse(databaseOptions.Provider);
var connectionString = config.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Brak ConnectionStrings__Default (ustaw zmienną środowiskową).");

// "--migrate": apply EF migrations and exit. The deployment runs this in a separate container with the
// database owner account, so the running API can use an account without schema rights.
if (args.Contains("--migrate"))
{
    var migrateOptions = new DbContextOptionsBuilder<AppDbContext>();
    migrateOptions.UseDatabase(provider, connectionString);
    await using var migrateDb = new AppDbContext(migrateOptions.Options);
    await migrateDb.Database.MigrateAsync();
    Console.WriteLine("Migrations applied.");
    return;
}

builder.Services.AddDbContext<AppDbContext>(o => o.UseDatabase(provider, connectionString));

// Data Protection keys sign email links and the external-login cookie. In a container they must live on a
// persistent volume, otherwise every redeploy invalidates links sent by email.
var keysPath = config["DataProtection:KeysPath"];
if (!string.IsNullOrWhiteSpace(keysPath))
{
    builder.Services.AddDataProtection()
        .PersistKeysToFileSystem(new DirectoryInfo(keysPath))
        .SetApplicationName("BudgetWallet2");
}

// --- Identity (passwords, lockout, email tokens) without its cookie-based UI ---
builder.Services.AddHttpContextAccessor();
builder.Services.AddIdentityCore<ApplicationUser>(o =>
{
    o.User.RequireUniqueEmail = true;
    o.User.AllowedUserNameCharacters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-";

    o.SignIn.RequireConfirmedEmail = true;

    o.Password.RequiredLength = 10;
    o.Password.RequireDigit = true;
    o.Password.RequireUppercase = true;
    o.Password.RequireLowercase = true;
    o.Password.RequireNonAlphanumeric = true;
    o.Password.RequiredUniqueChars = 4;

    o.Lockout.AllowedForNewUsers = true;
    o.Lockout.MaxFailedAccessAttempts = 5;
    o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
})
.AddEntityFrameworkStores<AppDbContext>()
.AddDefaultTokenProviders()
.AddSignInManager();

// Email confirmation and password reset links are valid for 24 hours.
builder.Services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(24));

// --- Authentication: JWT for API calls; a short-lived cookie only during the Google/Facebook round-trip ---
var authentication = builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(o =>
{
    o.MapInboundClaims = false; // keep the standard "sub" claim
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwt.Issuer,
        ValidateAudience = true,
        ValidAudience = jwt.Audience,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
        ValidateLifetime = true,
        ClockSkew = TimeSpan.FromSeconds(30),
    };
})
.AddCookie(IdentityConstants.ExternalScheme, o =>
{
    o.Cookie.Name = "bw.external";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Lax; // must survive the redirect back from the provider
    o.Cookie.SecurePolicy = authOptions.SecureCookies ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
    o.ExpireTimeSpan = TimeSpan.FromMinutes(10);
});

// --- MCP for AI assistants (ChatGPT, Claude, Codex): /mcp, OAuth 2.1 and token management. Off unless Mcp__Enabled=true. ---
builder.Services.AddBudgetWalletMcp(config, authentication);

builder.Services.AddExternalProviders(config, urls, out _);
builder.Services.AddAuthorization();

// --- Application services ---
builder.Services.AddScoped<SessionService>();
builder.Services.AddSingleton<IAppEmailSender, AppEmailSender>();

// --- CORS: only the configured frontend origins may call the API with credentials ---
var allowedOrigins = urls.AllowedOrigins
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddPolicy("web", p => p
    .WithOrigins(allowedOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials()));

// --- Rate limiting for login, registration and reset requests (per client IP) ---
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("auth", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
});

// Behind a reverse proxy (Azure App Service, Nginx, Docker) only trust forwarded headers when explicitly enabled.
var behindProxy = config.GetValue<bool>("Proxy:Enabled");
if (behindProxy)
{
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
        // Proxy__KnownProxies__0=172.30.39.10: trust forwarded headers only from that proxy (the Nginx edge
        // container), so clients cannot fake their IP and slip past the per-IP rate limits.
        foreach (var ip in config.GetSection("Proxy:KnownProxies").Get<string[]>() ?? [])
        {
            o.KnownProxies.Add(System.Net.IPAddress.Parse(ip));
        }
    });
}

var app = builder.Build();

if (behindProxy)
{
    app.UseForwardedHeaders();
}

if (databaseOptions.ApplyMigrationsOnStartup)
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}

app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "DENY";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    ctx.Response.Headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    await next();
});

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

// Language of messages and emails: Accept-Language "pl" or "en" (the web client sends the chosen one); Polish by default.
var cultures = new[] { new CultureInfo("pl"), new CultureInfo("en") };
app.UseRequestLocalization(new RequestLocalizationOptions
{
    DefaultRequestCulture = new RequestCulture("pl"),
    SupportedCultures = cultures,
    SupportedUICultures = cultures,
    RequestCultureProviders = [new AcceptLanguageHeaderRequestCultureProvider()],
    FallBackToParentCultures = true,
    FallBackToParentUICultures = true,
});

app.UseCors("web");

// Unhandled errors: answer 500 with a JSON message while keeping the CORS headers set above. Without this the
// browser cannot read the response and the app shows a misleading "no connection to the server".
app.Use(async (ctx, next) =>
{
    try
    {
        await next();
    }
    catch (Exception ex) when (!ctx.Response.HasStarted && !ctx.RequestAborted.IsCancellationRequested)
    {
        ctx.RequestServices.GetRequiredService<ILogger<Program>>()
            .LogError(ex, "Unhandled error on {Method} {Path}", ctx.Request.Method, ctx.Request.Path);
        ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await ctx.Response.WriteAsJsonAsync(new
        {
            code = "server_error",
            message = L.T("Wystąpił błąd serwera. Spróbuj ponownie za chwilę.", "A server error occurred. Please try again in a moment."),
        });
    }
});
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();
app.MapAuthEndpoints();
app.MapExternalAuthEndpoints();
app.MapFinanceEndpoints();
app.MapBudgetWalletMcp();

app.Run();
