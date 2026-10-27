using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Stockbook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddInvoicePaymentAccounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PaymentMethod",
                table: "Invoices",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PaymentReference",
                table: "Invoices",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReceivingAccountId",
                table: "Invoices",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReceivingAccountId",
                table: "Payments",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Payments_ReceivingAccountId",
                table: "Payments",
                column: "ReceivingAccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_ReceivingAccountId",
                table: "Invoices",
                column: "ReceivingAccountId");

            migrationBuilder.AddForeignKey(
                name: "FK_Invoices_ReceivingAccounts_ReceivingAccountId",
                table: "Invoices",
                column: "ReceivingAccountId",
                principalTable: "ReceivingAccounts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_ReceivingAccounts_ReceivingAccountId",
                table: "Payments",
                column: "ReceivingAccountId",
                principalTable: "ReceivingAccounts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // Existing paid invoices were cash sales. Credit invoices stay null.
            migrationBuilder.Sql("""
                UPDATE "Invoices"
                SET "PaymentMethod" = 1
                WHERE "Type" = 1;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Invoices_ReceivingAccounts_ReceivingAccountId",
                table: "Invoices");

            migrationBuilder.DropForeignKey(
                name: "FK_Payments_ReceivingAccounts_ReceivingAccountId",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Payments_ReceivingAccountId",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_ReceivingAccountId",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "ReceivingAccountId",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "PaymentMethod",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "PaymentReference",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "ReceivingAccountId",
                table: "Invoices");
        }
    }
}
