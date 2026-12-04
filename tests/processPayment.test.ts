
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { PaymentProcessor } from "../src/paymentProcessor.js";
import { processPayment } from "../src/workers/processPayment.js";

describe("processPayment", () => {
  const paymentData = {
    chargeId: "charge_123",
    amount: 5000,
    currency: "usd",
    customerId: "cus_123",
    idempotencyKey: "key_123",
  };

  const updateMock = vi.fn();

  const mockPrisma = {
    charge: {
      update: updateMock,
    },
  } as unknown as PrismaClient;

  const mockProcessor: PaymentProcessor = {
    charge: vi.fn().mockResolvedValue({
      id: "stripe_123",
      amount: 5000,
      currency: "usd",
      customerId: "cus_123",
      status: "succeeded",
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("processes a successful payment and updates the database", async () => {
    const result = await processPayment(
      paymentData,
      mockProcessor,
      mockPrisma,
    );

    expect(mockProcessor.charge).toHaveBeenCalledWith({
      amount: 5000,
      currency: "usd",
      customerId: "cus_123",
      idempotencyKey: "key_123",
    });

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "charge_123" },
      data: {
        processorChargeId: "stripe_123",
        amount: 5000,
        currency: "usd",
        customerId: "cus_123",
        status: "succeeded",
      },
    });

    expect(result.status).toBe("succeeded");
  });

  it("throws an error when payment processing fails", async () => {
    vi.mocked(mockProcessor.charge).mockRejectedValueOnce(
      new Error("Stripe temporarily unavailable"),
    );

    await expect(
      processPayment(paymentData, mockProcessor, mockPrisma),
    ).rejects.toThrow("Stripe temporarily unavailable");

    expect(updateMock).not.toHaveBeenCalled();
  });
});
