using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Stockbook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddStockMovementTracing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DocumentRef",
                table: "StockMovements",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SupplierName",
                table: "StockMovements",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "UnitCost",
                table: "StockMovements",
                type: "numeric(18,4)",
                precision: 18,
                scale: 4,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_StockMovements_BusinessId_OccurredAt",
                table: "StockMovements",
                columns: new[] { "BusinessId", "OccurredAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_StockMovements_BusinessId_OccurredAt",
                table: "StockMovements");

            migrationBuilder.DropColumn(
                name: "DocumentRef",
                table: "StockMovements");

            migrationBuilder.DropColumn(
                name: "SupplierName",
                table: "StockMovements");

            migrationBuilder.DropColumn(
                name: "UnitCost",
                table: "StockMovements");
        }
    }
}
