namespace Stockbook.IntegrationTests;

public record InsufficientStockDetailDto(
    Guid ItemId,
    string Name,
    decimal Requested,
    decimal Available,
    string BaseUnit);

public record ErrorResponse(
    string Code,
    string Message,
    string? Field = null,
    List<InsufficientStockDetailDto>? Details = null);

public record LoginResponse(
    string Token,
    DateTime ExpiresAt,
    Guid BusinessId,
    string Name,
    string? Role);

public record MeDto(
    Guid Id,
    string? Email,
    string DisplayName,
    Guid BusinessId,
    string? Role,
    bool IsActive);

public record UserDto(
    Guid Id,
    string? Email,
    string DisplayName,
    string? Role,
    bool IsActive);

public record UnitDto(string UnitName, decimal FactorToBase);

public record ItemPriceDto(string UnitName, decimal Price, DateTime UpdatedAt);

public record ItemDto(
    Guid Id,
    string Name,
    string? Sku,
    string BaseUnit,
    decimal ReorderLevel,
    decimal Balance,
    bool IsLow,
    List<UnitDto> SellingUnits,
    decimal? AverageCostPerBase = null,
    decimal? LastCostPerBase = null,
    decimal? StockValue = null,
    List<ItemPriceDto>? Prices = null);

public record PriceItemDto(
    Guid Id,
    string Name,
    string BaseUnit,
    List<ItemPriceDto> Prices);

public record PriceValueDto(string UnitName, decimal Price);

public record PriceSetResponseDto(Guid ItemId, List<PriceValueDto> Prices);

public record BulkPriceChangeDto(
    Guid ItemId, string UnitName, decimal OldPrice, decimal NewPrice);

public record BulkPriceResponseDto(int Updated, List<BulkPriceChangeDto> Prices);

public record ReceiptLineResponseDto(
    Guid Id,
    Guid ItemId,
    string? ItemName,
    decimal Quantity,
    string UnitName,
    decimal BaseQuantity,
    string BaseUnit,
    decimal? UnitCostPerBase,
    decimal? UnitCost,
    decimal? SellingPrice);

public record ReceiptResponseDto(
    string? SupplierName,
    string? DocumentRef,
    List<ReceiptLineResponseDto> Lines);

public record PendingCostDto(
    Guid Id,
    Guid ItemId,
    string? ItemName,
    decimal Quantity,
    decimal QuantityBase,
    string? Unit,
    string? BaseUnit,
    string? SupplierName,
    string? DocumentRef,
    DateTime OccurredAt,
    decimal? UnitCost);

public record MovementCostResponseDto(
    Guid Id,
    Guid ItemId,
    decimal UnitCostPerBase,
    decimal? AverageCostPerBase);

public record CustomerDto(
    Guid Id,
    string Name,
    string? Phone,
    decimal? CreditLimit,
    decimal BalanceOwed,
    decimal Overdue,
    decimal CustomerCredit,
    DateTime? LastPaymentAt);

public record CustomerBasicDto(Guid Id, string Name, string? Phone, decimal? CreditLimit);

public record CustomerDetailDto(
    Guid Id,
    string Name,
    string? Phone,
    decimal? CreditLimit,
    decimal BalanceOwed,
    decimal Overdue,
    decimal CustomerCredit);

public record ReceivingAccountDto(
    Guid Id,
    string Name,
    string AccountNumber,
    string? HolderName,
    string Type,
    bool IsActive);

public record InvoiceCreateDto(
    Guid Id,
    string Number,
    string Type,
    decimal Total,
    Guid CreatedByUserId,
    string? CreatedByName,
    bool Voided,
    string? PaymentMethod = null,
    Guid? ReceivingAccountId = null,
    string? ReceivingAccountName = null,
    string? PaymentReference = null);

public record InvoiceListDto(
    Guid Id,
    string Number,
    DateTime IssuedAt,
    string Type,
    Guid? CustomerId,
    string? CustomerName,
    DateTime? DueDate,
    decimal Total,
    bool Voided,
    DateTime? VoidedAt,
    string? VoidReason,
    Guid? CreatedByUserId,
    string? CreatedByName,
    Guid? VoidedByUserId,
    string? PaymentMethod = null,
    Guid? ReceivingAccountId = null,
    string? ReceivingAccountName = null,
    string? PaymentReference = null);

public record InvoiceLineDto(
    Guid ItemId,
    string? ItemName,
    string UnitName,
    decimal Quantity,
    decimal UnitPrice,
    decimal FactorToBase,
    decimal BaseQuantity,
    decimal LineTotal);

public record InvoiceDetailDto(
    Guid Id,
    string Number,
    string Type,
    Guid? CustomerId,
    string? CustomerName,
    DateTime IssuedAt,
    DateTime? DueDate,
    decimal Total,
    bool Voided,
    DateTime? VoidedAt,
    string? VoidReason,
    Guid? VoidedByUserId,
    Guid? CreatedByUserId,
    string? CreatedByName,
    List<InvoiceLineDto> Lines,
    string? VoidedByName = null,
    string? PaymentMethod = null,
    Guid? ReceivingAccountId = null,
    string? ReceivingAccountName = null,
    string? PaymentReference = null);

public record VoidedInvoiceDto(
    Guid Id,
    string Number,
    string Type,
    decimal Total,
    bool Voided,
    DateTime? VoidedAt,
    string? VoidReason,
    Guid? VoidedByUserId,
    Guid? CreatedByUserId,
    string? CreatedByName,
    string? VoidedByName = null);

public record LastPriceDto(
    Guid ItemId,
    string UnitName,
    decimal UnitPrice,
    Guid? CustomerId,
    bool ForCustomer,
    DateTime IssuedAt);

public record PaymentDto(
    Guid Id,
    Guid CustomerId,
    decimal Amount,
    string Method,
    DateTime ReceivedAt,
    string? Reference,
    bool Voided,
    DateTime? VoidedAt,
    string? VoidReason,
    Guid? VoidedByUserId,
    Guid? CreatedByUserId,
    string? CreatedByName,
    Guid? ReceivingAccountId = null,
    string? ReceivingAccountName = null);

public record PaymentListDto(
    Guid Id,
    Guid CustomerId,
    string? CustomerName,
    decimal Amount,
    string Method,
    DateTime ReceivedAt,
    string? Reference,
    bool Voided,
    DateTime? VoidedAt,
    string? VoidReason,
    Guid? CreatedByUserId,
    string? CreatedByName,
    Guid? ReceivingAccountId = null,
    string? ReceivingAccountName = null);

public record LedgerCustomerDto(Guid Id, string Name, string? Phone, decimal? CreditLimit);

public record LedgerAgingDto(
    decimal Days0To30,
    decimal Days31To60,
    decimal Days61To90,
    decimal Over90,
    decimal Total,
    decimal Overdue);

public record LedgerEntryDto(
    DateTime Date,
    string Type,
    string Reference,
    decimal Amount,
    decimal Balance,
    bool AffectsBalance,
    bool Voided,
    string? VoidReason);

public record LedgerDto(
    LedgerCustomerDto Customer,
    DateTime AsOf,
    decimal Balance,
    decimal CustomerCredit,
    LedgerAgingDto Aging,
    List<LedgerEntryDto> Entries);

public record LowStockDto(
    Guid ItemId,
    string Name,
    string BaseUnit,
    decimal Balance,
    decimal ReorderLevel);

public record AdjustmentDto(
    Guid Id,
    Guid ItemId,
    string? ItemName,
    string? Unit,
    decimal Quantity,
    string? Reason,
    DateTime OccurredAt);

public record ReportAgingDto(
    decimal Days0To30,
    decimal Days31To60,
    decimal Days61To90,
    decimal Over90);

public record ReportDto(
    string Date,
    string TimeZone,
    DateTime DayStartUtc,
    DateTime DayEndUtc,
    decimal CashSales,
    decimal CreditSales,
    decimal TotalSales,
    decimal Voids,
    decimal NetSales,
    decimal Collections,
    decimal PaymentVoids,
    decimal NetCollections,
    decimal TotalOwed,
    decimal Overdue,
    decimal CustomerCredit,
    ReportAgingDto Aging,
    List<LowStockDto> LowStock,
    List<AdjustmentDto> Adjustments);

public record BinCardEntryDto(
    DateTime Date,
    int Type,
    decimal Change,
    decimal RunningBalance,
    string? Reason,
    string? SupplierName = null,
    string? DocumentRef = null);

public record CollectionLineDto(
    Guid Id,
    string Kind,
    string? Number,
    Guid? CustomerId,
    string? CustomerName,
    decimal Amount,
    string Method,
    Guid? ReceivingAccountId,
    string? ReceivingAccountName,
    string? Reference,
    DateTime OccurredAt,
    bool Voided,
    DateTime? VoidedAt);

public record CollectionAccountTotalDto(
    Guid? ReceivingAccountId,
    string? ReceivingAccountName,
    decimal Amount);

public record CollectionTotalsDto(
    decimal Cash,
    List<CollectionAccountTotalDto> Bank,
    List<CollectionAccountTotalDto> Mobile);

public record CollectionCurrentDto(
    Guid UserId,
    decimal ExpectedCash,
    int ItemCount,
    List<CollectionLineDto> Items,
    CollectionTotalsDto Totals);

public record CollectionSubmissionDto(
    Guid Id,
    Guid UserId,
    string? UserName,
    DateTime SubmittedAt,
    decimal ExpectedCash,
    decimal DeclaredCash,
    decimal Difference,
    string? Note,
    string Status,
    Guid? ConfirmedByUserId,
    string? ConfirmedByName,
    DateTime? ConfirmedAt,
    decimal VoidedAfterSubmission,
    bool ChangedAfterSubmission,
    List<CollectionLineDto> Lines);

public record CollectionConfirmDto(
    Guid Id,
    Guid UserId,
    string Status,
    Guid? ConfirmedByUserId,
    string? ConfirmedByName,
    DateTime? ConfirmedAt,
    decimal ExpectedCash,
    decimal DeclaredCash,
    decimal Difference);

public record MovementRowDto(
    Guid Id,
    Guid ItemId,
    string? ItemName,
    string? Unit,
    string Type,
    decimal Quantity,
    string? Reason,
    string? SupplierName,
    string? DocumentRef,
    DateTime OccurredAt,
    decimal? UnitCost = null,
    Guid? InvoiceId = null,
    string? InvoiceNumber = null,
    string? CustomerName = null);

public record DailyMovementTotalDto(
    string Date,
    decimal Received,
    decimal Sold,
    decimal Adjusted);

public record StockMovementsDto(
    List<MovementRowDto> Movements,
    List<DailyMovementTotalDto> DailyTotals);
