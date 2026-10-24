using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Stockbook.Api.Auth;
using Stockbook.Api.Errors;
using Stockbook.Application.Abstractions;
using Stockbook.Infrastructure;
using Stockbook.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

// ---- JWT settings ----
const string DevEmail = "owner@dev.local";
const string DevPassword = "Dev-Password-123!";
var devBusinessId = Guid.Parse("00000000-0000-0000-0000-000000000001");

var jwt = builder.Configuration.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwt.Key))
{
    if (!builder.Environment.IsDevelopment())
        throw new InvalidOperationException("Jwt:Key is required outside Development (set Jwt__Key).");

    // Dev only: a random key per start. Tokens stop working when the API restarts, and no
    // signing secret ever sits in the repo.
    jwt.Key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
}
if (Encoding.UTF8.GetByteCount(jwt.Key) < 32)
    throw new InvalidOperationException("Jwt:Key must be at least 32 bytes for HS256.");

builder.Services.Configure<JwtOptions>(o =>
{
    o.Issuer = jwt.Issuer;
    o.Audience = jwt.Audience;
    o.Key = jwt.Key;
    o.LifetimeHours = jwt.LifetimeHours;
});

builder.Services.AddControllers();
builder.Services.Configure<ApiBehaviorOptions>(o =>
{
    // [ApiController] normally returns a ValidationProblemDetails. Replace it so model
    // binding errors use the same {code,message,field} body as hand-written errors.
    o.InvalidModelStateResponseFactory = context =>
    {
        var first = context.ModelState.FirstOrDefault(e => e.Value?.Errors.Count > 0);
        var message = first.Value?.Errors.FirstOrDefault()?.ErrorMessage ?? "The request is invalid.";
        return ApiErrorResults.BadRequest(
            "validation_error", message, ApiErrorResults.FieldFromModelStateKey(first.Key));
    };
});
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Paste the token from POST /api/auth/login (Swagger adds the word Bearer)."
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ITenantProvider, JwtTenantProvider>();
builder.Services.AddSingleton<JwtTokenService>();

builder.Services.AddIdentityCore<AppUser>(o =>
{
    o.User.RequireUniqueEmail = true;
    o.Password.RequiredLength = 8;
}).AddEntityFrameworkStores<AppDbContext>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        o.Events = new JwtBearerEvents
        {
            OnChallenge = async context =>
            {
                // HandleResponse suppresses the framework's empty 401; write our JSON instead.
                context.HandleResponse();
                if (context.Response.HasStarted) return;
                await ApiErrorResults.WriteAsync(
                    context.Response,
                    StatusCodes.Status401Unauthorized,
                    "unauthorized",
                    "Authentication is required.");
            },
            OnForbidden = async context =>
            {
                if (context.Response.HasStarted) return;
                await ApiErrorResults.WriteAsync(
                    context.Response,
                    StatusCodes.Status403Forbidden,
                    "forbidden",
                    "You do not have permission to do this.");
            }
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddInfrastructure(builder.Configuration);

var app = builder.Build();

// Must be first: catches anything a controller or middleware below throws.
app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();

    // Dev-only tenant and login. BusinessId is a foreign key, and there is no signup screen
    // yet, so without this the API would have nothing to log in to. Never runs in Production.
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

            var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
            if (await users.FindByEmailAsync(DevEmail) is null)
            {
                var user = new AppUser
                {
                    UserName = DevEmail,
                    Email = DevEmail,
                    EmailConfirmed = true,
                    DisplayName = "Dev Owner",
                    BusinessId = devBusinessId
                };

                var result = await users.CreateAsync(user, DevPassword);
                if (result.Succeeded)
                    app.Logger.LogInformation("Dev login ready: {Email} / {Password}", DevEmail, DevPassword);
                else
                    app.Logger.LogWarning("Dev user not created: {Errors}",
                        string.Join("; ", result.Errors.Select(e => e.Description)));
            }
        }
        catch (Exception ex)
        {
            app.Logger.LogWarning(ex, "Dev seed skipped - are the EF migrations applied?");
        }
    }
}

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapControllers();

app.Run();

// Needed so integration tests can reference the app later.
public partial class Program { }
