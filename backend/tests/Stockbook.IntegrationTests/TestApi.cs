using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;
using Xunit.Sdk;

namespace Stockbook.IntegrationTests;

public static class TestApi
{
    public static async Task<HttpResponseMessage> GetAsync(HttpClient client, string url) =>
        await client.GetAsync(url);

    public static async Task<HttpResponseMessage> PostAsync(
        HttpClient client, string url, object body, string? idempotencyKey = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(body, options: TestJson.Options)
        };
        if (idempotencyKey is not null)
            request.Headers.TryAddWithoutValidation("Idempotency-Key", idempotencyKey);

        return await client.SendAsync(request);
    }

    public static async Task<HttpResponseMessage> PatchAsync(
        HttpClient client, string url, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, url)
        {
            Content = JsonContent.Create(body, options: TestJson.Options)
        };
        return await client.SendAsync(request);
    }

    public static async Task<HttpResponseMessage> PutAsync(
        HttpClient client, string url, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, url)
        {
            Content = JsonContent.Create(body, options: TestJson.Options)
        };
        return await client.SendAsync(request);
    }

    public static async Task<T> SuccessAsync<T>(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
            throw new XunitException(
                $"Expected success but got {(int)response.StatusCode} {response.StatusCode}: {text}");

        return JsonSerializer.Deserialize<T>(text, TestJson.Options)
               ?? throw new XunitException($"Response body was not valid {typeof(T).Name}: {text}");
    }

    public static async Task<ErrorResponse> ErrorAsync(
        HttpResponseMessage response, HttpStatusCode expectedStatus)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.Equal(expectedStatus, response.StatusCode);

        var error = JsonSerializer.Deserialize<ErrorResponse>(text, TestJson.Options);
        if (error is null)
            throw new XunitException($"Error body did not match the shared shape: {text}");

        Assert.False(string.IsNullOrWhiteSpace(error.Code), $"Missing code in {text}");
        Assert.False(string.IsNullOrWhiteSpace(error.Message), $"Missing message in {text}");
        return error;
    }

    public static async Task<string> BodyAsync(HttpResponseMessage response) =>
        await response.Content.ReadAsStringAsync();
}
