using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Api.Controllers;

public record LoginRequest(string Email, string Password);

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly UserManager<AppUser> _users;
    private readonly JwtTokenService _tokens;

    public AuthController(UserManager<AppUser> users, JwtTokenService tokens)
    {
        _users = users;
        _tokens = tokens;
    }

    /// <summary>
    /// Email + password in, signed token out. The same 401 is returned for an unknown email,
    /// a wrong password and a deactivated account so the response cannot be used to discover
    /// who has an account.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login(LoginRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Email))
            return ApiErrorResults.BadRequest("validation_error", "Email is required.", "email");
        if (string.IsNullOrWhiteSpace(req.Password))
            return ApiErrorResults.BadRequest("validation_error", "Password is required.", "password");

        var user = await _users.FindByEmailAsync(req.Email.Trim());
        if (user is null || !user.IsActive || !await _users.CheckPasswordAsync(user, req.Password))
            return ApiErrorResults.Unauthorized("invalid_credentials", "Invalid email or password.");

        var roles = await _users.GetRolesAsync(user);
        var (token, expiresAt) = _tokens.Create(user, roles);

        return Ok(new
        {
            token,
            expiresAt,
            businessId = user.BusinessId,
            name = user.DisplayName,
            role = roles.FirstOrDefault()
        });
    }

    /// <summary>Confirms which user, role and business a token belongs to.</summary>
    [HttpGet("me")]
    [Authorize(Roles = Roles.AllCsv)]
    public async Task<IActionResult> Me()
    {
        var user = await _users.GetUserAsync(User);
        if (user is null)
            return ApiErrorResults.Unauthorized("unauthorized", "Authentication is required.");

        var roles = await _users.GetRolesAsync(user);
        return Ok(new
        {
            user.Id,
            user.Email,
            user.DisplayName,
            user.BusinessId,
            role = roles.FirstOrDefault(),
            user.IsActive
        });
    }
}
