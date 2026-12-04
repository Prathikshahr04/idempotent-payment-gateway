
import { describe, it, expect } from "vitest";
import { Queue, Worker } from "bullmq";
import { redisConnection } from "../src/redisConnection.js";
import { QueueEvents } from "bullmq";


describe("Payment Worker Retry", () => {
  it("retries a failed job and succeeds on the third attempt", async () => {
    const queueName = `payment-retry-test-${Date.now()}`;

    const queue = new Queue(queueName, {
      connection: redisConnection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 100,
        },
        removeOnComplete: true,
      },
    });
    const queueEvents = new QueueEvents(queueName, {
  connection: redisConnection,
});

await queueEvents.waitUntilReady();


    let attempts = 0;

    const worker = new Worker(
      queueName,
      async () => {
        attempts++;

        if (attempts < 3) {
          throw new Error("Temporary payment failure");
        }

        return { status: "succeeded" };
      },
      {
        connection: redisConnection,
      },
    );

    try {
      const job = await queue.add("test-payment", {
        chargeId: "retry-charge-1",
      });

      const result = await job.waitUntilFinished(
        queueEvents,
        10000,
      );

      expect(result.status).toBe("succeeded");
      expect(attempts).toBe(3);
    } finally {
      await worker.close();
      await queue.close();
      await queueEvents.close();
    }
  });
});
