
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/prismaClient.js";
import { createApp } from "../src/server.js";

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.charge.deleteMany();
  await prisma.idempotencyKey.deleteMany();
});

describe("POST /charges", () => {
  it("requires an Idempotency-Key header", async () => {
    const res = await request(createApp())
      .post("/charges")
      .send({
        amount: 500,
        currency: "usd",
        customerId: "cus_1",
      });

    expect(res.status).toBe(400);
  });

  it("validates the request body", async () => {
    const res = await request(createApp())
      .post("/charges")
      .set("Idempotency-Key", "k1")
      .send({
        amount: -5,
        currency: "usd",
        customerId: "cus_1",
      });

    expect(res.status).toBe(400);
  });

  it("creates one charge and one outbox event", async () => {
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
    expect(first.body.status).toBe("accepted");

    const second = await request(app)
      .post("/charges")
      .set("Idempotency-Key", "k-route-1")
      .send(payload);

    expect(second.status).toBe(202);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body).toEqual(first.body);

    const charges = await prisma.charge.findMany({
      where: { idempotencyKey: "k-route-1" },
    });

    const events = await prisma.outboxEvent.findMany({
      where: { eventType: "payment.process" },
    });

    expect(charges).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(charges[0].status).toBe("pending");
  });

  it("rejects the same key with a different payload", async () => {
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

    const events = await prisma.outboxEvent.findMany();
    expect(events).toHaveLength(1);
  });

  it("creates only one charge and event for 10 concurrent requests", async () => {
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

    const charges = await prisma.charge.findMany({
      where: { idempotencyKey: "k-race" },
    });

    const events = await prisma.outboxEvent.findMany();

    expect(charges).toHaveLength(1);
    expect(events).toHaveLength(1);
  });
});
