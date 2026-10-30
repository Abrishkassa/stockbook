using Microsoft.EntityFrameworkCore;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api;

internal sealed record PaymentRuleError(string Code, string Message, string Field);

internal static class ReceivingAccountRules
{
    /// <summary>
    /// Bank and mobile payments must point at an active account in this business and carry
    /// a reference. Cash (and cheque) payments must not point at an account.
    /// </summary>
    public static async Task<(ReceivingAccount? Account, PaymentRuleError? Error)> ValidateAsync(
        AppDbContext db,
        PaymentMethod method,
        Guid? receivingAccountId,
        string? reference,
        string referenceField,
        CancellationToken ct)
    {
        if (method is PaymentMethod.BankTransfer or PaymentMethod.MobileMoney)
        {
            if (receivingAccountId is null)
            {
                return (null, new PaymentRuleError(
                    "receiving_account_required",
                    "Choose an active receiving account for a bank transfer or mobile-money payment.",
                    "receivingAccountId"));
            }

            // The tenant filter hides another business's account as "not found".
            var account = await db.ReceivingAccounts.AsNoTracking()
                .FirstOrDefaultAsync(a => a.Id == receivingAccountId, ct);

            if (account is null)
            {
                return (null, new PaymentRuleError(
                    "receiving_account_not_found",
                    $"Receiving account '{receivingAccountId}' was not found for this business.",
                    "receivingAccountId"));
            }

            if (!account.IsActive)
            {
                return (null, new PaymentRuleError(
                    "receiving_account_inactive",
                    $"Receiving account '{account.Name}' is inactive.",
                    "receivingAccountId"));
            }

            if (string.IsNullOrWhiteSpace(reference))
            {
                return (null, new PaymentRuleError(
                    "validation_error",
                    "A reference is required for a bank transfer or mobile-money payment.",
                    referenceField));
            }

            return (account, null);
        }

        if (receivingAccountId is not null)
        {
            return (null, new PaymentRuleError(
                "validation_error",
                "Cash and cheque payments must not have a receiving account.",
                "receivingAccountId"));
        }

        return (null, null);
    }
}
