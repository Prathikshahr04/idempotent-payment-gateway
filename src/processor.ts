
import { randomUUID } from "node:crypto";
import type { PaymentProcessor } from "./paymentProcessor.js";

export interface ChargeInput {
  amount: number;
  currency: string;
  customerId: string;
  idempotencyKey: string;
}

export interface ChargeResult {
  id: string;
  amount: number;
  currency: string;
  customerId: string;
  status: "succeeded" | "failed";
}

const LATENCY_MS = 80;

export class FakeProcessor implements PaymentProcessor {
  callCount = 0;

  private readonly processedPayments = new Map<
    string,
    {
      fingerprint: string;
      result: Promise<ChargeResult>;
    }
  >();

  async charge(input: ChargeInput): Promise<ChargeResult> {
    const fingerprint = JSON.stringify({
      amount: input.amount,
      currency: input.currency,
      customerId: input.customerId,
    });

    const existing = this.processedPayments.get(input.idempotencyKey);

    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new Error(
          "Idempotency key reused with different payment details",
        );
      }

      return existing.result;
    }

    this.callCount += 1;

    const result = this.processCharge(input);

    this.processedPayments.set(input.idempotencyKey, {
      fingerprint,
      result,
    });

    return result;
  }

  private async processCharge(input: ChargeInput): Promise<ChargeResult> {
    await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));

    if (input.amount <= 0) {
      throw new Error("Amount must be positive");
    }

    return {
      id: `ch_${randomUUID()}`,
      amount: input.amount,
      currency: input.currency,
      customerId: input.customerId,
      status: "succeeded",
    };
  }
}