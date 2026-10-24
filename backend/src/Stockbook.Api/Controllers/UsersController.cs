using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Application.Abstractions;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record CreateUserRequest(string Email, string DisplayName, string Password, string Role);
public record ChangeUserRoleRequest(string Role);
public record ResetPasswordRequest(string NewPassword);

[Authorize(Roles = Roles.Owner)]
[ApiController]
[Route("api/users")]
public class UsersController : ControllerBase
{
    private readonly UserManager<AppUser> _users;
    private readonly ITenantProvider _tenant;

    public UsersController(UserManager<AppUser> users, ITenantProvider tenant)
    {
        _users = users;
        _tenant = tenant;
    }

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var users = await _users.Users.AsNoTracking()
            .Where(u => u.BusinessId == _tenant.BusinessId)
            .OrderBy(u => u.DisplayName)
            .ThenBy(u => u.Email)
            .ToListAsync(ct);

        var result = new List<object>(users.Count);
        foreach (var user in users)
            result.Add(await Shape(user));

        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var user = await FindInBusiness(id, ct);
        if (user is null)
            return ApiErrorResults.NotFound("user_not_found", "User not found.");

        return Ok(await Shape(user));
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateUserRequest req, CancellationToken ct)
    {
        var email = req.Email?.Trim() ?? "";
        var displayName = req.DisplayName?.Trim() ?? "";
        var role = Roles.Normalize(req.Role);

        if (string.IsNullOrWhiteSpace(email))
            return ApiErrorResults.BadRequest("validation_error", "Email is required.", "email");
        if (string.IsNullOrWhiteSpace(displayName))
            return ApiErrorResults.BadRequest("validation_error", "DisplayName is required.", "displayName");
        if (string.IsNullOrWhiteSpace(req.Password))
            return ApiErrorResults.BadRequest("validation_error", "Password is required.", "password");
        if (role is null)
            return ApiErrorResults.BadRequest(
                "invalid_role", $"Role must be one of: {string.Join(", ", Roles.All)}.", "role");

        if (await _users.FindByEmailAsync(email) is not null)
            return ApiErrorResults.Conflict("email_taken", "A user with that email already exists.", "email");

        var user = new AppUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            DisplayName = displayName,
            BusinessId = _tenant.BusinessId,
            IsActive = true
        };

        var created = await _users.CreateAsync(user, req.Password);
        if (!created.Succeeded)
            return IdentityFailure(created, "user_create_failed");

        var roleAdded = await _users.AddToRoleAsync(user, role);
        if (!roleAdded.Succeeded)
        {
            // Do not leave a user with no role behind if the second half of the operation failed.
            await _users.DeleteAsync(user);
            return IdentityFailure(roleAdded, "user_role_failed");
        }

        return CreatedAtAction(nameof(GetById), new { id = user.Id }, await Shape(user));
    }

    [HttpPatch("{id:guid}/role")]
    public async Task<IActionResult> ChangeRole(
        Guid id, ChangeUserRoleRequest req, CancellationToken ct)
    {
        var user = await FindInBusiness(id, ct);
        if (user is null)
            return ApiErrorResults.NotFound("user_not_found", "User not found.");

        if (id == User.GetUserId())
            return ApiErrorResults.BadRequest(
                "cannot_change_own_role",
                "You cannot change your own role. Ask another owner to do it.");

        var role = Roles.Normalize(req.Role);
        if (role is null)
            return ApiErrorResults.BadRequest(
                "invalid_role", $"Role must be one of: {string.Join(", ", Roles.All)}.", "role");

        var current = await _users.GetRolesAsync(user);
        if (current.Count == 1 && current[0] == role)
            return NoContent();

        if (await IsLastActiveOwner(user))
            return ApiErrorResults.Conflict(
                "last_owner", "The last active owner cannot lose the Owner role.");

        if (current.Count > 0)
        {
            var removed = await _users.RemoveFromRolesAsync(user, current);
            if (!removed.Succeeded)
                return IdentityFailure(removed, "user_role_failed");
        }

        var added = await _users.AddToRoleAsync(user, role);
        if (!added.Succeeded)
        {
            // Best effort rollback: put the old role back so the user is not left stranded.
            if (current.Count > 0)
                await _users.AddToRoleAsync(user, current[0]);
            return IdentityFailure(added, "user_role_failed");
        }

        // Old tokens carry the old role and old stamp; changing the stamp rejects them.
        var stamped = await _users.UpdateSecurityStampAsync(user);
        return stamped.Succeeded
            ? NoContent()
            : IdentityFailure(stamped, "user_security_stamp_failed");
    }

    [HttpPatch("{id:guid}/deactivate")]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var user = await FindInBusiness(id, ct);
        if (user is null)
            return ApiErrorResults.NotFound("user_not_found", "User not found.");

        if (id == User.GetUserId())
            return ApiErrorResults.BadRequest(
                "cannot_deactivate_self", "You cannot deactivate your own account.");

        if (!user.IsActive)
            return NoContent();

        if (await IsLastActiveOwner(user))
            return ApiErrorResults.Conflict(
                "last_owner", "The last active owner cannot be deactivated.");

        user.IsActive = false;
        var updated = await _users.UpdateAsync(user);
        if (!updated.Succeeded)
            return IdentityFailure(updated, "user_deactivate_failed");

        // Login already checks IsActive; the stamp also stops a token that is already open.
        var stamped = await _users.UpdateSecurityStampAsync(user);
        return stamped.Succeeded
            ? NoContent()
            : IdentityFailure(stamped, "user_security_stamp_failed");
    }

    [HttpPost("{id:guid}/reset-password")]
    public async Task<IActionResult> ResetPassword(
        Guid id, ResetPasswordRequest req, CancellationToken ct)
    {
        var user = await FindInBusiness(id, ct);
        if (user is null)
            return ApiErrorResults.NotFound("user_not_found", "User not found.");

        if (string.IsNullOrWhiteSpace(req.NewPassword))
            return ApiErrorResults.BadRequest(
                "validation_error", "NewPassword is required.", "newPassword");

        var token = await _users.GeneratePasswordResetTokenAsync(user);
        var reset = await _users.ResetPasswordAsync(user, token, req.NewPassword);
        if (!reset.Succeeded)
            return IdentityFailure(reset, "password_reset_failed");

        // ResetPasswordAsync does not rotate the stamp by itself. Rotate it so a token
        // issued before the reset (possibly to a stolen device) is rejected next request.
        var stamped = await _users.UpdateSecurityStampAsync(user);
        return stamped.Succeeded
            ? NoContent()
            : IdentityFailure(stamped, "user_security_stamp_failed");
    }

    private async Task<AppUser?> FindInBusiness(Guid id, CancellationToken ct) =>
        await _users.Users.FirstOrDefaultAsync(
            u => u.Id == id && u.BusinessId == _tenant.BusinessId, ct);

    private async Task<bool> IsLastActiveOwner(AppUser user)
    {
        var roles = await _users.GetRolesAsync(user);
        if (!roles.Contains(Roles.Owner)) return false;

        // GetUsersInRoleAsync is global, so filter explicitly to this business.
        var owners = await _users.GetUsersInRoleAsync(Roles.Owner);
        return owners.Count(o => o.BusinessId == _tenant.BusinessId && o.IsActive) <= 1;
    }

    private async Task<object> Shape(AppUser user)
    {
        var roles = await _users.GetRolesAsync(user);
        return new
        {
            user.Id,
            user.Email,
            user.DisplayName,
            role = roles.FirstOrDefault(),
            user.IsActive
        };
    }

    /// <summary>
    /// Identity messages never contain the submitted password; they only say which rule
    /// failed. Keep that guarantee by returning only the descriptions.
    /// </summary>
    private static ObjectResult IdentityFailure(IdentityResult result, string code)
    {
        var message = string.Join(" ", result.Errors.Select(e => e.Description));
        if (string.IsNullOrWhiteSpace(message)) message = "The user operation failed.";
        return ApiErrorResults.BadRequest(code, message);
    }
}
