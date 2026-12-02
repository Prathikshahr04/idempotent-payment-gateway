
import { describe, expect, it } from "vitest";
import { FakeProcessor } from "../src/processor.js";

describe("FakeProcessor", () => {
  it("processes concurrent duplicate requests only once", async () => {
    const processor = new FakeProcessor();

    const input = {
      amount: 1500,
      currency: "INR",
      customerId: "customer_1",
      idempotencyKey: "provider-key-1",
    };

    const results = await Promise.all(
      Array.from({ length: 10 }, () => processor.charge(input)),
    );

    expect(processor.callCount).toBe(1);

    for (const result of results) {
      expect(result.id).toBe(results[0].id);
    }
  });

  it("rejects the same key with different payment details", async () => {
    const processor = new FakeProcessor();

    const input = {
      amount: 1500,
      currency: "INR",
      customerId: "customer_1",
      idempotencyKey: "provider-key-2",
    };

    await processor.charge(input);

    await expect(
      processor.charge({
        ...input,
        amount: 3000,
      }),
    ).rejects.toThrow(
      "Idempotency key reused with different payment details",
    );

    expect(processor.callCount).toBe(1);
  });
});
