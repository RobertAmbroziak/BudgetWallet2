using System.Text.Json.Nodes;
using BudgetWallet2.Data;
using BudgetWallet2.Data.Domain;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol;

namespace BudgetWallet2.Api.Mcp;

/// <summary>
/// Idempotent MCP writes. Each write carries an operationId chosen by the client. The same id with the same
/// parameters returns the stored result without repeating the change; the same id with other parameters is refused.
/// The reservation is committed before the change, so an interrupted write is never replayed blindly.
/// </summary>
public sealed class McpWriteStore(AppDbContext db)
{
    public async Task<JsonNode?> ExecuteAsync(Guid userId, Guid operationId, string tool, string fingerprint,
        Func<Task<JsonNode?>> operation, CancellationToken ct)
    {
        var existing = await FindAsync(userId, operationId, ct);
        if (existing is not null) return Replay(existing, tool, fingerprint);

        var record = new McpOperation { UserId = userId, OperationId = operationId, Tool = tool, Fingerprint = fingerprint };
        db.McpOperations.Add(record);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // A parallel request may have reserved the same id. Other database errors are not hidden.
            db.Entry(record).State = EntityState.Detached;
            existing = await FindAsync(userId, operationId, ct);
            if (existing is null) throw;
            return Replay(existing, tool, fingerprint);
        }

        // On failure the reservation stays incomplete: the client must read the state instead of retrying blindly.
        var result = await operation();

        db.ChangeTracker.Clear();
        record = await db.McpOperations.SingleAsync(x => x.UserId == userId && x.OperationId == operationId, ct);
        record.ResultJson = result?.ToJsonString() ?? "null";
        record.Completed = true;
        await db.SaveChangesAsync(ct);
        return result;
    }

    /// <summary>
    /// Releases a reservation whose operation was rejected by validation before anything was saved,
    /// so the client may fix the input and retry with the same id.
    /// </summary>
    public async Task ReleaseAsync(Guid userId, Guid operationId, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await db.McpOperations.Where(x => x.UserId == userId && x.OperationId == operationId && !x.Completed).ExecuteDeleteAsync(ct);
    }

    private Task<McpOperation?> FindAsync(Guid userId, Guid operationId, CancellationToken ct) =>
        db.McpOperations.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId && x.OperationId == operationId, ct);

    private static JsonNode? Replay(McpOperation record, string tool, string fingerprint)
    {
        if (record.Tool != tool || record.Fingerprint != fingerprint)
            throw new McpException("This operationId belongs to a different request. Read the current state, then use a new operationId for a new change.");
        if (!record.Completed)
            throw new McpException("This operation is pending or its outcome is uncertain. Read the current expenses before making another change. Do not retry automatically with a new operationId.");
        return JsonNode.Parse(record.ResultJson!);
    }
}
