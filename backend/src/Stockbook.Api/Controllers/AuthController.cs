using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Stockbook.Api.Auth;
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
    /// Email + password in, signed token out. The same 401 is returned for an unknown email
    /// and a wrong password so the response cannot be used to discover who has an account.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login(LoginRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
            return BadRequest("Email and password are required.");

        var user = await _users.FindByEmailAsync(req.Email.Trim());
        if (user is null || !await _users.CheckPasswordAsync(user, req.Password))
            return Unauthorized(new { error = "Invalid email or password." });

        var (token, expiresAt) = _tokens.Create(user);

        return Ok(new
        {
            token,
            expiresAt,
            businessId = user.BusinessId,
            name = user.DisplayName
        });
    }

    /// <summary>Small helper to confirm which user and business a token belongs to.</summary>
    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> Me()
    {
        var user = await _users.GetUserAsync(User);
        if (user is null) return Unauthorized();

        return Ok(new { user.Id, user.Email, user.DisplayName, user.BusinessId });
    }
}
