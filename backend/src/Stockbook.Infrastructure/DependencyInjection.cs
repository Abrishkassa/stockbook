using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Stockbook.Application.Abstractions;
using Stockbook.Infrastructure.Notifications;
using Stockbook.Infrastructure.Persistence;

namespace Stockbook.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<AppDbContext>(o =>
            o.UseNpgsql(config.GetConnectionString("Default")
                ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.")));

        services.AddSingleton(new TelegramOptions { BotToken = config["Telegram:BotToken"] ?? "" });
        services.AddHttpClient<INotifier, TelegramNotifier>();
        return services;
    }
}
