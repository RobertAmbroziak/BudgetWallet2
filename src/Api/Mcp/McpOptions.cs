namespace BudgetWallet2.Api.Mcp;

/// <summary>
/// MCP integration for AI assistants (ChatGPT, Claude, Codex). Off by default (Mcp__Enabled=false):
/// then /mcp, OAuth endpoints and token management answer 404.
/// </summary>
public sealed class McpOptions
{
    public const string Section = "Mcp";
    public const string AuthenticationScheme = "BudgetWalletMcp";
    public const string Policy = "BudgetWalletMcp";
    public const string ScopeClaim = "bw_mcp_scope";
    public const string ClientClaim = "bw_mcp_client";
    public const string ReadScope = "budgetwallet.read";
    public const string WriteScope = "budgetwallet.write";

    public bool Enabled { get; set; }

    /// <summary>
    /// Public origin of this API, e.g. https://api.example.pl. /mcp, /oauth/* and /.well-known/* live there.
    /// Empty = taken from the request (allowed only for localhost or HTTPS).
    /// </summary>
    public string? PublicOrigin { get; set; }
}
