using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Stockbook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddInvoiceLineCostSnapshot : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "CostPerBaseUnit",
                table: "InvoiceLine",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "LineCost",
                table: "InvoiceLine",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CostPerBaseUnit",
                table: "InvoiceLine");

            migrationBuilder.DropColumn(
                name: "LineCost",
                table: "InvoiceLine");
        }
    }
}
