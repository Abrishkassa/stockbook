using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Stockbook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InvoicePricingAndSequence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<decimal>(
                name: "UnitPrice",
                table: "InvoiceLine",
                type: "numeric(18,4)",
                precision: 18,
                scale: 4,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "numeric(18,2)",
                oldPrecision: 18,
                oldScale: 2);

            migrationBuilder.AddColumn<decimal>(
                name: "BaseQuantity",
                table: "InvoiceLine",
                type: "numeric(18,3)",
                precision: 18,
                scale: 3,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "FactorToBase",
                table: "InvoiceLine",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "LineTotal",
                table: "InvoiceLine",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "UnitName",
                table: "InvoiceLine",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            // Backfill lines written before this migration: they were priced per base unit.
            // ROUND(numeric) in Postgres rounds half away from zero, matching InvoiceLine.RoundMoney.
            migrationBuilder.Sql("""
                UPDATE "InvoiceLine" AS l
                SET "UnitName" = i."BaseUnit",
                    "FactorToBase" = 1,
                    "BaseQuantity" = l."Quantity",
                    "LineTotal" = ROUND(l."Quantity" * l."UnitPrice", 2)
                FROM "Items" AS i
                WHERE i."Id" = l."ItemId";
                """);

            migrationBuilder.CreateTable(
                name: "InvoiceSequences",
                columns: table => new
                {
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false),
                    LastNumber = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InvoiceSequences", x => x.BusinessId);
                    table.ForeignKey(
                        name: "FK_InvoiceSequences_Businesses_BusinessId",
                        column: x => x.BusinessId,
                        principalTable: "Businesses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "InvoiceSequences");

            migrationBuilder.DropColumn(
                name: "BaseQuantity",
                table: "InvoiceLine");

            migrationBuilder.DropColumn(
                name: "FactorToBase",
                table: "InvoiceLine");

            migrationBuilder.DropColumn(
                name: "LineTotal",
                table: "InvoiceLine");

            migrationBuilder.DropColumn(
                name: "UnitName",
                table: "InvoiceLine");

            migrationBuilder.AlterColumn<decimal>(
                name: "UnitPrice",
                table: "InvoiceLine",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "numeric(18,4)",
                oldPrecision: 18,
                oldScale: 4);
        }
    }
}
