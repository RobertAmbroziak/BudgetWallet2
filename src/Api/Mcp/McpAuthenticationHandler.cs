using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace BudgetWallet2.Api.Mcp;

/// <summary>
/// Authenticates /mcp with an MCP token only: an OAuth access token (bwm_oauth_...) or a manual token (bwm_...).
/// The web app's JWT session is never accepted here, and MCP tokens are never accepted by /api.
/// The principal carries "sub" (user id) like the JWT, plus scope claims.
/// </summary>
public sealed class McpAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    McpTokenService tokens,
    McpOAuthService oauth)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string? header = Request.Headers.Authorization;
        if (header is null || !header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return AuthenticateResult.NoResult();
        var raw = header["Bearer ".Length..].Trim();
        if (raw.Length == 0) return AuthenticateResult.NoResult();

        var claims = new List<Claim>();
        if (raw.StartsWith(McpOAuthService.AccessPrefix, StringComparison.Ordinal))
        {
            var token = await oauth.ValidateAccessTokenAsync(raw, Context.RequestAborted);
            if (token is null) return AuthenticateResult.Fail("Invalid, expired or revoked BudgetWallet OAuth access token.");
            claims.Add(new Claim(JwtRegisteredClaimNames.Sub, token.UserId.ToString()));
            claims.Add(new Claim(McpOptions.ClientClaim, token.ClientId));
            claims.AddRange(token.Scope.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(s => new Claim(McpOptions.ScopeClaim, s)));
        }
        else
        {
            var token = await tokens.ValidateAsync(raw, Context.RequestAborted);
            if (token is null) return AuthenticateResult.Fail("Invalid, expired or revoked BudgetWallet integration token.");
            claims.Add(new Claim(JwtRegisteredClaimNames.Sub, token.UserId.ToString()));
            claims.Add(new Claim(McpOptions.ClientClaim, "token:" + token.PublicId));
            claims.Add(new Claim(McpOptions.ScopeClaim, McpOptions.ReadScope));
            if (token.CanWrite) claims.Add(new Claim(McpOptions.ScopeClaim, McpOptions.WriteScope));
        }

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, McpOptions.AuthenticationScheme));
        return AuthenticateResult.Success(new AuthenticationTicket(principal, McpOptions.AuthenticationScheme));
    }

    /// <summary>401 with the protected resource metadata, so MCP clients can discover OAuth (RFC 9728).</summary>
    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.WWWAuthenticate =
            $"Bearer resource_metadata=\"{oauth.Origin}/.well-known/oauth-protected-resource\", scope=\"{McpOptions.ReadScope} {McpOptions.WriteScope}\"";
        return Task.CompletedTask;
    }

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status403Forbidden;
        Response.Headers.WWWAuthenticate =
            $"Bearer error=\"insufficient_scope\", scope=\"{McpOptions.ReadScope}\", resource_metadata=\"{oauth.Origin}/.well-known/oauth-protected-resource\"";
        return Task.CompletedTask;
    }
}
