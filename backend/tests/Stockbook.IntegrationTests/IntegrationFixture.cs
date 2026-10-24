using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Stockbook.Api.Auth;
using Stockbook.Domain.Entities;
using Stockbook.Infrastructure.Persistence;
using Xunit;
using Xunit.Sdk;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Stockbook.IntegrationTests;

[CollectionDefinition("integration")]
public class IntegrationCollection : ICollectionFixture<IntegrationFixture> { }

/// <summary>
/// One throwaway PostgreSQL database for the integration collection. The API's Testing
/// environment applies the real migrations during startup; this fixture then creates two
/// businesses and one user per role. Tests mutate only their own uniquely named data, except
/// the dedicated users they create through the Owner API.
/// </summary>
public sealed class IntegrationFixture : IAsyncLifetime
{
    public const string Password = "Test-Password-123!";
    private const string JwtKey = "integration-test-key-0123456789abcdef";

    private string _adminConnection = "";
    private string _databaseName = "";

    public string ConnectionString { get; private set; } = "";
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public Guid BusinessA { get; } = Guid.NewGuid();
    public Guid BusinessB { get; } = Guid.NewGuid();
    public Dictionary<string, Guid> UserIds { get; } = new(StringComparer.OrdinalIgnoreCase);

    public async Task InitializeAsync()
    {
        _adminConnection = Environment.GetEnvironmentVariable("STOCKBOOK_TEST_DB")
            ?? "Host=127.0.0.1;Port=5435;Database=postgres;Username=postgres";

        var adminBuilder = new NpgsqlConnectionStringBuilder(_adminConnection);
        _databaseName = "stockbook_it_" + Guid.NewGuid().ToString("N")[..10];

        await using (var admin = new NpgsqlConnection(_adminConnection))
        {
            await admin.OpenAsync();
            await using var create = new NpgsqlCommand(
                $"CREATE DATABASE \"{_databaseName}\"", admin);
            await create.ExecuteNonQueryAsync();
        }

        adminBuilder.Database = _databaseName;
        ConnectionString = adminBuilder.ConnectionString;

        Factory = new WebApplicationFactory<Program>()
            .WithWebHostBuilder(builder => builder
                .UseEnvironment("Testing")
                .UseSetting("ConnectionStrings:Default", ConnectionString)
                .UseSetting("Jwt:Key", JwtKey)
                .UseSetting("Logging:LogLevel:Default", "Warning"));

        // Forces host startup: StartupData applies migrations and creates the four roles.
        _ = Factory.Services;

        await SeedUsers();
    }

    public async Task DisposeAsync()
    {
        try
        {
            Factory?.Dispose();
            NpgsqlConnection.ClearAllPools();

            await using var admin = new NpgsqlConnection(_adminConnection);
            await admin.OpenAsync();

            await using (var terminate = new NpgsqlCommand($"""
                SELECT pg_terminate_backend(pid)
                FROM pg_stat_activity
                WHERE datname = '{_databaseName}' AND pid <> pg_backend_pid();
                """, admin))
            {
                await terminate.ExecuteNonQueryAsync();
            }

            await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_databaseName}\"", admin);
            await drop.ExecuteNonQueryAsync();
        }
        catch
        {
            // Never hide a test failure because cleanup failed.
        }
    }

    public HttpClient CreateClient() =>
        Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    public async Task<string> LoginTokenAsync(string email, string password = Password)
    {
        using var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
            throw new XunitException($"Login for {email} failed: {(int)response.StatusCode} {body}");

        var login = JsonSerializer.Deserialize<LoginResponse>(body, TestJson.Options)
            ?? throw new XunitException("Login response was empty.");
        return login.Token;
    }

    public async Task<HttpClient> ClientForAsync(string email, string password = Password)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await LoginTokenAsync(email, password));
        return client;
    }

    public HttpClient ClientForToken(string token)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    public async Task<T?> ScalarAsync<T>(string sql, params NpgsqlParameter[] parameters)
    {
        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddRange(parameters);

        var value = await command.ExecuteScalarAsync();
        return value is null or DBNull ? default : (T)Convert.ChangeType(value, typeof(T));
    }

    public Guid UserId(string email) => UserIds[email];

    private async Task SeedUsers()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();

        db.Businesses.Add(new Business { Id = BusinessA, Name = "Test Business A" });
        db.Businesses.Add(new Business { Id = BusinessB, Name = "Test Business B" });
        await db.SaveChangesAsync();

        await AddUser(users, "owner@test.local", "Owner A", BusinessA, Roles.Owner);
        await AddUser(users, "sales@test.local", "Sales A", BusinessA, Roles.Sales);
        await AddUser(users, "warehouse@test.local", "Warehouse A", BusinessA, Roles.Warehouse);
        await AddUser(users, "accountant@test.local", "Accountant A", BusinessA, Roles.Accountant);
        await AddUser(users, "roleless@test.local", "Role-less A", BusinessA, null);
        await AddUser(users, "owner-b@test.local", "Owner B", BusinessB, Roles.Owner);
    }

    private async Task AddUser(
        UserManager<AppUser> users, string email, string displayName, Guid businessId, string? role)
    {
        var user = new AppUser
        {
            Id = Guid.NewGuid(),
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            DisplayName = displayName,
            BusinessId = businessId,
            IsActive = true
        };

        var created = await users.CreateAsync(user, Password);
        if (!created.Succeeded)
            throw new XunitException(
                $"Could not seed {email}: {string.Join("; ", created.Errors.Select(e => e.Description))}");

        if (role is not null)
        {
            var added = await users.AddToRoleAsync(user, role);
            if (!added.Succeeded)
                throw new XunitException(
                    $"Could not add {email} to {role}: {string.Join("; ", added.Errors.Select(e => e.Description))}");
        }

        UserIds[email] = user.Id;
    }
}
