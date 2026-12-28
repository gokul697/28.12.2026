import { z } from "zod";
import { isISODate } from "./interest";
import { parsePercentToBps, parseRupeesToPaise } from "./money";

export const pinSchema = z.object({
  pin: z
    .string()
    .regex(/^\d{4,8}$/, "Enter a PIN with 4 to 8 digits."),
});

export const setupSchema = pinSchema.extend({
  confirmPin: z.string(),
  businessName: z.string().trim().min(1, "Enter a business name."),
}).refine((value) => value.pin === value.confirmPin, {
  message: "The two PINs must match.",
  path: ["confirmPin"],
});

export const loanSchema = z
  .object({
    borrowerId: z.number().int().positive().optional(),
    name: z.string().trim().min(1, "Enter the borrower name.").optional(),
    phone: z.string().trim().optional(),
    notes: z.string().trim().optional(),
    principal: z.string(),
    monthlyRate: z.string(),
    startDate: z.string(),
    dueDay: z.number().int().min(1).max(31),
  })
  .superRefine((value, ctx) => {
    if (!value.borrowerId) {
      if (!value.name) {
        ctx.addIssue({
          code: "custom",
          message: "Enter the borrower name.",
          path: ["name"],
        });
      }
      const digits = (value.phone || "").replace(/\D/g, "");
      if (digits.length < 10) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a WhatsApp number with at least 10 digits.",
          path: ["phone"],
        });
      }
    }
    if (parseRupeesToPaise(value.principal) == null || parseRupeesToPaise(value.principal)! <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "Principal must be a rupee amount greater than zero.",
        path: ["principal"],
      });
    }
    const rate = parsePercentToBps(value.monthlyRate);
    if (rate == null || rate <= 0 || rate > 10000) {
      ctx.addIssue({
        code: "custom",
        message: "Monthly interest must be a percent greater than zero and at most 100.",
        path: ["monthlyRate"],
      });
    }
    if (!isISODate(value.startDate)) {
      ctx.addIssue({
        code: "custom",
        message: "Start date must be a real date.",
        path: ["startDate"],
      });
    }
  });

export const paymentSchema = z.object({
  type: z.enum(["interest", "principal"]),
  amount: z.string(),
  date: z.string(),
  notes: z.string().optional(),
  idempotencyKey: z.string().min(8),
});

export const settingsSchema = z.object({
  businessName: z.string().trim().min(1, "Enter a business name."),
});
