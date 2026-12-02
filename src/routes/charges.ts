import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prismaClient.js";

const router = Router();

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  status: z.enum(["succeeded", "failed"]).optional(),
  customerId: z.string().optional(),
});

// GET /charges - Retrieve all charges with filters and pagination
router.get("/", async (req, res) => {
  const validation = querySchema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      error: "Invalid query parameters",
      details: validation.error.issues,
    });
  }

  const { page, limit, status, customerId } = validation.data;

  const where = {
    ...(status && { status }),
    ...(customerId && { customerId }),
  };

  try {
    const [charges, total] = await Promise.all([
      prisma.charge.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.charge.count({ where }),
    ]);

    return res.status(200).json({
      data: charges,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Failed to retrieve charges:", error);

    return res.status(500).json({
      error: "Failed to retrieve charges",
    });
  }
});

// GET /charges/:id - Retrieve a single charge
router.get("/:id", async (req, res) => {
  try {
    const charge = await prisma.charge.findUnique({
      where: { id: req.params.id },
    });

    if (!charge) {
      return res.status(404).json({
        error: "Charge not found",
      });
    }

    return res.status(200).json(charge);
  } catch (error) {
    console.error("Failed to retrieve charge:", error);

    return res.status(500).json({
      error: "Failed to retrieve charge",
    });
  }
});

export default router;