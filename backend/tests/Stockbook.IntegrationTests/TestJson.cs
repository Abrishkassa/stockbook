using System.Text.Json;

namespace Stockbook.IntegrationTests;

public static class TestJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
