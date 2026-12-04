
import { describe, it, expect } from "vitest";
import { paymentQueue } from "../src/queues/paymentQueue.ts";

describe("Payment Queue", () => {
  it("has the correct retry configuration", () => {
    expect(paymentQueue.defaultJobOptions).toMatchObject({
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 2000,
      },
      removeOnComplete: 1000,
      removeOnFail: false,
    });
  });
});
