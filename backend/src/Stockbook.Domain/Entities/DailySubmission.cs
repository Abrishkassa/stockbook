namespace Stockbook.Domain.Entities;

public enum DailySubmissionStatus { Submitted = 1, Confirmed = 2 }

/// <summary>
/// One salesperson's declaration for the items they have recorded but not yet handed over.
/// The expected amount is always computed by the server; Difference is declared minus
/// expected, so a positive value means over and a negative value means short.
/// </summary>
public class DailySubmission : TenantEntity
{
    public Guid UserId { get; set; }
    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;
    public decimal ExpectedCash { get; set; }
    public decimal DeclaredCash { get; set; }
    public decimal Difference { get; set; }
    public string? Note { get; set; }
    public DailySubmissionStatus Status { get; set; } = DailySubmissionStatus.Submitted;
    public Guid? ConfirmedByUserId { get; set; }
    public DateTime? ConfirmedAt { get; set; }
}
