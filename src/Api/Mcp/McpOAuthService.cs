using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using BudgetWallet2.Api.Configuration;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace BudgetWallet2.Api.Mcp;

public sealed record McpOAuthClientRegistration(
    [property: JsonPropertyName("client_id")] string ClientId,
    [property: JsonPropertyName("client_name")] string ClientName,
    [property: JsonPropertyName("redirect_uris")] string[] RedirectUris,
    [property: JsonPropertyName("token_endpoint_auth_method")] string TokenEndpointAuthMethod,
    [property: JsonPropertyName("grant_types")] string[] GrantTypes,
    [property: JsonPropertyName("response_types")] string[] ResponseTypes);

public sealed record McpOAuthRequestDto(Guid RequestId, string ClientName, string[] Scopes);

public sealed record McpOAuthConnectedClientDto(string ClientId, string ClientName, DateTime? ConnectedAtUtc);

public sealed record McpOAuthConsentRequest(Guid RequestId, bool Approve);

public sealed record McpOAuthRedirectDto(string RedirectUrl);

public sealed record McpOAuthTokenResponse(string AccessToken, string TokenType, int ExpiresIn, string RefreshToken, string Scope);

public sealed class McpOAuthException(string error, string description) : Exception(description)
{
    public string Error { get; } = error;
}

/// <summary>
/// OAuth 2.1 authorization server for MCP clients: dynamic client registration (public clients only), PKCE S256,
/// consent in the web app (the user must be logged in there), short access tokens and rotated refresh tokens.
/// Ported from AfterTab.
/// </summary>
public sealed class McpOAuthService(AppDbContext db, IHttpContextAccessor http, IOptions<McpOptions> options, IOptions<AppUrlOptions> urls)
{
    public const string AccessPrefix = "bwm_oauth_";
    private const string RefreshPrefix = "bwr_";
    private const string AccessType = "access";
    private const string RefreshType = "refresh";
    private const int AccessMinutes = 10;
    private const int RefreshDays = 30;
    private static readonly HashSet<string> SupportedScopes = [McpOptions.ReadScope, McpOptions.WriteScope, "offline_access"];

    /// <summary>Public origin of the API (issuer and MCP resource). HTTP is allowed only for localhost.</summary>
    public string Origin
    {
        get
        {
            var configured = options.Value.PublicOrigin?.Trim().TrimEnd('/');
            if (!string.IsNullOrEmpty(configured))
            {
                if (!Uri.TryCreate(configured, UriKind.Absolute, out var uri) || uri.AbsolutePath != "/"
                    || !string.IsNullOrEmpty(uri.Query) || (uri.Scheme != Uri.UriSchemeHttps && !IsLoopback(uri.Host)))
                    throw new InvalidOperationException("Mcp:PublicOrigin musi być originem HTTPS (HTTP tylko dla localhost).");
                return configured;
            }

            var request = http.HttpContext?.Request ?? throw new InvalidOperationException("Ustaw Mcp:PublicOrigin.");
            if (request.Scheme != Uri.UriSchemeHttps && !IsLoopback(request.Host.Host))
                throw new InvalidOperationException("Ustaw Mcp:PublicOrigin na publiczny adres HTTPS API.");
            return $"{request.Scheme}://{request.Host}";
        }
    }

    public string Resource => Origin + "/mcp";

    public string FrontendOrigin => urls.Value.FrontendUrl.TrimEnd('/');

    public async Task<McpOAuthClientRegistration> RegisterAsync(JsonElement input, CancellationToken ct)
    {
        if (input.ValueKind != JsonValueKind.Object || !input.TryGetProperty("redirect_uris", out var redirects) || redirects.ValueKind != JsonValueKind.Array)
            throw new McpOAuthException("invalid_client_metadata", "redirect_uris must be an array.");
        var uris = redirects.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String)
            .Select(x => x.GetString()!).Distinct(StringComparer.Ordinal).ToArray();
        if (uris.Length is < 1 or > 10 || uris.Any(x => !IsAllowedRedirectUri(x)))
            throw new McpOAuthException("invalid_redirect_uri", "Each redirect URI must be HTTPS or a loopback HTTP URI.");

        if ((String(input, "token_endpoint_auth_method") ?? "none") != "none")
            throw new McpOAuthException("invalid_client_metadata", "Only public PKCE clients are supported.");
        var grants = Strings(input, "grant_types", ["authorization_code", "refresh_token"]);
        var responses = Strings(input, "response_types", ["code"]);
        if (!grants.Contains("authorization_code") || !responses.Contains("code")
            || grants.Any(x => x is not ("authorization_code" or "refresh_token")))
            throw new McpOAuthException("invalid_client_metadata", "Only authorization_code and refresh_token grants are supported.");

        var name = String(input, "client_name")?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 100) name = "Klient MCP";

        var client = new McpOAuthClient
        {
            ClientId = "bwc_" + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32)),
            ClientName = name,
            RedirectUrisJson = JsonSerializer.Serialize(uris),
        };
        db.McpOAuthClients.Add(client);
        await db.SaveChangesAsync(ct);
        return new(client.ClientId, client.ClientName, uris, "none", ["authorization_code", "refresh_token"], ["code"]);
    }

    /// <summary>Stores the pending request (5 minutes). Null = invalid request (no redirect to an unverified URI).</summary>
    public async Task<Guid?> BeginAuthorizationAsync(
        string? responseType, string? clientId, string? redirectUri, string? state,
        string? challenge, string? challengeMethod, string? scope, string? resource, CancellationToken ct)
    {
        if (responseType != "code" || string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(redirectUri)
            || string.IsNullOrWhiteSpace(state) || state.Length > 512
            || string.IsNullOrWhiteSpace(challenge) || challenge.Length is < 43 or > 128 || challengeMethod != "S256") return null;

        var client = await db.McpOAuthClients.AsNoTracking().SingleOrDefaultAsync(x => x.ClientId == clientId, ct);
        if (client is null || !RedirectUris(client).Contains(redirectUri, StringComparer.Ordinal)) return null;
        if (!string.IsNullOrEmpty(resource) && resource.TrimEnd('/') != Resource) return null;

        var scopes = ParseScopes(scope);
        if (scopes is null) return null;
        if (!scopes.Contains("offline_access")) scopes = [.. scopes, "offline_access"];

        var request = new McpOAuthRequest
        {
            ClientId = clientId,
            RedirectUri = redirectUri,
            State = state,
            CodeChallenge = challenge,
            Scope = string.Join(' ', scopes),
            Resource = Resource,
            ExpiresAtUtc = DateTime.UtcNow.AddMinutes(5),
        };
        db.McpOAuthRequests.Add(request);
        await db.SaveChangesAsync(ct);
        return request.PublicId;
    }

    public async Task<McpOAuthRequestDto?> GetRequestAsync(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var request = await db.McpOAuthRequests.AsNoTracking().SingleOrDefaultAsync(x => x.PublicId == id && x.ExpiresAtUtc > now, ct);
        if (request is null) return null;
        var clientName = await db.McpOAuthClients.AsNoTracking()
            .Where(x => x.ClientId == request.ClientId).Select(x => x.ClientName).SingleOrDefaultAsync(ct);
        return clientName is null
            ? null
            : new(id, clientName, request.Scope.Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(x => x != "offline_access").ToArray());
    }

    /// <summary>Approve (logged-in user) or deny. The request is consumed either way. Null = expired or unknown.</summary>
    public Task<McpOAuthRedirectDto?> CompleteAuthorizationAsync(Guid requestId, Guid? userId, bool approve, CancellationToken ct) =>
        InTransactionAsync(async () =>
        {
            var now = DateTime.UtcNow;
            var request = await db.McpOAuthRequests.SingleOrDefaultAsync(x => x.PublicId == requestId && x.ExpiresAtUtc > now, ct);
            if (request is null) return null;
            if (await db.McpOAuthRequests.Where(x => x.Id == request.Id).ExecuteDeleteAsync(ct) != 1) return null;

            if (!approve)
                return new McpOAuthRedirectDto(AddQuery(request.RedirectUri, ("error", "access_denied"), ("state", request.State)));

            if (userId is null || !await db.Users.AnyAsync(McpTokenService.IsActive(userId.Value), ct)) return null;

            var rawCode = "bwc_code_" + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
            db.McpOAuthAuthorizationCodes.Add(new McpOAuthAuthorizationCode
            {
                CodeHash = McpTokenService.Hash(rawCode),
                ClientId = request.ClientId,
                UserId = userId.Value,
                RedirectUri = request.RedirectUri,
                CodeChallenge = request.CodeChallenge,
                Scope = request.Scope,
                Resource = request.Resource,
                ExpiresAtUtc = now.AddMinutes(2),
            });
            await db.SaveChangesAsync(ct);
            return new McpOAuthRedirectDto(AddQuery(request.RedirectUri, ("code", rawCode), ("state", request.State)));
        }, ct);

    public async Task<McpOAuthTokenResponse?> ExchangeCodeAsync(string? clientId, string? code, string? redirectUri,
        string? verifier, string? resource, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(redirectUri)
            || string.IsNullOrWhiteSpace(verifier) || verifier.Length is < 43 or > 128) return null;
        // Some clients omit "resource" at the token endpoint; when sent, it must match.
        if (!string.IsNullOrEmpty(resource) && resource.TrimEnd('/') != Resource) return null;

        return await InTransactionAsync(async () =>
        {
            var now = DateTime.UtcNow;
            var hash = McpTokenService.Hash(code);
            var grant = await db.McpOAuthAuthorizationCodes.SingleOrDefaultAsync(x => x.CodeHash == hash
                && x.ClientId == clientId && x.RedirectUri == redirectUri && x.ExpiresAtUtc > now && x.ConsumedAtUtc == null, ct);
            if (grant is null || !FixedEquals(grant.CodeChallenge, Challenge(verifier))) return null;
            var consumed = await db.McpOAuthAuthorizationCodes.Where(x => x.Id == grant.Id && x.ConsumedAtUtc == null)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.ConsumedAtUtc, now), ct);
            if (consumed != 1) return null;
            return await IssueTokensAsync(grant.UserId, grant.ClientId, grant.Scope, grant.Resource, Guid.NewGuid(), now, now, ct);
        }, ct);
    }

    /// <summary>Rotates the refresh token. Reusing an already used one revokes the whole family (theft detection).</summary>
    public async Task<McpOAuthTokenResponse?> RefreshAsync(string? clientId, string? rawToken, string? resource, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(rawToken)) return null;
        if (!string.IsNullOrEmpty(resource) && resource.TrimEnd('/') != Resource) return null;

        return await InTransactionAsync(async () =>
        {
            var now = DateTime.UtcNow;
            var hash = McpTokenService.Hash(rawToken);
            var token = await db.McpOAuthTokens.SingleOrDefaultAsync(x => x.TokenHash == hash && x.TokenType == RefreshType && x.ClientId == clientId, ct);
            if (token is null) return null;
            if (token.RevokedAtUtc is not null)
            {
                await db.McpOAuthTokens.Where(x => x.FamilyId == token.FamilyId && x.RevokedAtUtc == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAtUtc, now), ct);
                return null;
            }
            if (token.ExpiresAtUtc <= now || !await db.Users.AnyAsync(McpTokenService.IsActive(token.UserId), ct)) return null;
            var changed = await db.McpOAuthTokens.Where(x => x.Id == token.Id && x.RevokedAtUtc == null)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAtUtc, now), ct);
            if (changed != 1) return null;
            return await IssueTokensAsync(token.UserId, token.ClientId, token.Scope, token.Resource, token.FamilyId, now, token.ConnectedAtUtc ?? now, ct);
        }, ct);
    }

    public async Task RevokeAsync(string? rawToken, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return;
        var now = DateTime.UtcNow;
        var hash = McpTokenService.Hash(rawToken);
        var token = await db.McpOAuthTokens.AsNoTracking().SingleOrDefaultAsync(x => x.TokenHash == hash, ct);
        if (token is null) return;
        var query = token.TokenType == RefreshType
            ? db.McpOAuthTokens.Where(x => x.FamilyId == token.FamilyId && x.RevokedAtUtc == null)
            : db.McpOAuthTokens.Where(x => x.Id == token.Id && x.RevokedAtUtc == null);
        await query.ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAtUtc, now), ct);
    }

    public async Task<List<McpOAuthConnectedClientDto>> ListConnectedClientsAsync(Guid userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var active = await (
            from token in db.McpOAuthTokens.AsNoTracking()
            join client in db.McpOAuthClients.AsNoTracking() on token.ClientId equals client.ClientId
            where token.UserId == userId && token.TokenType == RefreshType && token.RevokedAtUtc == null && token.ExpiresAtUtc > now
            select new { token.ClientId, client.ClientName, token.ConnectedAtUtc }).ToListAsync(ct);

        return active
            .GroupBy(x => new { x.ClientId, x.ClientName })
            .Select(g => new McpOAuthConnectedClientDto(g.Key.ClientId, g.Key.ClientName, g.Min(x => x.ConnectedAtUtc)))
            .OrderBy(x => x.ClientName, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public Task RevokeClientAsync(Guid userId, string clientId, CancellationToken ct) =>
        db.McpOAuthTokens.Where(x => x.UserId == userId && x.ClientId == clientId && x.RevokedAtUtc == null)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.RevokedAtUtc, DateTime.UtcNow), ct);

    public async Task<McpOAuthToken?> ValidateAccessTokenAsync(string rawToken, CancellationToken ct)
    {
        if (rawToken.Length is < 40 or > 200 || !rawToken.StartsWith(AccessPrefix, StringComparison.Ordinal)) return null;
        var hash = McpTokenService.Hash(rawToken);
        var now = DateTime.UtcNow;
        var resource = Resource;
        var token = await db.McpOAuthTokens.AsNoTracking().SingleOrDefaultAsync(x => x.TokenHash == hash && x.TokenType == AccessType
            && x.Resource == resource && x.RevokedAtUtc == null && x.ExpiresAtUtc > now, ct);
        if (token is null || !await db.Users.AnyAsync(McpTokenService.IsActive(token.UserId), ct)) return null;
        return token;
    }

    private async Task<McpOAuthTokenResponse> IssueTokensAsync(Guid userId, string clientId, string scope, string resource,
        Guid familyId, DateTime now, DateTime connectedAtUtc, CancellationToken ct)
    {
        var scopes = scope.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var access = AccessPrefix + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var refresh = RefreshPrefix + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(48));
        db.McpOAuthTokens.AddRange(
            new McpOAuthToken
            {
                TokenHash = McpTokenService.Hash(access), TokenType = AccessType, ClientId = clientId, UserId = userId,
                Scope = string.Join(' ', scopes.Where(x => x != "offline_access")), Resource = resource,
                FamilyId = familyId, ConnectedAtUtc = connectedAtUtc, ExpiresAtUtc = now.AddMinutes(AccessMinutes),
            },
            new McpOAuthToken
            {
                TokenHash = McpTokenService.Hash(refresh), TokenType = RefreshType, ClientId = clientId, UserId = userId,
                Scope = scope, Resource = resource, FamilyId = familyId, ConnectedAtUtc = connectedAtUtc,
                ExpiresAtUtc = now.AddDays(RefreshDays),
            });
        await db.SaveChangesAsync(ct);
        return new(access, "Bearer", AccessMinutes * 60, refresh, string.Join(' ', scopes));
    }

    private async Task<T?> InTransactionAsync<T>(Func<Task<T?>> operation, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var result = await operation();
        await transaction.CommitAsync(ct);
        return result;
    }

    /// <summary>Empty = read only. Write requires read.</summary>
    private static string[]? ParseScopes(string? value)
    {
        var requested = (value ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries).Distinct(StringComparer.Ordinal).ToArray();
        if (requested.Length == 0) requested = [McpOptions.ReadScope];
        if (requested.Any(x => !SupportedScopes.Contains(x))) return null;
        if (requested.Contains(McpOptions.WriteScope) && !requested.Contains(McpOptions.ReadScope)) return null;
        if (!requested.Contains(McpOptions.ReadScope)) requested = [McpOptions.ReadScope, .. requested];
        return requested;
    }

    private static string[] Strings(JsonElement input, string property, string[] fallback) =>
        input.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Array
            ? value.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).Distinct().ToArray()
            : fallback;

    private static string? String(JsonElement input, string property) =>
        input.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string[] RedirectUris(McpOAuthClient client) => JsonSerializer.Deserialize<string[]>(client.RedirectUrisJson) ?? [];

    private static bool IsAllowedRedirectUri(string value)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || !string.IsNullOrEmpty(uri.Fragment) || !string.IsNullOrEmpty(uri.UserInfo))
            return false;
        return uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && IsLoopback(uri.Host));
    }

    private static bool IsLoopback(string host) =>
        host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
        || (System.Net.IPAddress.TryParse(host, out var ip) && System.Net.IPAddress.IsLoopback(ip));

    private static string AddQuery(string uri, params (string Key, string Value)[] values)
    {
        var separator = uri.Contains('?') ? '&' : '?';
        return uri + separator + string.Join('&', values.Select(x => Uri.EscapeDataString(x.Key) + "=" + Uri.EscapeDataString(x.Value)));
    }

    private static string Challenge(string verifier) => WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

    private static bool FixedEquals(string left, string right) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(left), Encoding.ASCII.GetBytes(right));
}
