using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Domain.Services;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreateCustomerRequest(string Name, string? Phone, decimal? CreditLimit);

[Authorize]
[ApiController]
[Route("api/customers")]
public class CustomersController : ControllerBase
{
    private readonly AppDbContext _db;
    public CustomersController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var customers = await _db.Customers.AsNoTracking()
            .OrderBy(c => c.Name)
            .Select(c => new { c.Id, c.Name, c.Phone, c.CreditLimit })
            .ToListAsync(ct);

        return Ok(customers);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var customer = await _db.Customers.AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => new { c.Id, c.Name, c.Phone, c.CreditLimit })
            .FirstOrDefaultAsync(ct);

        return customer is null
            ? ApiErrorResults.NotFound("customer_not_found", "Customer not found.")
            : Ok(customer);
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateCustomerRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Name))
            return ApiErrorResults.BadRequest("validation_error", "Name is required.", "name");

        if (req.CreditLimit is < 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "CreditLimit cannot be negative.", "creditLimit");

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
    /// The customer's credit statement: every invoice and payment in date order with a
    /// running balance, plus the aging buckets from <see cref="CreditAging"/>.
    /// A negative balance means the customer has overpaid; the amount is returned as
    /// customerCredit instead of being flattened to zero.
    /// </summary>
    [HttpGet("{id:guid}/ledger")]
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
        var report = CustomerLedger.Build(invoices, payments, asOfUtc);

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
                e.AffectsBalance
            })
        });
    }
}
