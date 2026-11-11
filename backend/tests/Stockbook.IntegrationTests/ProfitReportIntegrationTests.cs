using System.Net;
using Stockbook.Application.Reports;
using Xunit;

namespace Stockbook.IntegrationTests;

[Collection("integration")]
public class ProfitReportIntegrationTests
{
    private readonly IntegrationFixture _fixture;

    public ProfitReportIntegrationTests(IntegrationFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Day_week_and_month_rows_reconcile_with_the_summary()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 100, unitCost: 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var monday = TestData.Today.AddDays(
            -(((int)TestData.Today.DayOfWeek + 6) % 7));
        var start = monday.AddDays(-42);
        foreach (var day in new[] { 0, 2, 7, 35 })
        {
            await TestData.CreateInvoiceAsync(
                owner, "Credit", customer.Id, item.Id, "kg", 1, 100,
                TestData.MiddayUtc(start.AddDays(day)));
        }

        var byDay = await TestData.ProfitAsync(
            owner, start, start.AddDays(35), "day", [item.Id]);
        Assert.Equal(4, byDay.Rows.Count);
        Assert.Equal(400m, byDay.Summary.Revenue);
        Assert.Equal(40m, byDay.Summary.CostOfGoods);
        Assert.Equal(360m, byDay.Summary.GrossProfit);
        Assert.Equal(0.9m, byDay.Summary.MarginPercent);
        Assert.Equal(1m, byDay.Summary.CostCoveragePercent);
        Assert.Equal(byDay.Summary.Revenue, byDay.Rows.Sum(r => r.Revenue));
        Assert.Equal(byDay.Summary.CostOfGoods, byDay.Rows.Sum(r => r.CostOfGoods));
        Assert.Equal(byDay.Summary.GrossProfit, byDay.Rows.Sum(r => r.GrossProfit));
        Assert.Equal(byDay.Summary.Revenue, byDay.Products.Sum(p => p.Revenue));

        var byWeek = await TestData.ProfitAsync(
            owner, start, start.AddDays(35), "week", [item.Id]);
        Assert.Equal(3, byWeek.Rows.Count);
        Assert.Equal(start, byWeek.Rows[0].PeriodStart);
        Assert.Equal(200m, byWeek.Rows[0].Revenue);
        Assert.Equal("Week of " + start.ToString("yyyy-MM-dd"), byWeek.Rows[0].PeriodLabel);
        Assert.Equal(start.AddDays(7), byWeek.Rows[1].PeriodStart);
        Assert.Equal(start.AddDays(35), byWeek.Rows[2].PeriodStart);
        Assert.Equal(byWeek.Summary.Revenue, byWeek.Rows.Sum(r => r.Revenue));

        var byMonth = await TestData.ProfitAsync(
            owner, start, start.AddDays(35), "month", [item.Id]);
        var expectedMonths = new[] { 0, 2, 7, 35 }
            .Select(day => new DateOnly(
                start.AddDays(day).Year, start.AddDays(day).Month, 1))
            .Distinct()
            .OrderBy(month => month)
            .ToList();
        Assert.Equal(expectedMonths.Count, byMonth.Rows.Count);
        Assert.Equal(expectedMonths, byMonth.Rows.Select(r => r.PeriodStart).ToList());
        Assert.All(byMonth.Rows, row => Assert.Equal(1, row.PeriodStart.Day));
        Assert.Equal(byMonth.Summary.Revenue, byMonth.Rows.Sum(r => r.Revenue));
        Assert.Equal(
            byMonth.Summary.CostOfGoods,
            byMonth.Rows.Sum(r => r.CostOfGoods));
    }

    [Fact]
    public async Task Void_is_negative_on_the_void_day_and_leaves_past_rows_unchanged()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 100, unitCost: 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var firstDay = TestData.Today.AddDays(-6);
        var secondDay = TestData.Today.AddDays(-5);
        var first = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 10, 20,
            TestData.MiddayUtc(firstDay));
        var second = await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 5, 20,
            TestData.MiddayUtc(secondDay));

        var before = await TestData.ProfitAsync(
            owner, firstDay, TestData.Today, "day", [item.Id]);
        Assert.Equal(300m, before.Summary.Revenue);
        Assert.Equal(150m, before.Summary.CostOfGoods);
        Assert.Equal(150m, before.Summary.GrossProfit);
        Assert.Equal(0m, before.Summary.VoidedRevenue);
        Assert.Equal(150m, before.Summary.NetGrossProfit);

        var voidResponse = await TestApi.PostAsync(
            owner, $"/api/invoices/{second.Id}/void", new { reason = "Returned" });
        Assert.Equal(HttpStatusCode.OK, voidResponse.StatusCode);

        var after = await TestData.ProfitAsync(
            owner, firstDay, TestData.Today, "day", [item.Id]);

        var firstRow = Assert.Single(after.Rows, r => r.PeriodStart == firstDay);
        Assert.Equal(200m, firstRow.Revenue);
        Assert.Equal(100m, firstRow.CostOfGoods);
        Assert.Equal(100m, firstRow.GrossProfit);

        var secondRow = Assert.Single(after.Rows, r => r.PeriodStart == secondDay);
        Assert.Equal(100m, secondRow.Revenue);
        Assert.Equal(50m, secondRow.CostOfGoods);
        Assert.Equal(50m, secondRow.GrossProfit);

        var voidRow = Assert.Single(after.Rows, r => r.PeriodStart == TestData.Today);
        Assert.Equal(-100m, voidRow.Revenue);
        Assert.Equal(-50m, voidRow.CostOfGoods);
        Assert.Equal(-50m, voidRow.GrossProfit);

        Assert.Equal(300m, after.Summary.Revenue);
        Assert.Equal(150m, after.Summary.CostOfGoods);
        Assert.Equal(150m, after.Summary.GrossProfit);
        Assert.Equal(100m, after.Summary.VoidedRevenue);
        Assert.Equal(50m, after.Summary.VoidedCost);
        Assert.Equal(100m, after.Summary.NetGrossProfit);
        Assert.Equal(0.5m, after.Summary.MarginPercent);

        Assert.Equal(
            after.Summary.Revenue - after.Summary.VoidedRevenue,
            after.Rows.Sum(r => r.Revenue));
        Assert.Equal(
            after.Summary.CostOfGoods - after.Summary.VoidedCost,
            after.Rows.Sum(r => r.CostOfGoods));
        Assert.Equal(after.Summary.NetGrossProfit, after.Rows.Sum(r => r.GrossProfit));
        Assert.Equal(after.Summary.NetGrossProfit, after.Products.Sum(p => p.GrossProfit));
        Assert.Equal(200m, Assert.Single(after.Products).Revenue);
    }

    [Fact]
    public async Task Sale_at_2130_utc_belongs_to_the_next_Addis_day()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10, unitCost: 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var utcDay = new DateOnly(2025, 3, 4);
        var addisDay = new DateOnly(2025, 3, 5);
        var issuedAt = new DateTime(2025, 3, 4, 21, 30, 0, DateTimeKind.Utc);
        await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 1, 20, issuedAt);

        var utcReport = await TestData.ProfitAsync(
            owner, utcDay, utcDay, "day", [item.Id]);
        Assert.Empty(utcReport.Rows);
        Assert.Empty(utcReport.Products);
        Assert.Equal(0m, utcReport.Summary.Revenue);

        var addisReport = await TestData.ProfitAsync(
            owner, addisDay, addisDay, "day", [item.Id]);
        var row = Assert.Single(addisReport.Rows);
        Assert.Equal(addisDay, row.PeriodStart);
        Assert.Equal(20m, row.Revenue);
        Assert.Equal(10m, row.CostOfGoods);
        Assert.Equal(10m, row.GrossProfit);
        Assert.Equal(0.5m, row.MarginPercent);
    }

    [Fact]
    public async Task Product_filter_partitions_the_report_and_missing_cost_lowers_coverage()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var costed = await TestData.CreateItemAsync(owner);
        var uncosted = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, costed.Id, 10, unitCost: 10);
        await TestData.ReceiveStockAsync(owner, uncosted.Id, 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var day = TestData.Today.AddDays(-2);
        var response = await TestApi.PostAsync(owner, "/api/invoices", new
        {
            type = "Credit",
            customerId = customer.Id,
            issuedAt = TestData.MiddayUtc(day),
            lines = new object[]
            {
                new { itemId = costed.Id, unit = "kg", quantity = 2m, unitPrice = 20m },
                new { itemId = uncosted.Id, unit = "kg", quantity = 1m, unitPrice = 20m }
            }
        });
        var invoice = await TestApi.SuccessAsync<InvoiceCreateDto>(response);

        var both = await TestData.ProfitAsync(
            owner, day, day, "day", [costed.Id, uncosted.Id]);
        Assert.Equal(60m, both.Summary.Revenue);
        Assert.Equal(40m, both.Summary.RevenueWithCost);
        Assert.Equal(20m, both.Summary.CostOfGoods);
        Assert.Equal(20m, both.Summary.GrossProfit);
        Assert.Equal(0.5m, both.Summary.MarginPercent);
        Assert.Equal(0.6667m, both.Summary.CostCoveragePercent);
        Assert.Equal(1, both.Summary.LinesWithoutCost);
        Assert.Equal(2, both.Products.Count);
        Assert.Equal(both.Summary.Revenue, both.Rows.Sum(r => r.Revenue));

        var costedOnly = await TestData.ProfitAsync(
            owner, day, day, "day", [costed.Id]);
        Assert.Equal(40m, costedOnly.Summary.Revenue);
        Assert.Equal(40m, costedOnly.Summary.RevenueWithCost);
        Assert.Equal(20m, costedOnly.Summary.CostOfGoods);
        Assert.Equal(20m, costedOnly.Summary.GrossProfit);
        Assert.Equal(1m, costedOnly.Summary.CostCoveragePercent);
        Assert.Equal(0, costedOnly.Summary.LinesWithoutCost);
        Assert.Single(costedOnly.Products);

        var uncostedOnly = await TestData.ProfitAsync(
            owner, day, day, "day", [uncosted.Id]);
        Assert.Equal(20m, uncostedOnly.Summary.Revenue);
        Assert.Equal(0m, uncostedOnly.Summary.RevenueWithCost);
        Assert.Equal(0m, uncostedOnly.Summary.CostOfGoods);
        Assert.Equal(0m, uncostedOnly.Summary.GrossProfit);
        Assert.Null(uncostedOnly.Summary.MarginPercent);
        Assert.Equal(0m, uncostedOnly.Summary.CostCoveragePercent);
        Assert.Equal(1, uncostedOnly.Summary.LinesWithoutCost);
        var uncostedRow = Assert.Single(uncostedOnly.Products);
        Assert.Equal(0m, uncostedRow.GrossProfit);
        Assert.Equal(1m, uncostedRow.QuantityBase);

        // The invoice line for the uncosted item carries no snapshot.
        var nullSnapshots = await _fixture.ScalarAsync<long>(
            """
            SELECT count(*) FROM "InvoiceLine"
            WHERE "InvoiceId" = @id AND "ItemId" = @itemId
              AND "CostPerBaseUnit" IS NULL AND "LineCost" IS NULL
            """,
            new Npgsql.NpgsqlParameter("id", invoice.Id),
            new Npgsql.NpgsqlParameter("itemId", uncosted.Id));
        Assert.Equal(1, nullSnapshots);
    }

    [Fact]
    public async Task Profit_is_owner_only_tenant_isolated_and_validates_inputs()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        using var sales = await _fixture.ClientForAsync("sales@test.local");
        using var warehouse = await _fixture.ClientForAsync("warehouse@test.local");
        using var accountant = await _fixture.ClientForAsync("accountant@test.local");
        using var roleless = await _fixture.ClientForAsync("roleless@test.local");
        using var ownerB = await _fixture.ClientForAsync("owner-b@test.local");

        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10, unitCost: 10);
        var customer = await TestData.CreateCustomerAsync(owner);
        var day = TestData.Today.AddDays(-3);
        await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 2, 20,
            TestData.MiddayUtc(day));

        var url = $"/api/reports/profit?from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}" +
                  $"&groupBy=day&itemIds={item.Id}";
        Assert.Equal(HttpStatusCode.OK, (await TestApi.GetAsync(owner, url)).StatusCode);
        foreach (var client in new[] { sales, warehouse, accountant, roleless })
            Assert.Equal(HttpStatusCode.Forbidden,
                (await TestApi.GetAsync(client, url)).StatusCode);

        var foreign = await TestData.ProfitAsync(
            ownerB, day, day, "day", [item.Id]);
        Assert.Equal(0m, foreign.Summary.Revenue);
        Assert.Empty(foreign.Rows);
        Assert.Empty(foreign.Products);

        var missingFrom = await TestApi.GetAsync(
            owner, $"/api/reports/profit?to={day:yyyy-MM-dd}");
        Assert.Equal("from",
            (await TestApi.ErrorAsync(missingFrom, HttpStatusCode.BadRequest)).Field);

        var reversed = await TestApi.GetAsync(
            owner,
            $"/api/reports/profit?from={day.AddDays(1):yyyy-MM-dd}" +
            $"&to={day:yyyy-MM-dd}");
        Assert.Equal("from",
            (await TestApi.ErrorAsync(reversed, HttpStatusCode.BadRequest)).Field);

        var tooLong = await TestApi.GetAsync(
            owner,
            $"/api/reports/profit?from={day.AddDays(-366):yyyy-MM-dd}" +
            $"&to={day:yyyy-MM-dd}");
        Assert.Equal("to",
            (await TestApi.ErrorAsync(tooLong, HttpStatusCode.BadRequest)).Field);

        var unknownGroup = await TestApi.GetAsync(
            owner,
            $"/api/reports/profit?from={day:yyyy-MM-dd}" +
            $"&to={day:yyyy-MM-dd}&groupBy=year");
        Assert.Equal("unknown_group_by",
            (await TestApi.ErrorAsync(unknownGroup, HttpStatusCode.BadRequest)).Code);

        var badItems = await TestApi.GetAsync(
            owner,
            $"/api/reports/profit?from={day:yyyy-MM-dd}" +
            $"&to={day:yyyy-MM-dd}&itemIds=not-a-guid");
        Assert.Equal("itemIds",
            (await TestApi.ErrorAsync(badItems, HttpStatusCode.BadRequest)).Field);
    }

    [Fact]
    public async Task Collections_by_method_are_included_for_the_period()
    {
        using var owner = await _fixture.ClientForAsync("owner@test.local");
        var item = await TestData.CreateItemAsync(owner);
        await TestData.ReceiveStockAsync(owner, item.Id, 10, unitCost: 10);
        var customer = await TestData.CreateCustomerAsync(owner);

        var day = TestData.Today.AddDays(-300);
        await TestData.CreateInvoiceAsync(
            owner, "Credit", customer.Id, item.Id, "kg", 2, 20,
            TestData.MiddayUtc(day));
        await TestData.CreatePaymentAsync(
            owner, customer.Id, 40, "Cash", TestData.MiddayUtc(day));

        var report = await TestData.ProfitAsync(owner, day, day, "day", [item.Id]);

        Assert.Equal(40m, report.Summary.Revenue);
        Assert.Equal(20m, report.Summary.GrossProfit);
        var cash = Assert.Single(report.Summary.CollectionsByMethod);
        Assert.Equal("Cash", cash.Method);
        Assert.Equal(40m, cash.Amount);
        Assert.Equal(40m, report.Summary.CollectionsTotal);
    }
}
