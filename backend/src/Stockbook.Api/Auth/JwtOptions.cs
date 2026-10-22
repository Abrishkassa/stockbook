namespace Stockbook.Api.Auth;

public class JwtOptions
{
    public string Issuer { get; set; } = "stockbook";
    public string Audience { get; set; } = "stockbook-api";

    /// <summary>Signing secret. Never committed: set Jwt__Key in the environment for real deployments.</summary>
    public string Key { get; set; } = "";

    public int LifetimeHours { get; set; } = 8;
}
