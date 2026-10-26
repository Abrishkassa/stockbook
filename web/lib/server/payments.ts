import type { CreatePaymentInput, PaymentResponse } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function createPayment(
  token: string,
  idempotencyKey: string,
  input: CreatePaymentInput,
): Promise<PaymentResponse> {
  return authedFetch<PaymentResponse>("/api/payments", token, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

export function getPayment(
  token: string,
  paymentId: string,
): Promise<PaymentResponse> {
  return authedFetch<PaymentResponse>(
    `/api/payments/${encodeURIComponent(paymentId)}`,
    token,
  );
}
