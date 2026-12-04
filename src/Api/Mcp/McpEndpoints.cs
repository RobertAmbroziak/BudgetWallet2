using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using ModelContextProtocol.AspNetCore;

namespace BudgetWallet2.Api.Mcp;

/// <summary>
/// Wiring of the MCP integration:
///   /mcp                                     MCP server (Streamable HTTP, stateless), MCP tokens only
///   /.well-known/oauth-protected-resource    RFC 9728 metadata (where to get a token)
///   /.well-known/oauth-authorization-server  RFC 8414 metadata
///   /oauth/register | authorize | token | revoke
///   /api/mcp/...                             web app (JWT session): consent, connected apps, manual tokens, instructions
/// Everything answers 404 while Mcp:Enabled is false.
/// </summary>
public static class McpEndpoints
{
    public static IServiceCollection AddBudgetWalletMcp(this IServiceCollection services, IConfiguration config, AuthenticationBuilder authentication)
    {
        services.AddOptions<McpOptions>().Bind(config.GetSection(McpOptions.Section));
        services.AddScoped<McpTokenService>();
        services.AddScoped<McpOAuthService>();
        services.AddScoped<McpWriteStore>();
        services.AddScoped<McpFinanceService>();

        authentication.AddScheme<AuthenticationSchemeOptions, McpAuthenticationHandler>(McpOptions.AuthenticationScheme, _ => { });
        services.AddAuthorizationBuilder().AddPolicy(McpOptions.Policy, policy => policy
            .AddAuthenticationSchemes(McpOptions.AuthenticationScheme)
            .RequireAuthenticatedUser()
            .RequireClaim(McpOptions.ScopeClaim, McpOptions.ReadScope));

        services.AddRateLimiter(o =>
        {
            o.AddPolicy("mcp", ctx => RateLimitPartition.GetFixedWindowLimiter(
                ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            o.AddPolicy("mcp-oauth-register", ctx => RateLimitPartition.GetFixedWindowLimiter(
                ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromHours(1), QueueLimit = 0 }));
        });

        services.AddMcpServer(o =>
            {
                o.ServerInfo = new() { Name = "BudgetWallet", Version = "1.0.0" };
                o.ServerInstructions = BudgetWalletTools.ServerInstructions;
            })
            .WithHttpTransport(o => o.SessionMode = HttpServerSessionMode.Stateless)
            .WithTools<BudgetWalletTools>();

        return services;
    }

    public static IEndpointRouteBuilder MapBudgetWalletMcp(this IEndpointRouteBuilder app)
    {
        var enabled = app.ServiceProvider.GetRequiredService<IOptions<McpOptions>>().Value.Enabled;

        MapManagement(app.MapGroup("/api/mcp"), enabled);
        if (!enabled) return app;

        app.MapMcp("/mcp").RequireAuthorization(McpOptions.Policy).RequireRateLimiting("mcp");
        MapOAuth(app);
        return app;
    }

    // ------------------------------------------------------------------
    // OAuth 2.1 for MCP clients (public, no session)
    // ------------------------------------------------------------------

    private static void MapOAuth(IEndpointRouteBuilder app)
    {
        IResult AuthorizationMetadata(McpOAuthService oauth)
        {
            var origin = oauth.Origin;
            return Results.Json(new
            {
                issuer = origin,
                authorization_endpoint = origin + "/oauth/authorize",
                token_endpoint = origin + "/oauth/token",
                registration_endpoint = origin + "/oauth/register",
                revocation_endpoint = origin + "/oauth/revoke",
                response_types_supported = new[] { "code" },
                response_modes_supported = new[] { "query" },
                grant_types_supported = new[] { "authorization_code", "refresh_token" },
                token_endpoint_auth_methods_supported = new[] { "none" },
                code_challenge_methods_supported = new[] { "S256" },
                scopes_supported = new[] { McpOptions.ReadScope, McpOptions.WriteScope, "offline_access" },
            });
        }

        IResult ResourceMetadata(McpOAuthService oauth) => Results.Json(new
        {
            resource = oauth.Resource,
            authorization_servers = new[] { oauth.Origin },
            scopes_supported = new[] { McpOptions.ReadScope, McpOptions.WriteScope },
            bearer_methods_supported = new[] { "header" },
            resource_name = "BudgetWallet",
            resource_documentation = oauth.FrontendOrigin + "/integracje-ai",
        });

        app.MapGet("/.well-known/oauth-authorization-server", AuthorizationMetadata).AllowAnonymous();
        app.MapGet("/.well-known/oauth-authorization-server/mcp", AuthorizationMetadata).AllowAnonymous();
        app.MapGet("/.well-known/openid-configuration", AuthorizationMetadata).AllowAnonymous();
        app.MapGet("/.well-known/oauth-protected-resource", ResourceMetadata).AllowAnonymous();
        app.MapGet("/.well-known/oauth-protected-resource/mcp", ResourceMetadata).AllowAnonymous();

        app.MapPost("/oauth/register", async (JsonElement input, McpOAuthService oauth, CancellationToken ct) =>
        {
            try
            {
                return Results.Json(await oauth.RegisterAsync(input, ct), statusCode: StatusCodes.Status201Created);
            }
            catch (McpOAuthException ex)
            {
                return OAuthError(ex.Error, ex.Message);
            }
        }).AllowAnonymous().RequireRateLimiting("mcp-oauth-register");

        // The user decides in the web app: /mcp-zgoda?request=... (login first when needed).
        app.MapGet("/oauth/authorize", async (
            [FromQuery(Name = "response_type")] string? responseType,
            [FromQuery(Name = "client_id")] string? clientId,
            [FromQuery(Name = "redirect_uri")] string? redirectUri,
            [FromQuery] string? state,
            [FromQuery(Name = "code_challenge")] string? challenge,
            [FromQuery(Name = "code_challenge_method")] string? challengeMethod,
            [FromQuery] string? scope,
            [FromQuery] string? resource,
            McpOAuthService oauth,
            CancellationToken ct) =>
        {
            var requestId = await oauth.BeginAuthorizationAsync(responseType, clientId, redirectUri, state, challenge, challengeMethod, scope, resource, ct);
            return requestId is null
                ? OAuthError("invalid_request", "Invalid OAuth authorization request.")
                : Results.Redirect($"{oauth.FrontendOrigin}/mcp-zgoda?request={requestId:D}");
        }).AllowAnonymous();

        app.MapPost("/oauth/token", async (HttpRequest request, HttpResponse response, McpOAuthService oauth, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return OAuthError("invalid_request", "Use application/x-www-form-urlencoded.");
            var form = await request.ReadFormAsync(ct);
            var token = (string?)form["grant_type"] switch
            {
                "authorization_code" => await oauth.ExchangeCodeAsync(form["client_id"], form["code"], form["redirect_uri"], form["code_verifier"], form["resource"], ct),
                "refresh_token" => await oauth.RefreshAsync(form["client_id"], form["refresh_token"], form["resource"], ct),
                _ => null,
            };
            if (token is null) return OAuthError("invalid_grant", "The authorization grant is invalid, expired, or already used.");
            response.Headers.CacheControl = "no-store";
            response.Headers.Pragma = "no-cache";
            return Results.Json(new
            {
                access_token = token.AccessToken,
                token_type = token.TokenType,
                expires_in = token.ExpiresIn,
                refresh_token = token.RefreshToken,
                scope = token.Scope,
            });
        }).AllowAnonymous().DisableAntiforgery();

        app.MapPost("/oauth/revoke", async (HttpRequest request, McpOAuthService oauth, CancellationToken ct) =>
        {
            if (request.HasFormContentType) await oauth.RevokeAsync((await request.ReadFormAsync(ct))["token"], ct);
            return Results.Ok();
        }).AllowAnonymous().DisableAntiforgery();
    }

    // ------------------------------------------------------------------
    // Web app (logged-in user, JWT session)
    // ------------------------------------------------------------------

    private static void MapManagement(RouteGroupBuilder api, bool enabled)
    {
        api.MapGet("/info", (McpOAuthService oauth) =>
            Results.Ok(new { enabled, serverUrl = enabled ? oauth.Resource : null })).AllowAnonymous();

        if (!enabled) return;

        // Shown on the consent page before the user decides. Contains no secrets.
        api.MapGet("/oauth/requests/{id:guid}", async (Guid id, McpOAuthService oauth, CancellationToken ct) =>
            await oauth.GetRequestAsync(id, ct) is { } request ? Results.Ok(request) : Results.NotFound()).RequireAuthorization();

        api.MapPost("/oauth/consent", async (McpOAuthConsentRequest input, ClaimsPrincipal user, McpOAuthService oauth, CancellationToken ct) =>
        {
            var result = await oauth.CompleteAuthorizationAsync(input.RequestId, UserId(user), input.Approve, ct);
            return result is null
                ? Error(L.T("Prośba o dostęp wygasła albo jest już nieważna. Rozpocznij łączenie ponownie w aplikacji AI.", "The access request has expired or is no longer valid. Start connecting again in the AI app."))
                : Results.Ok(result);
        }).RequireAuthorization();

        api.MapGet("/oauth/clients", async (ClaimsPrincipal user, McpOAuthService oauth, CancellationToken ct) =>
            Results.Ok(await oauth.ListConnectedClientsAsync(UserId(user), ct))).RequireAuthorization();

        api.MapDelete("/oauth/clients/{clientId}", async (string clientId, ClaimsPrincipal user, McpOAuthService oauth, CancellationToken ct) =>
        {
            await oauth.RevokeClientAsync(UserId(user), clientId, ct);
            return Results.NoContent();
        }).RequireAuthorization();

        api.MapGet("/tokens", async (ClaimsPrincipal user, McpTokenService tokens, CancellationToken ct) =>
            Results.Ok(await tokens.ListAsync(UserId(user), ct))).RequireAuthorization();

        api.MapPost("/tokens", async (CreateMcpTokenRequest input, ClaimsPrincipal user, McpTokenService tokens, CancellationToken ct) =>
        {
            var (token, error) = await tokens.CreateAsync(UserId(user), input, ct);
            return token is null ? Error(error!) : Results.Ok(token);
        }).RequireAuthorization();

        api.MapDelete("/tokens/{id:guid}", async (Guid id, ClaimsPrincipal user, McpTokenService tokens, CancellationToken ct) =>
            await tokens.RevokeAsync(UserId(user), id, ct) ? Results.NoContent() : Results.NotFound()).RequireAuthorization();

        api.MapGet("/instructions", async (ClaimsPrincipal user, McpTokenService tokens, CancellationToken ct) =>
            Results.Ok(new McpInstructionsDto(await tokens.GetInstructionsAsync(UserId(user), ct)))).RequireAuthorization();

        api.MapPut("/instructions", async (McpInstructionsDto input, ClaimsPrincipal user, McpTokenService tokens, CancellationToken ct) =>
        {
            var (instructions, error) = await tokens.UpdateInstructionsAsync(UserId(user), input.Instructions, ct);
            return instructions is null ? Error(error!) : Results.Ok(new McpInstructionsDto(instructions));
        }).RequireAuthorization();
    }

    private static Guid UserId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(JwtRegisteredClaimNames.Sub)!);

    private static IResult Error(string message) => Results.BadRequest(new { code = "validation", message, errors = new[] { message } });

    private static IResult OAuthError(string error, string description) =>
        Results.Json(new { error, error_description = description }, statusCode: StatusCodes.Status400BadRequest);
}
