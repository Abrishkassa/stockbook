using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Stockbook.Infrastructure.Persistence;

public static class DbErrors
{
    /// <summary>Postgres SQLSTATE 23505 = unique constraint violation.</summary>
    public static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: "23505" };
}
