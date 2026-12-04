using Microsoft.AspNetCore.Identity;

namespace BudgetWallet2.Data.Domain;

public class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;

    public string? PictureUrl { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    /// <summary>Optional personal instructions for AI assistants (MCP), e.g. "Biedronka is always Spożywcze". Max 2000 characters.</summary>
    public string McpInstructions { get; set; } = string.Empty;
}
