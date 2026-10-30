using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Stockbook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDailySubmissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DailySubmissions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    SubmittedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExpectedCash = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    DeclaredCash = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Difference = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    ConfirmedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    ConfirmedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    BusinessId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailySubmissions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DailySubmissions_Businesses_BusinessId",
                        column: x => x.BusinessId,
                        principalTable: "Businesses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddColumn<Guid>(
                name: "SubmissionId",
                table: "Invoices",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SubmissionId",
                table: "Payments",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_DailySubmissions_BusinessId_SubmittedAt",
                table: "DailySubmissions",
                columns: new[] { "BusinessId", "SubmittedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_DailySubmissions_BusinessId_UserId_SubmittedAt",
                table: "DailySubmissions",
                columns: new[] { "BusinessId", "UserId", "SubmittedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_BusinessId_SubmissionId",
                table: "Invoices",
                columns: new[] { "BusinessId", "SubmissionId" });

            migrationBuilder.CreateIndex(
                name: "IX_Invoices_SubmissionId",
                table: "Invoices",
                column: "SubmissionId");

            migrationBuilder.CreateIndex(
                name: "IX_Payments_BusinessId_SubmissionId",
                table: "Payments",
                columns: new[] { "BusinessId", "SubmissionId" });

            migrationBuilder.CreateIndex(
                name: "IX_Payments_SubmissionId",
                table: "Payments",
                column: "SubmissionId");

            migrationBuilder.AddForeignKey(
                name: "FK_Invoices_DailySubmissions_SubmissionId",
                table: "Invoices",
                column: "SubmissionId",
                principalTable: "DailySubmissions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_DailySubmissions_SubmissionId",
                table: "Payments",
                column: "SubmissionId",
                principalTable: "DailySubmissions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Invoices_DailySubmissions_SubmissionId",
                table: "Invoices");

            migrationBuilder.DropForeignKey(
                name: "FK_Payments_DailySubmissions_SubmissionId",
                table: "Payments");

            migrationBuilder.DropTable(
                name: "DailySubmissions");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_BusinessId_SubmissionId",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Invoices_SubmissionId",
                table: "Invoices");

            migrationBuilder.DropIndex(
                name: "IX_Payments_BusinessId_SubmissionId",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Payments_SubmissionId",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "SubmissionId",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SubmissionId",
                table: "Payments");
        }
    }
}
