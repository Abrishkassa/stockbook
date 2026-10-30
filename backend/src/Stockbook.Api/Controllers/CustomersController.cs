using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Application.Reports;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreateCustomerRequest(string Name, string? Phone, decimal? CreditLimit);
public record UpdateCustomerRequest(string? Name, string? Phone, decimal? CreditLimit);

[Authorize(Roles = Roles.OwnerSalesAccountant)]
[ApiController]
[Route("api/customers")]
public class CustomersController : ControllerBase
{
    private readonly AppDbContext _db;
    public CustomersController(AppDbContext db) => _db = db;

    /// <summary>
    /// Customer list for the frontend. Amounts follow the same FIFO rules as the ledger:
    /// payments clear the oldest credit invoices first. balanceOwed is never negative;
    /// an overpayment is reported separately as a positive customerCredit. Voided invoices
    /// and payments are excluded (present state).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var asOfUtc = Dates.AsUtc(DateTime.UtcNow);
        var asOfLocal = BusinessTime.ToLocal(asOfUtc).Date;

        var customers = await _db.Customers.AsNoTracking()
            .OrderBy(c => c.Name)
            .ToListAsync(ct);

        // Include is essential: Invoice.Total sums the owned line rows.
        var creditInvoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.Type == InvoiceType.Credit
                        && i.IssuedAt <= asOfUtc
                        && i.VoidedAt == null)
            .ToListAsync(ct);

        var payments = await _db.Payments.AsNoTracking()
            .Where(p => p.ReceivedAt <= asOfUtc && p.VoidedAt == null)
            .ToListAsync(ct);

        var invoicesByCustomer = creditInvoices.ToLookup(i => i.CustomerId ?? Guid.Empty);
        var paymentsByCustomer = payments.ToLookup(p => p.CustomerId);
        var lastPaymentByCustomer = payments
            .GroupBy(p => p.CustomerId)
            .ToDictionary(g => g.Key, g => (DateTime?)g.Max(p => p.ReceivedAt));

        var result = customers.Select(customer =>
        {
            var aging = CreditAging.Calculate(
                invoicesByCustomer[customer.Id],
                paymentsByCustomer[customer.Id],
                asOfLocal,
                BusinessTime.ToLocal);

            lastPaymentByCustomer.TryGetValue(customer.Id, out var lastPaymentAt);
            return new
            {
                customer.Id,
                customer.Name,
                customer.Phone,
                customer.CreditLimit,
                // Total is what remains unpaid after FIFO; customerCredit is the overpayment
                // that did not clear any invoice. Keep them separate and never negative.
                balanceOwed = aging.Total,
                overdue = aging.Overdue,
                customerCredit = aging.CustomerCredit,
                lastPaymentAt
            };
        });

        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var customer = await _db.Customers.AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => new { c.Id, c.Name, c.Phone, c.CreditLimit })
            .FirstOrDefaultAsync(ct);

        if (customer is null)
            return ApiErrorResults.NotFound("customer_not_found", "Customer not found.");

        // Sales can read this balance for a sale/payment header, but not the ledger.
        var asOfUtc = Dates.AsUtc(DateTime.UtcNow);
        var asOfLocal = BusinessTime.ToLocal(asOfUtc).Date;
        var creditInvoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.CustomerId == id
                        && i.Type == InvoiceType.Credit
                        && i.IssuedAt <= asOfUtc
                        && i.VoidedAt == null)
            .ToListAsync(ct);
        var payments = await _db.Payments.AsNoTracking()
            .Where(p => p.CustomerId == id
                        && p.ReceivedAt <= asOfUtc
                        && p.VoidedAt == null)
            .ToListAsync(ct);

        var aging = CreditAging.Calculate(
            creditInvoices, payments, asOfLocal, BusinessTime.ToLocal);

        return Ok(new
        {
            customer.Id,
            customer.Name,
            customer.Phone,
            customer.CreditLimit,
            balanceOwed = aging.Total,
            overdue = aging.Overdue,
            customerCredit = aging.CustomerCredit
        });
    }

    [HttpPost]
    [Authorize(Roles = Roles.OwnerSales)]
    public async Task<IActionResult> Create(CreateCustomerRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Name))
            return ApiErrorResults.BadRequest("validation_error", "Name is required.", "name");

        if (req.CreditLimit is < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "CreditLimit cannot be negative.", "creditLimit");
        if (req.CreditLimit is not null && !User.IsInRole(Roles.Owner))
            return ApiErrorResults.Forbidden(
                "forbidden", "Only an Owner can change the credit limit.");

        var customer = new Customer
        {
            Name = req.Name.Trim(),
            Phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim(),
            CreditLimit = req.CreditLimit
        };

        _db.Customers.Add(customer);
        await _db.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = customer.Id },
            new { customer.Id, customer.Name, customer.Phone, customer.CreditLimit });
    }

    /// <summary>
    /// Sales may correct a customer's name and phone; only an Owner may change the credit
    /// limit. Null means "leave unchanged" for every field.
    /// </summary>
    [HttpPatch("{id:guid}")]
    [Authorize(Roles = Roles.OwnerSales)]
    public async Task<IActionResult> Update(Guid id, UpdateCustomerRequest req, CancellationToken ct)
    {
        var customer = await _db.Customers.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (customer is null)
            return ApiErrorResults.NotFound("customer_not_found", "Customer not found.");

        if (req.Name is not null && string.IsNullOrWhiteSpace(req.Name))
            return ApiErrorResults.BadRequest("validation_error", "Name cannot be empty.", "name");
        if (req.CreditLimit is < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "CreditLimit cannot be negative.", "creditLimit");
        if (req.CreditLimit is not null && !User.IsInRole(Roles.Owner))
            return ApiErrorResults.Forbidden(
                "forbidden", "Only an Owner can change the credit limit.");

        if (req.Name is not null) customer.Name = req.Name.Trim();
        if (req.Phone is not null)
            customer.Phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim();
        if (req.CreditLimit is not null) customer.CreditLimit = req.CreditLimit;

        await _db.SaveChangesAsync(ct);
        return Ok(new { customer.Id, customer.Name, customer.Phone, customer.CreditLimit });
    }

    /// <summary>
    /// The customer's credit statement: every invoice and payment in date order with a
    /// running balance, plus the aging buckets from <see cref="CreditAging"/>. Voided rows
    /// stay visible (with their reason) but never move the balance or aging buckets.
    /// balance is floored at zero; an overpayment is returned separately as customerCredit.
    /// The individual entries keep their signed running balance so the statement still
    /// explains how a prepayment arose.
    /// </summary>
    [HttpGet("{id:guid}/ledger")]
    [Authorize(Roles = Roles.OwnerAccountant)]
    public async Task<IActionResult> GetLedger(
        Guid id, [FromQuery] DateTime? asOf, CancellationToken ct)
    {
        var customer = await _db.Customers.AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => new { c.Id, c.Name, c.Phone, c.CreditLimit })
            .FirstOrDefaultAsync(ct);

        // Other tenants' customers are hidden by the query filter, so this is a 404 for them.
        if (customer is null)
            return ApiErrorResults.NotFound("customer_not_found", "Customer not found.");

        // Include is essential: Invoice.Total sums the stored LineTotal values on the
        // owned lines, and those lines are a separate table. Without Include the total
        // would silently come back as 0 and every balance would be wrong.
        var invoices = await _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.CustomerId == id)
            .OrderBy(i => i.IssuedAt)
            .ToListAsync(ct);

        var payments = await _db.Payments.AsNoTracking()
            .Where(p => p.CustomerId == id)
            .OrderBy(p => p.ReceivedAt)
            .ToListAsync(ct);

        var asOfUtc = Dates.AsUtc(asOf ?? DateTime.UtcNow);
        var report = CustomerLedger.Build(invoices, payments, asOfUtc, BusinessTime.ToLocal);

        return Ok(new
        {
            customer,
            asOf = asOfUtc,
            balance = report.Balance,
            customerCredit = report.CustomerCredit,
            aging = new
            {
                days0To30 = report.Aging.Days0To30,
                days31To60 = report.Aging.Days31To60,
                days61To90 = report.Aging.Days61To90,
                over90 = report.Aging.Over90,
                total = report.Aging.Total,
                overdue = report.Aging.Overdue
            },
            entries = report.Entries.Select(e => new
            {
                date = e.Date,
                type = e.Type.ToString(),
                e.Reference,
                e.Amount,
                e.Balance,
                e.AffectsBalance,
                e.Voided,
                e.VoidReason
            })
        });
    }
}
