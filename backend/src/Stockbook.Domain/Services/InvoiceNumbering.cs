namespace Stockbook.Domain.Services;

public static class InvoiceNumbering
{
    /// <summary>Invoice numbers are unique per business, e.g. INV-2026-00042.</summary>
    public static string Format(int sequence, DateTime issuedAt) =>
        $"INV-{issuedAt.Year}-{sequence:D5}";
}
