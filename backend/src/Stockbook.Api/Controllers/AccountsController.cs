using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreateReceivingAccountRequest(
    string Name,
    string AccountNumber,
    string? HolderName,
    string Type);

public record UpdateReceivingAccountRequest(
    string? Name,
    string? AccountNumber,
    string? HolderName,
    string? Type);

[Authorize(Roles = Roles.OwnerSalesAccountant)]
[ApiController]
[Route("api/accounts")]
public class AccountsController : ControllerBase
{
    private readonly AppDbContext _db;
    public AccountsController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var accounts = await _db.ReceivingAccounts.AsNoTracking()
            .OrderByDescending(a => a.IsActive)
            .ThenBy(a => a.Name)
            .ToListAsync(ct);

        return Ok(accounts.Select(ToResponse));
    }

    [HttpPost]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Create(CreateReceivingAccountRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        var accountNumber = req.AccountNumber?.Trim() ?? "";
        var holderName = string.IsNullOrWhiteSpace(req.HolderName) ? null : req.HolderName.Trim();

        if (name.Length == 0)
            return ApiErrorResults.BadRequest("validation_error", "Name is required.", "name");
        if (name.Length > 200)
            return ApiErrorResults.BadRequest(
                "validation_error", "Name cannot be longer than 200 characters.", "name");
        if (accountNumber.Length == 0)
            return ApiErrorResults.BadRequest(
                "validation_error", "Account number is required.", "accountNumber");
        if (accountNumber.Length > 100)
            return ApiErrorResults.BadRequest(
                "validation_error", "Account number cannot be longer than 100 characters.", "accountNumber");
        if (holderName is { Length: > 200 })
            return ApiErrorResults.BadRequest(
                "validation_error", "Holder name cannot be longer than 200 characters.", "holderName");
        if (!Enum.TryParse<ReceivingAccountType>(req.Type, ignoreCase: true, out var type)
            || !Enum.IsDefined(type))
        {
            return ApiErrorResults.BadRequest(
                "unknown_account_type",
                $"Unknown account type '{req.Type}'. Use Bank or MobileMoney.",
                "type");
        }

        var account = new ReceivingAccount
        {
            Name = name,
            AccountNumber = accountNumber,
            HolderName = holderName,
            Type = type,
            IsActive = true
        };
        _db.ReceivingAccounts.Add(account);
        await _db.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(List), null, ToResponse(account));
    }

    [HttpPatch("{id:guid}")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Update(
        Guid id, UpdateReceivingAccountRequest req, CancellationToken ct)
    {
        var account = await _db.ReceivingAccounts.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (account is null)
            return ApiErrorResults.NotFound("receiving_account_not_found", "Receiving account not found.");

        if (req.Name is not null)
        {
            var name = req.Name.Trim();
            if (name.Length == 0)
                return ApiErrorResults.BadRequest("validation_error", "Name cannot be empty.", "name");
            if (name.Length > 200)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Name cannot be longer than 200 characters.", "name");
            account.Name = name;
        }

        if (req.AccountNumber is not null)
        {
            var accountNumber = req.AccountNumber.Trim();
            if (accountNumber.Length == 0)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Account number cannot be empty.", "accountNumber");
            if (accountNumber.Length > 100)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Account number cannot be longer than 100 characters.", "accountNumber");
            account.AccountNumber = accountNumber;
        }

        if (req.HolderName is not null)
        {
            var holderName = req.HolderName.Trim();
            if (holderName.Length > 200)
                return ApiErrorResults.BadRequest(
                    "validation_error", "Holder name cannot be longer than 200 characters.", "holderName");
            account.HolderName = holderName.Length == 0 ? null : holderName;
        }

        if (req.Type is not null)
        {
            if (!Enum.TryParse<ReceivingAccountType>(req.Type, ignoreCase: true, out var type)
                || !Enum.IsDefined(type))
            {
                return ApiErrorResults.BadRequest(
                    "unknown_account_type",
                    $"Unknown account type '{req.Type}'. Use Bank or MobileMoney.",
                    "type");
            }
            account.Type = type;
        }

        await _db.SaveChangesAsync(ct);
        return Ok(ToResponse(account));
    }

    /// <summary>Accounts are never deleted; old money rows keep their account reference.</summary>
    [HttpPost("{id:guid}/deactivate")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var account = await _db.ReceivingAccounts.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (account is null)
            return ApiErrorResults.NotFound("receiving_account_not_found", "Receiving account not found.");

        if (account.IsActive)
        {
            account.IsActive = false;
            await _db.SaveChangesAsync(ct);
        }

        return NoContent();
    }

    private static object ToResponse(ReceivingAccount a) => new
    {
        a.Id,
        a.Name,
        a.AccountNumber,
        a.HolderName,
        type = a.Type.ToString(),
        a.IsActive
    };
}
