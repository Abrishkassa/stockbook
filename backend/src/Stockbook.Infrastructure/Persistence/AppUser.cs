using Microsoft.AspNetCore.Identity;

namespace Stockbook.Infrastructure.Persistence;

/// <summary>
/// A login for one person, always belonging to exactly one business. BusinessId is copied
/// into the JWT at login and is what the tenant provider reads afterwards.
/// </summary>
public class AppUser : IdentityUser<Guid>
{
    public Guid BusinessId { get; set; }
    public string DisplayName { get; set; } = "";
}
