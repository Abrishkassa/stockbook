using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Stockbook.Infrastructure.Persistence;

public static class DbErrors
{
    /// <summary>Postgres SQLSTATE 23505 = unique constraint violation.</summary>
    public static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: "23505" };

    /// <summary>
    /// True only for the named index. Invoice creation has two unique constraints in one
    /// transaction (invoice number and idempotency key), and each needs a different response.
    /// </summary>
    public static bool IsUniqueViolation(DbUpdateException ex, string constraintName) =>
        ex.InnerException is PostgresException
        {
            SqlState: "23505",
            ConstraintName: { } actual
        } && string.Equals(actual, constraintName, StringComparison.OrdinalIgnoreCase);
}
