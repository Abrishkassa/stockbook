using Microsoft.EntityFrameworkCore;
using Stockbook.Api.Services;
using Stockbook.Application.Abstractions;
using Stockbook.Infrastructure;
using Stockbook.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ITenantProvider, HeaderTenantProvider>();
builder.Services.AddInfrastructure(builder.Configuration);

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();

    // Dev-only tenant. BusinessId is a foreign key now, so the X-Business-Id header must
    // point at a real business row. Auth will create businesses properly; this keeps local
    // development unblocked. If migrations have not run yet, warn and keep starting.
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        try
        {
            await db.Database.ExecuteSqlRawAsync("""
                INSERT INTO "Businesses" ("Id", "Name", "CreatedAt")
                VALUES ('00000000-0000-0000-0000-000000000001', 'Dev Distributor', now())
                ON CONFLICT ("Id") DO NOTHING;
                """);
        }
        catch (Exception ex)
        {
            app.Logger.LogWarning(ex, "Dev business seed skipped - are the EF migrations applied?");
        }
    }
}

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapControllers();

app.Run();

// Needed so integration tests can reference the app later.
public partial class Program { }
