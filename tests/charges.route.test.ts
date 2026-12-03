
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { prisma } from "../src/prismaClient.js";
import { createApp } from "../src/server.js";
import { paymentQueue } from "../src/queues/paymentQueue.js";

// Mock BullMQ so tests don't need a real Redis queue.
vi.mock("../src/queues/paymentQueue.js", () => ({
  paymentQueue: {
    add: vi.fn().mockResolvedValue({ id: "test-job" }),
  },
}));

beforeEach(async () => {
  vi.clearAllMocks();

  await prisma.charge.deleteMany();
  await prisma.idempotencyKey.deleteMany();
});

describe("POST /charges", () => {
  it("requires an Idempotency-Key header", async () => {
    const app = createApp();

    const res = await request(app)
      .post("/charges")
      .send({
        amount: 500,
        currency: "usd",
        customerId: "cus_1",
      });

    expect(res.status).toBe(400);
  });

  it("validates the request body", async () => {
    const app = createApp();

    const res = await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k1")
      .send({
        amount: -5,
        currency: "usd",
        customerId: "cus_1",
      });

    expect(res.status).toBe(400);
  });

  it("queues once and replays the same response on retry", async () => {
    const app = createApp();

    const payload = {
      amount: 1500,
      currency: "usd",
      customerId: "cus_42",
    };

    const first = await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k-route-1")
      .send(payload);

    expect(first.status).toBe(202);
    expect(first.headers["idempotent-replayed"]).toBe("false");
    expect(first.body.status).toBe("queued");

    const second = await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k-route-1")
      .send(payload);

    expect(second.status).toBe(202);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body).toEqual(first.body);

    expect(paymentQueue.add).toHaveBeenCalledTimes(1);

    const charges = await prisma.charge.findMany({
      where: { idempotencyKey: "k-route-1" },
    });

    expect(charges).toHaveLength(1);
    expect(charges[0].status).toBe("pending");
  });

  it("rejects the same key reused with a different payload", async () => {
    const app = createApp();

    await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k-conflict")
      .send({
        amount: 1000,
        currency: "usd",
        customerId: "cus_1",
      });

    const res = await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k-conflict")
      .send({
        amount: 2000,
        currency: "usd",
        customerId: "cus_1",
      });

    expect(res.status).toBe(422);
    expect(paymentQueue.add).toHaveBeenCalledTimes(1);
  });

  it("queues exactly once under 10 concurrent duplicate requests", async () => {
    const app = createApp();

    const payload = {
      amount: 750,
      currency: "usd",
      customerId: "cus_race",
    };

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post("/charges")
          .set("Idempotency-Key", "k-race")
          .send(payload),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(202);
      expect(res.body.chargeId).toBe(responses[0].body.chargeId);
      expect(res.body.jobId).toBe(responses[0].body.jobId);
    }

    expect(paymentQueue.add).toHaveBeenCalledTimes(1);

    const charges = await prisma.charge.findMany({
      where: { idempotencyKey: "k-race" },
    });

    expect(charges).toHaveLength(1);
  });
});
