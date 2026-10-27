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

public record CreatePaymentRequest(
    Guid CustomerId,
    decimal Amount,
    string? Method,
    DateTime? Date,
    string? Reference,
    Guid? ReceivingAccountId);

[Authorize(Roles = Roles.OwnerSalesAccountant)]
[ApiController]
[Route("api/payments")]
public class PaymentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantProvider _tenant;
    private readonly IdempotencyService _idempotency;

    public PaymentsController(
        AppDbContext db, ITenantProvider tenant, IdempotencyService idempotency)
    {
        _db = db;
        _tenant = tenant;
        _idempotency = idempotency;
    }

    /// <summary>
    /// Records money received from a customer. A payment is not tied to one invoice:
    /// <see cref="Stockbook.Domain.Services.CreditAging"/> applies it to the oldest
    /// invoices first when it works out what is still owed. A retry with the same
    /// Idempotency-Key returns the original payment instead of recording it twice.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Create(CreatePaymentRequest req, CancellationToken ct)
    {
        if (!IdempotencyService.TryReadKey(Request, out var idempotencyKey, out var keyError))
            return ApiErrorResults.BadRequest(
                "validation_error", keyError!, IdempotencyService.HeaderName);

        var requestHash = idempotencyKey is null ? null : IdempotencyService.HashRequest(req);
        if (idempotencyKey is not null)
        {
            var existing = await _idempotency.FindAsync(
                IdempotencyOperations.PaymentCreate, idempotencyKey, ct);
            if (existing is not null)
            {
                if (existing.RequestHash != requestHash)
                    return IdempotencyKeyReused();
                return Replay(existing);
            }
        }

        // Round before validating: 0.004 "positive" amount is really zero once stored,
        // and a payment of zero should never reach the ledger.
        var amount = Math.Round(req.Amount, 2, MidpointRounding.AwayFromZero);
        if (amount <= 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Amount must be at least 0.01 ETB.", "amount");

        if (!Enum.TryParse<PaymentMethod>(req.Method, ignoreCase: true, out var method)
            || !Enum.IsDefined(method))
            return ApiErrorResults.BadRequest(
                "unknown_payment_method",
                $"Unknown payment method '{req.Method}'. Use Cash, BankTransfer, MobileMoney or Cheque.",
                "method");

        var reference = string.IsNullOrWhiteSpace(req.Reference) ? null : req.Reference.Trim();
        if (reference is { Length: > 100 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Reference cannot be longer than 100 characters.", "reference");

        var (receivingAccount, ruleError) = await ReceivingAccountRules.ValidateAsync(
            _db, method, req.ReceivingAccountId, reference, "reference", ct);
        if (ruleError is not null)
            return ApiErrorResults.BadRequest(
                ruleError.Code, ruleError.Message, ruleError.Field);

        // The query filter hides other tenants' customers, so another business's id
        // looks exactly like an id that does not exist.
        var customerExists = await _db.Customers.AnyAsync(c => c.Id == req.CustomerId, ct);
        if (!customerExists)
            return ApiErrorResults.BadRequest(
                "customer_not_found",
                $"Customer '{req.CustomerId}' was not found for this business.",
                "customerId");

        var currentUserId = User.GetUserId();
        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, currentUserId, ct);
        var payment = new Payment
        {
            CustomerId = req.CustomerId,
            Amount = amount,
            Method = method,
            ReceivingAccountId = receivingAccount?.Id,
            // Only the Owner may backdate a receipt; staff input uses server time so a
            // past day's collections report cannot be rewritten after the fact.
            ReceivedAt = Dates.AsUtc(
                User.IsInRole(Roles.Owner) && req.Date is not null
                    ? req.Date.Value
                    : DateTime.UtcNow),
            Reference = reference,
            CreatedByUserId = currentUserId
        };

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        _db.Payments.Add(payment);

        var response = new
        {
            payment.Id,
            payment.CustomerId,
            payment.Amount,
            method = payment.Method.ToString(),
            payment.ReceivingAccountId,
            receivingAccountName = receivingAccount?.Name,
            payment.ReceivedAt,
            payment.Reference,
            createdByUserId = currentUserId,
            createdByName,
            voided = false
        };

        if (idempotencyKey is not null)
        {
            var record = _idempotency.Start(
                IdempotencyOperations.PaymentCreate, idempotencyKey, requestHash!, currentUserId);
            _idempotency.Complete(record, StatusCodes.Status201Created, response, payment.Id);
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
                IdempotencyOperations.PaymentCreate, idempotencyKey, ct);
            if (winner is null)
                return ApiErrorResults.Conflict(
                    "idempotency_conflict",
                    "This Idempotency-Key is already being processed. Please retry.");
            if (winner.RequestHash != requestHash)
                return IdempotencyKeyReused();
            return Replay(winner);
        }

        return CreatedAtAction(nameof(GetById), new { id = payment.Id }, response);
    }

    /// <summary>
    /// Newest first, with optional business-day range, customer and limit. Voided rows
    /// remain visible so the list can explain a past receipt that was later reversed.
    /// </summary>
    [HttpGet]
    [Authorize(Roles = Roles.OwnerAccountant)]
    public async Task<IActionResult> List(
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] Guid? customerId,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        if (from is not null && to is not null && from > to)
            return ApiErrorResults.BadRequest(
                "validation_error", "'from' cannot be after 'to'.", "from");

        var take = limit ?? 50;
        if (take is < 1 or > 200)
            return ApiErrorResults.BadRequest(
                "validation_error", "limit must be between 1 and 200.", "limit");

        var query = _db.Payments.AsNoTracking().AsQueryable();

        if (from is not null)
        {
            var startUtc = BusinessTime.DayRangeUtc(from.Value).StartUtc;
            query = query.Where(p => p.ReceivedAt >= startUtc);
        }
        if (to is not null)
        {
            var endUtc = BusinessTime.DayRangeUtc(to.Value).EndUtc;
            query = query.Where(p => p.ReceivedAt < endUtc);
        }
        if (customerId is not null)
            query = query.Where(p => p.CustomerId == customerId);

        var payments = await query
            .OrderByDescending(p => p.ReceivedAt)
            .ThenByDescending(p => p.Id)
            .Take(take)
            .ToListAsync(ct);

        var customerIds = payments.Select(p => p.CustomerId).Distinct().ToList();
        var names = await _db.Customers.AsNoTracking()
            .Where(c => customerIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, ct);

        var accountIds = payments
            .Where(p => p.ReceivingAccountId is not null)
            .Select(p => p.ReceivingAccountId!.Value)
            .Distinct()
            .ToList();
        var accountNames = await _db.ReceivingAccounts.AsNoTracking()
            .Where(a => accountIds.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, a => a.Name, ct);

        var createdByNames = await UserDisplayNames.LoadAsync(
            _db, _tenant.BusinessId, payments.Select(p => p.CreatedByUserId), ct);

        var result = payments.Select(p => new
        {
            p.Id,
            p.CustomerId,
            customerName = names.GetValueOrDefault(p.CustomerId),
            p.Amount,
            method = p.Method.ToString(),
            p.ReceivingAccountId,
            receivingAccountName = p.ReceivingAccountId is null
                ? null
                : accountNames.GetValueOrDefault(p.ReceivingAccountId.Value),
            p.ReceivedAt,
            p.Reference,
            voided = p.IsVoided,
            p.VoidedAt,
            p.VoidReason,
            p.CreatedByUserId,
            createdByName = p.CreatedByUserId is null
                ? null
                : createdByNames.GetValueOrDefault(p.CreatedByUserId.Value)
        });

        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Roles = Roles.OwnerAccountant)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var payment = await _db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        if (payment is null)
            return ApiErrorResults.NotFound("payment_not_found", "Payment not found.");

        var receivingAccountName = payment.ReceivingAccountId is null
            ? null
            : await _db.ReceivingAccounts.AsNoTracking()
                .Where(a => a.Id == payment.ReceivingAccountId)
                .Select(a => a.Name)
                .FirstOrDefaultAsync(ct);

        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, payment.CreatedByUserId, ct);

        return Ok(new
        {
            payment.Id,
            payment.CustomerId,
            payment.Amount,
            method = payment.Method.ToString(),
            payment.ReceivingAccountId,
            receivingAccountName,
            payment.ReceivedAt,
            payment.Reference,
            voided = payment.IsVoided,
            payment.VoidedAt,
            payment.VoidReason,
            payment.VoidedByUserId,
            payment.CreatedByUserId,
            createdByName
        });
    }

    /// <summary>
    /// Reopens the FIFO balance by excluding this payment. Payments are never deleted or
    /// edited; the void and its reason stay on the row.
    /// </summary>
    [HttpPost("{id:guid}/void")]
    [Authorize(Roles = Roles.OwnerAccountant)]
    public async Task<IActionResult> Void(Guid id, VoidRequest req, CancellationToken ct)
    {
        var payment = await _db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        if (payment is null)
            return ApiErrorResults.NotFound("payment_not_found", "Payment not found.");
        if (payment.IsVoided)
            return ApiErrorResults.Conflict("already_voided", "This payment is already voided.");
        if (payment.SubmissionId is not null && !User.IsInRole(Roles.Owner))
            return ApiErrorResults.Forbidden(
                "forbidden",
                "Only an Owner can void a payment after it has been submitted for collection.");

        var reason = req.Reason?.Trim() ?? "";
        if (reason.Length == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "A void reason is required.", "reason");
        if (reason.Length > 500)
            return ApiErrorResults.BadRequest(
                "validation_error", "The void reason cannot be longer than 500 characters.", "reason");

        var currentUserId = User.GetUserId();
        var createdByName = await UserDisplayNames.FindAsync(
            _db, _tenant.BusinessId, payment.CreatedByUserId, ct);
        var now = DateTime.UtcNow;

        // The conditional update is the claim: concurrent double-voids cannot both win.
        var claimed = await _db.Payments
            .Where(p => p.Id == id && p.VoidedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.VoidedAt, now)
                .SetProperty(p => p.VoidReason, reason)
                .SetProperty(p => p.VoidedByUserId, currentUserId), ct);

        if (claimed == 0)
            return ApiErrorResults.Conflict("already_voided", "This payment is already voided.");

        return Ok(new
        {
            payment.Id,
            payment.CustomerId,
            payment.Amount,
            method = payment.Method.ToString(),
            payment.ReceivedAt,
            payment.Reference,
            voided = true,
            VoidedAt = now,
            VoidReason = reason,
            VoidedByUserId = currentUserId,
            payment.CreatedByUserId,
            createdByName
        });
    }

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
