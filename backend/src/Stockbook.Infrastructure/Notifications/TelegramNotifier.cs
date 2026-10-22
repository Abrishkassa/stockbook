using System.Net.Http.Json;
using Stockbook.Application.Abstractions;

namespace Stockbook.Infrastructure.Notifications;

public class TelegramOptions
{
    public string BotToken { get; set; } = "";
}

/// <summary>Sends plain-text messages through the Telegram Bot API. recipient = Telegram chat id.</summary>
public class TelegramNotifier : INotifier
{
    private readonly HttpClient _http;
    private readonly TelegramOptions _options;

    public TelegramNotifier(HttpClient http, TelegramOptions options)
    {
        _http = http;
        _options = options;
    }

    public async Task SendAsync(string recipient, string message, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(_options.BotToken))
            throw new InvalidOperationException("Telegram:BotToken is not configured.");

        var url = $"https://api.telegram.org/bot{_options.BotToken}/sendMessage";
        var response = await _http.PostAsJsonAsync(url, new { chat_id = recipient, text = message }, ct);
        response.EnsureSuccessStatusCode();
    }
}
