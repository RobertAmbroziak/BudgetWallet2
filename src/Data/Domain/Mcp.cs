namespace BudgetWallet2.Data.Domain;

// MCP integration (AI assistants such as ChatGPT, Claude, Codex). Secrets are never stored: only SHA-256 hashes.

/// <summary>Manual Bearer token created by the user in "Integracje AI" (for Claude Code, Codex and similar clients).</summary>
public class McpAccessToken
{
    public int Id { get; set; }

    /// <summary>Id shown to the user; the database id is never exposed.</summary>
    public Guid PublicId { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string TokenHash { get; set; } = string.Empty;

    public bool CanWrite { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? RevokedAtUtc { get; set; }
}

/// <summary>
/// Idempotency record of one MCP write. Reserved before the change is made, so an interrupted operation is never
/// replayed blindly: the client must read the current state instead.
/// </summary>
public class McpOperation
{
    public int Id { get; set; }

    public Guid UserId { get; set; }

    public Guid OperationId { get; set; }

    public string Tool { get; set; } = string.Empty;

    public string Fingerprint { get; set; } = string.Empty;

    public bool Completed { get; set; }

    public string? ResultJson { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>OAuth client registered dynamically (RFC 7591) by an MCP client such as ChatGPT or Claude. Public PKCE clients only.</summary>
public class McpOAuthClient
{
    public int Id { get; set; }

    public string ClientId { get; set; } = string.Empty;

    public string ClientName { get; set; } = string.Empty;

    public string RedirectUrisJson { get; set; } = "[]";

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Pending authorization request, waiting for the user's consent in the web app (5 minutes).</summary>
public class McpOAuthRequest
{
    public int Id { get; set; }

    public Guid PublicId { get; set; } = Guid.NewGuid();

    public string ClientId { get; set; } = string.Empty;

    public string RedirectUri { get; set; } = string.Empty;

    public string State { get; set; } = string.Empty;

    public string CodeChallenge { get; set; } = string.Empty;

    public string Scope { get; set; } = string.Empty;

    public string Resource { get; set; } = string.Empty;

    public DateTime ExpiresAtUtc { get; set; }
}

/// <summary>One-time authorization code (2 minutes), bound to the client, redirect URI and PKCE challenge.</summary>
public class McpOAuthAuthorizationCode
{
    public int Id { get; set; }

    public string CodeHash { get; set; } = string.Empty;

    public string ClientId { get; set; } = string.Empty;

    public Guid UserId { get; set; }

    public string RedirectUri { get; set; } = string.Empty;

    public string CodeChallenge { get; set; } = string.Empty;

    public string Scope { get; set; } = string.Empty;

    public string Resource { get; set; } = string.Empty;

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? ConsumedAtUtc { get; set; }
}

/// <summary>OAuth access (10 minutes) or refresh token (30 days, rotated). A reused refresh token revokes its whole family.</summary>
public class McpOAuthToken
{
    public int Id { get; set; }

    public string TokenHash { get; set; } = string.Empty;

    /// <summary>"access" or "refresh".</summary>
    public string TokenType { get; set; } = string.Empty;

    public string ClientId { get; set; } = string.Empty;

    public Guid UserId { get; set; }

    public string Scope { get; set; } = string.Empty;

    public string Resource { get; set; } = string.Empty;

    public Guid FamilyId { get; set; }

    public DateTime? ConnectedAtUtc { get; set; }

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? RevokedAtUtc { get; set; }
}
