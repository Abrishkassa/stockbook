using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreatePaymentRequest(
    Guid CustomerId,
    decimal Amount,
    string? Method,
    DateTime? Date,
    string? Reference);

[Authorize]
[ApiController]
[Route("api/payments")]
public class PaymentsController : ControllerBase
{
    private readonly AppDbContext _db;
    public PaymentsController(AppDbContext db) => _db = db;

    /// <summary>
    /// Records money received from a customer. A payment is not tied to one invoice:
    /// <see cref="Stockbook.Domain.Services.CreditAging"/> applies it to the oldest
    /// invoices first when it works out what is still owed.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> Create(CreatePaymentRequest req, CancellationToken ct)
    {
        // Round before validating: 0.004 "positive" amount is really zero once stored,
        // and a payment of zero should never reach the ledger.
        var amount = Math.Round(req.Amount, 2, MidpointRounding.AwayFromZero);
        if (amount <= 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Amount must be at least 0.01 ETB.", "amount");

        if (!Enum.TryParse<PaymentMethod>(req.Method, ignoreCase: true, out var method))
            return ApiErrorResults.BadRequest(
                "unknown_payment_method",
                $"Unknown payment method '{req.Method}'. Use Cash, BankTransfer, MobileMoney or Cheque.",
                "method");

        var reference = string.IsNullOrWhiteSpace(req.Reference) ? null : req.Reference.Trim();
        if (reference is { Length: > 100 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Reference cannot be longer than 100 characters.", "reference");

        // The query filter hides other tenants' customers, so another business's id
        // looks exactly like an id that does not exist.
        var customerExists = await _db.Customers.AnyAsync(c => c.Id == req.CustomerId, ct);
        if (!customerExists)
            return ApiErrorResults.BadRequest(
                "customer_not_found",
                $"Customer '{req.CustomerId}' was not found for this business.",
                "customerId");

        var payment = new Payment
        {
            CustomerId = req.CustomerId,
            Amount = amount,
            Method = method,
            ReceivedAt = Dates.AsUtc(req.Date ?? DateTime.UtcNow),
            Reference = reference
        };

        _db.Payments.Add(payment);
        await _db.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = payment.Id }, new
        {
            payment.Id,
            payment.CustomerId,
            payment.Amount,
            method = payment.Method.ToString(),
            payment.ReceivedAt,
            payment.Reference
        });
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var payment = await _db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        if (payment is null)
            return ApiErrorResults.NotFound("payment_not_found", "Payment not found.");

        return Ok(new
        {
            payment.Id,
            payment.CustomerId,
            payment.Amount,
            method = payment.Method.ToString(),
            payment.ReceivedAt,
            payment.Reference
        });
    }
}
