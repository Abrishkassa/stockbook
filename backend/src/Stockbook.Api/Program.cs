using System.Security.Claims;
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
        var errors = context.ModelState
            .Where(e => e.Value?.Errors.Count > 0)
            .SelectMany(e => e.Value!.Errors.Select(error => new
            {
                e.Key,
                error.ErrorMessage
            }))
            .ToList();

        // JSON conversion failures also produce a generic "The req field is required."
        // error. Prefer the message that names the actual JSON path.
        var chosen = errors.FirstOrDefault(e =>
                         e.ErrorMessage.Contains("Path: $.", StringComparison.Ordinal))
                     ?? errors.FirstOrDefault();

        var message = chosen?.ErrorMessage ?? "The request is invalid.";
        var field = ApiErrorResults.FieldFromModelStateKey(chosen?.Key)
                    ?? ApiErrorResults.FieldFromMessage(message);
        return ApiErrorResults.BadRequest("validation_error", message, field);
    };
});
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
// Required by UseExceptionHandler() even though ApiExceptionHandler handles the response.
builder.Services.AddProblemDetails();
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
builder.Services.AddScoped<Stockbook.Api.Idempotency.IdempotencyService>();

builder.Services.AddIdentityCore<AppUser>(o =>
{
    o.User.RequireUniqueEmail = true;
    o.Password.RequiredLength = 8;
}).AddRoles<IdentityRole<Guid>>()
  .AddEntityFrameworkStores<AppDbContext>()
  .AddDefaultTokenProviders();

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
            OnTokenValidated = async context =>
            {
                var users = context.HttpContext.RequestServices.GetRequiredService<UserManager<AppUser>>();
                var idValue = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!Guid.TryParse(idValue, out var userId))
                {
                    context.Fail("The token has no user id.");
                    return;
                }

                var user = await users.FindByIdAsync(userId.ToString());
                if (user is null || !user.IsActive)
                {
                    context.Fail("The user no longer exists or is deactivated.");
                    return;
                }

                // A role change or password reset rotates the stamp. An old token is rejected
                // at its very next request, not when it happens to expire.
                var tokenStamp = context.Principal?.FindFirst(JwtTokenService.SecurityStampClaim)?.Value;
                if (!string.Equals(tokenStamp, user.SecurityStamp ?? "", StringComparison.Ordinal))
                {
                    context.Fail("The token was issued before the account changed.");
                    return;
                }
            },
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

// Endpoints write their own ApiError bodies. This only catches a request that matched no
// endpoint at all, so a typo'd URL still looks like the rest of the API to the frontend.
app.UseStatusCodePages(async statusContext =>
{
    var response = statusContext.HttpContext.Response;
    if (response.StatusCode == StatusCodes.Status404NotFound)
        await ApiErrorResults.WriteAsync(
            response, StatusCodes.Status404NotFound, "not_found",
            "The requested resource was not found.");
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

await StartupData.InitializeAsync(app.Services, app.Environment, app.Configuration, app.Logger);

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapControllers();

app.Run();

// Needed so integration tests can reference the app later.
public partial class Program { }
