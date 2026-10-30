using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Api.Idempotency;
using Stockbook.Application.Abstractions;
using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record SubmitCollectionRequest(decimal? DeclaredCash, string? Note);

public record CollectionLineResponse(
    Guid Id,
    string Kind,
    string? Number,
    Guid? CustomerId,
    string? CustomerName,
    decimal Amount,
    string Method,
    Guid? ReceivingAccountId,
    string? ReceivingAccountName,
    string? Reference,
    DateTime OccurredAt,
    bool Voided,
    DateTime? VoidedAt);

[Authorize(Roles = Roles.OwnerSalesAccountant)]
[ApiController]
[Route("api/collections")]
public class CollectionsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantProvider _tenant;
    private readonly IdempotencyService _idempotency;

    public CollectionsController(
        AppDbContext db, ITenantProvider tenant, IdempotencyService idempotency)
    {
        _db = db;
        _tenant = tenant;
        _idempotency = idempotency;
    }

    /// <summary>
    /// The caller's own, unsubmitted, non-voided sales and repayments. Newest first.
    /// Expected cash is cash-method invoices plus cash-method repayments; bank, mobile,
    /// cheque and credit items are listed but never counted as cash in hand.
    /// </summary>
    [HttpGet("current")]
    public async Task<IActionResult> Current(CancellationToken ct)
    {
        var userId = User.GetUserId();
        var (invoices, payments) = await LoadUnsubmittedAsync(userId, ct);
        var lines = await BuildLinesAsync(invoices, payments, ct);
        var expectedCash = ExpectedCash(invoices, payments);

        return Ok(new
        {
            userId,
            expectedCash,
            itemCount = lines.Count,
            items = lines,
            totals = new
            {
                cash = expectedCash,
                bank = lines
                    .Where(l => l.Method == PaymentMethod.BankTransfer.ToString())
                    .GroupBy(l => new { l.ReceivingAccountId, l.ReceivingAccountName })
                    .Select(g => new
                    {
                        receivingAccountId = g.Key.ReceivingAccountId,
                        receivingAccountName = g.Key.ReceivingAccountName,
                        amount = g.Sum(l => l.Amount)
                    })
                    .ToList(),
                mobile = lines
                    .Where(l => l.Method == PaymentMethod.MobileMoney.ToString())
                    .GroupBy(l => new { l.ReceivingAccountId, l.ReceivingAccountName })
                    .Select(g => new
                    {
                        receivingAccountId = g.Key.ReceivingAccountId,
                        receivingAccountName = g.Key.ReceivingAccountName,
                        amount = g.Sum(l => l.Amount)
                    })
                    .ToList()
            }
        });
    }

    /// <summary>
    /// Stamps every unsubmitted, non-voided item created by the caller into one submission.
    /// The server computes expected cash; a client-supplied expected value is not accepted.
    /// </summary>
    [HttpPost("submit")]
    public async Task<IActionResult> Submit(SubmitCollectionRequest req, CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(req);
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.CollectionSubmit, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        if (req.DeclaredCash is null)
            return ApiErrorResults.BadRequest(
                "validation_error", "declaredCash is required.", "declaredCash");

        var declaredCash = Math.Round(
            req.DeclaredCash.Value, 2, MidpointRounding.AwayFromZero);
        if (declaredCash < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Declared cash cannot be negative.", "declaredCash");

        var note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();
        if (note is { Length: > 500 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Note cannot be longer than 500 characters.", "note");

        var userId = User.GetUserId();
        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var (invoices, payments) = await LoadUnsubmittedAsync(userId, ct);
        if (invoices.Count == 0 && payments.Count == 0)
        {
            await tx.RollbackAsync(ct);
            return ApiErrorResults.BadRequest(
                "empty_submission",
                "There are no unsubmitted sales or repayments to hand over.");
        }

        var expectedCash = ExpectedCash(invoices, payments);
        var submittedAt = DateTime.UtcNow;
        var submission = new DailySubmission
        {
            UserId = userId,
            SubmittedAt = submittedAt,
            ExpectedCash = expectedCash,
            DeclaredCash = declaredCash,
            Difference = Math.Round(
                declaredCash - expectedCash, 2, MidpointRounding.AwayFromZero),
            Note = note,
            Status = DailySubmissionStatus.Submitted
        };

        // Insert the parent first so the foreign keys on the stamped items are valid.
        _db.DailySubmissions.Add(submission);
        await _db.SaveChangesAsync(ct);

        var invoiceIds = invoices.Select(i => i.Id).ToList();
        var paymentIds = payments.Select(p => p.Id).ToList();
        var claimedInvoices = await _db.Invoices
            .Where(i => invoiceIds.Contains(i.Id)
                        && i.CreatedByUserId == userId
                        && i.VoidedAt == null
                        && i.SubmissionId == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.SubmissionId, submission.Id), ct);
        var claimedPayments = await _db.Payments
            .Where(p => paymentIds.Contains(p.Id)
                        && p.CreatedByUserId == userId
                        && p.VoidedAt == null
                        && p.SubmissionId == null)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.SubmissionId, submission.Id), ct);

        if (claimedInvoices != invoices.Count || claimedPayments != payments.Count)
        {
            // Another submission claimed some rows after we read them. Roll everything back
            // so the caller can retry and get a truthful snapshot.
            await tx.RollbackAsync(ct);
            return ApiErrorResults.Conflict(
                "collection_changed",
                "The unsubmitted items changed while submitting. Please review and try again.");
        }

        var lines = await BuildLinesAsync(invoices, payments, ct);
        var response = new
        {
            submission.Id,
            submission.UserId,
            userName = await UserDisplayNames.FindAsync(
                _db, _tenant.BusinessId, submission.UserId, ct),
            submission.SubmittedAt,
            submission.ExpectedCash,
            submission.DeclaredCash,
            submission.Difference,
            submission.Note,
            status = submission.Status.ToString(),
            submission.ConfirmedByUserId,
            confirmedByName = (string?)null,
            submission.ConfirmedAt,
            voidedAfterSubmission = 0m,
            changedAfterSubmission = false,
            lines
        };

        if (idempotencyKey is not null)
        {
            var record = _idempotency.Start(
                IdempotencyOperations.CollectionSubmit, idempotencyKey, requestHash!, userId);
            _idempotency.Complete(record, StatusCodes.Status201Created, response, submission.Id);
            _db.IdempotencyKeys.Add(record);
        }

        try
        {
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException ex)
            when (idempotencyKey is not null
                  && DbErrors.IsUniqueViolation(ex, IdempotencyRecord.UniqueIndexName))
        {
            await tx.RollbackAsync(ct);
            _db.ChangeTracker.Clear();

            var winner = await _idempotency.FindAsync(
                IdempotencyOperations.CollectionSubmit, idempotencyKey, ct);
            if (winner is null)
                return ApiErrorResults.Conflict(
                    "idempotency_conflict",
                    "This Idempotency-Key is already being processed. Please retry.");
            if (winner.RequestHash != requestHash)
                return IdempotencyKeyReused();
            return Replay(winner);
        }

        return StatusCode(StatusCodes.Status201Created, response);
    }

    /// <summary>
    /// Submission history. Sales see only their own; Owner and Accountant see all and may
    /// filter by user. Voided-after-submission rows stay linked and are summed separately.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] Guid? userId,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        CancellationToken ct)
    {
        if (from is not null && to is not null && from > to)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' cannot be after 'to'.", "from");

        var currentUserId = User.GetUserId();
        var isPrivileged = User.IsInRole(Roles.Owner) || User.IsInRole(Roles.Accountant);
        var query = _db.DailySubmissions.AsNoTracking().AsQueryable();

        if (!isPrivileged)
            query = query.Where(s => s.UserId == currentUserId);
        else if (userId is not null)
            query = query.Where(s => s.UserId == userId);

        if (from is not null)
        {
            var startUtc = BusinessTime.DayRangeUtc(from.Value).StartUtc;
            query = query.Where(s => s.SubmittedAt >= startUtc);
        }
        if (to is not null)
        {
            var endUtc = BusinessTime.DayRangeUtc(to.Value).EndUtc;
            query = query.Where(s => s.SubmittedAt < endUtc);
        }

        var submissions = await query
            .OrderByDescending(s => s.SubmittedAt)
            .ThenByDescending(s => s.Id)
            .ToListAsync(ct);

        if (submissions.Count == 0)
            return Ok(Array.Empty<object>());

        var ids = submissions.Select(s => s.Id).ToList();
        var invoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.SubmissionId != null && ids.Contains(i.SubmissionId.Value))
            .ToListAsync(ct);
        var payments = await _db.Payments.AsNoTracking()
            .Where(p => p.SubmissionId != null && ids.Contains(p.SubmissionId.Value))
            .ToListAsync(ct);

        var customerNames = await CustomerNamesAsync(
            invoices.Select(i => i.CustomerId)
                .Concat(payments.Select(p => (Guid?)p.CustomerId)), ct);
        var accountNames = await AccountNamesAsync(
            invoices.Select(i => i.ReceivingAccountId)
                .Concat(payments.Select(p => p.ReceivingAccountId)), ct);
        var userNames = await UserDisplayNames.LoadAsync(
            _db,
            _tenant.BusinessId,
            submissions.Select(s => (Guid?)s.UserId)
                .Concat(submissions.Select(s => s.ConfirmedByUserId)),
            ct);

        var invoicesBySubmission = invoices
            .Where(i => i.SubmissionId is not null)
            .ToLookup(i => i.SubmissionId!.Value);
        var paymentsBySubmission = payments
            .Where(p => p.SubmissionId is not null)
            .ToLookup(p => p.SubmissionId!.Value);

        var result = submissions.Select(s =>
        {
            var ownInvoices = invoicesBySubmission[s.Id].ToList();
            var ownPayments = paymentsBySubmission[s.Id].ToList();
            var lines = Lines(ownInvoices, ownPayments, customerNames, accountNames);
            var voidedAfter = ownInvoices
                .Where(i => i.VoidedAt is not null && i.VoidedAt > s.SubmittedAt)
                .Sum(i => i.Total)
                + ownPayments
                    .Where(p => p.VoidedAt is not null && p.VoidedAt > s.SubmittedAt)
                    .Sum(p => p.Amount);

            return new
            {
                s.Id,
                s.UserId,
                userName = userNames.GetValueOrDefault(s.UserId),
                s.SubmittedAt,
                s.ExpectedCash,
                s.DeclaredCash,
                s.Difference,
                s.Note,
                status = s.Status.ToString(),
                s.ConfirmedByUserId,
                confirmedByName = s.ConfirmedByUserId is null
                    ? null
                    : userNames.GetValueOrDefault(s.ConfirmedByUserId.Value),
                s.ConfirmedAt,
                voidedAfterSubmission = voidedAfter,
                changedAfterSubmission = voidedAfter > 0,
                lines
            };
        });

        return Ok(result);
    }

    [HttpPost("{id:guid}/confirm")]
    [Authorize(Roles = Roles.OwnerAccountant)]
    public async Task<IActionResult> Confirm(Guid id, CancellationToken ct)
    {
        var submission = await _db.DailySubmissions.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (submission is null)
            return ApiErrorResults.NotFound("collection_not_found", "Collection submission not found.");

        if (submission.Status != DailySubmissionStatus.Confirmed)
        {
            submission.Status = DailySubmissionStatus.Confirmed;
            submission.ConfirmedByUserId = User.GetUserId();
            submission.ConfirmedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync(ct);
        }

        var confirmedByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, submission.ConfirmedByUserId, ct);

        return Ok(new
        {
            submission.Id,
            submission.UserId,
            status = submission.Status.ToString(),
            submission.ConfirmedByUserId,
            confirmedByName,
            submission.ConfirmedAt,
            submission.ExpectedCash,
            submission.DeclaredCash,
            submission.Difference
        });
    }

    private async Task<(List<Invoice> Invoices, List<Payment> Payments)> LoadUnsubmittedAsync(
        Guid userId, CancellationToken ct)
    {
        var invoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.CreatedByUserId == userId
                        && i.SubmissionId == null
                        && i.VoidedAt == null)
            .OrderByDescending(i => i.IssuedAt)
            .ToListAsync(ct);

        var payments = await _db.Payments.AsNoTracking()
            .Where(p => p.CreatedByUserId == userId
                        && p.SubmissionId == null
                        && p.VoidedAt == null)
            .OrderByDescending(p => p.ReceivedAt)
            .ToListAsync(ct);

        return (invoices, payments);
    }

    private async Task<List<CollectionLineResponse>> BuildLinesAsync(
        List<Invoice> invoices, List<Payment> payments, CancellationToken ct)
    {
        var customerNames = await CustomerNamesAsync(
            invoices.Select(i => i.CustomerId)
                .Concat(payments.Select(p => (Guid?)p.CustomerId)), ct);
        var accountNames = await AccountNamesAsync(
            invoices.Select(i => i.ReceivingAccountId)
                .Concat(payments.Select(p => p.ReceivingAccountId)), ct);
        return Lines(invoices, payments, customerNames, accountNames);
    }

    private static List<CollectionLineResponse> Lines(
        List<Invoice> invoices,
        List<Payment> payments,
        Dictionary<Guid, string> customerNames,
        Dictionary<Guid, string> accountNames)
    {
        var invoiceLines = invoices.Select(i => new CollectionLineResponse(
            i.Id,
            "Invoice",
            i.Number,
            i.CustomerId,
            i.CustomerId is null ? null : customerNames.GetValueOrDefault(i.CustomerId.Value),
            i.Total,
            i.Type == InvoiceType.Credit
                ? "Credit"
                : (i.Method ?? PaymentMethod.Cash).ToString(),
            i.ReceivingAccountId,
            i.ReceivingAccountId is null
                ? null
                : accountNames.GetValueOrDefault(i.ReceivingAccountId.Value),
            i.PaymentReference,
            i.IssuedAt,
            i.IsVoided,
            i.VoidedAt));

        var paymentLines = payments.Select(p => new CollectionLineResponse(
            p.Id,
            "Payment",
            null,
            p.CustomerId,
            customerNames.GetValueOrDefault(p.CustomerId),
            p.Amount,
            p.Method.ToString(),
            p.ReceivingAccountId,
            p.ReceivingAccountId is null
                ? null
                : accountNames.GetValueOrDefault(p.ReceivingAccountId.Value),
            p.Reference,
            p.ReceivedAt,
            p.IsVoided,
            p.VoidedAt));

        return invoiceLines
            .Concat(paymentLines)
            .OrderByDescending(l => l.OccurredAt)
            .ThenByDescending(l => l.Id)
            .ToList();
    }

    private async Task<Dictionary<Guid, string>> CustomerNamesAsync(
        IEnumerable<Guid?> customerIds, CancellationToken ct)
    {
        var ids = customerIds
            .Where(id => id is not null)
            .Select(id => id!.Value)
            .Distinct()
            .ToList();
        if (ids.Count == 0) return new Dictionary<Guid, string>();

        return await _db.Customers.AsNoTracking()
            .Where(c => ids.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);
    }

    private async Task<Dictionary<Guid, string>> AccountNamesAsync(
        IEnumerable<Guid?> accountIds, CancellationToken ct)
    {
        var ids = accountIds
            .Where(id => id is not null)
            .Select(id => id!.Value)
            .Distinct()
            .ToList();
        if (ids.Count == 0) return new Dictionary<Guid, string>();

        return await _db.ReceivingAccounts.AsNoTracking()
            .Where(a => ids.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, a => a.Name, ct);
    }

    private static decimal ExpectedCash(List<Invoice> invoices, List<Payment> payments) =>
        invoices
            .Where(i => i.Type == InvoiceType.Cash
                        && (i.Method ?? PaymentMethod.Cash) == PaymentMethod.Cash)
            .Sum(i => i.Total)
        + payments
            .Where(p => p.Method == PaymentMethod.Cash)
            .Sum(p => p.Amount);

    private IActionResult Replay(IdempotencyRecord record)
    {
        if (record.StatusCode == 0 || string.IsNullOrEmpty(record.ResponseJson))
            return ApiErrorResults.Conflict(
                "idempotency_conflict",
                "This Idempotency-Key is still being processed. Please retry.");

        var location = IdempotencyOperations.Location(record.Operation, record.ResourceId);
        if (location is not null) Response.Headers.Location = location;

        return new ContentResult
        {
            Content = record.ResponseJson,
            ContentType = "application/json; charset=utf-8",
            StatusCode = record.StatusCode
        };
    }

    private static ObjectResult IdempotencyKeyReused() => ApiErrorResults.Conflict(
        "idempotency_conflict",
        "This Idempotency-Key was already used with a different request.",
        IdempotencyService.HeaderName);
}
