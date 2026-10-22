namespace Stockbook.Domain.Entities;

/// <summary>
/// One row per business holding the last invoice number handed out. It exists because
/// "MAX(number) + 1" is racy: two requests would read the same maximum and one would
/// fail on the unique index. Incrementing this row with a single UPDATE makes Postgres
/// lock it, so the second request waits and gets the next number instead.
/// </summary>
public class InvoiceSequence
{
    public Guid BusinessId { get; set; }
    public int LastNumber { get; set; }
}
