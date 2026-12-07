"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { writeAuditTx } from "@/lib/audit";
import { parseCalendarDate } from "@/lib/calendar-date";
import { round2 } from "@/lib/format";
import { assertBooksUnlocked } from "@/lib/pin";
import { readPricingSettings } from "@/lib/pricing";
import { minimumLineRevenue } from "@/lib/pricing-policy";
import {
  DEFAULT_PRICING_SETTINGS, PRICING_SETTINGS_KEY, RULE_LABELS,
  type PricingRuleKind,
} from "@/lib/pricing-types";
import prisma from "@/lib/prisma";
import { errorMessage } from "@/lib/utils";

type FormResult = { error?: string; saved?: boolean };

export async function savePricingSetting(_previous: FormResult, form: FormData): Promise<FormResult> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return { error: guard.error };

  const value = (key: string) => String(form.get(key) ?? "").trim();
  const number = (key: string, label: string, max = 1_000_000) => {
    const result = round2(Number(value(key)));
    if (!Number.isFinite(result) || result < 0 || result > max) {
      throw new Error(`Enter ${label} between 0 and ${max}.`);
    }
    return result;
  };

  try {
    await prisma.$transaction(async (tx) => {
      // Claim the settings row before reading it so two owner sessions cannot
      // overwrite each other's changes to unrelated rules.
      await tx.appSetting.upsert({
        where: { key: PRICING_SETTINGS_KEY },
        create: { key: PRICING_SETTINGS_KEY, value: JSON.stringify(DEFAULT_PRICING_SETTINGS) },
        update: { updatedAt: new Date() },
      });
      const settings = await readPricingSettings(tx);
      const action = value("action");
      let summary: string;
      let detail: unknown;

      switch (action) {
        case "policy": {
          const policy = {
            minimumProfit: number("minimumProfit", "a minimum profit"),
            saleFeePercent: number("saleFeePercent", "a fee percentage", 50),
            introductoryDiscountPercent: number("introductoryDiscountPercent", "a first-visit discount", 50),
          };
          detail = { before: settings.policy, after: policy };
          settings.policy = policy;
          summary = "Updated the shop pricing policy";
          break;
        }
        case "saleCost": {
          const productId = value("productId");
          const product = await tx.product.findUnique({ where: { id: productId, archivedAt: null }, select: { name: true } });
          if (!product) throw new Error("Choose a product.");
          const amount = number("amount", "a per-unit sale cost");
          if (amount === 0) delete settings.saleCosts[productId];
          else settings.saleCosts[productId] = amount;
          summary = `Updated sale costs for ${product.name}`;
          detail = { productId, amount };
          break;
        }
        case "category": {
          const name = value("name");
          const id = value("id") || randomUUID();
          if (!name || name.length > 60) throw new Error("Enter a category name of up to 60 characters.");
          if (settings.categories.some((category) => category.id !== id && category.name.toLowerCase() === name.toLowerCase())) {
            throw new Error("A category already uses that name.");
          }
          const existing = settings.categories.find((category) => category.id === id);
          if (value("id") && !existing) throw new Error("This category no longer exists.");
          if (existing) existing.name = name;
          else settings.categories.push({ id, name });
          summary = `Saved pricing category ${name}`;
          detail = { id, name };
          break;
        }
        case "removeCategory": {
          const id = value("id");
          const category = settings.categories.find((entry) => entry.id === id);
          if (!category) throw new Error("This category no longer exists.");
          if (Object.values(settings.assignments).includes(id) || settings.rules.some((rule) => rule.kind === "category" && rule.targetId === id)) {
            throw new Error("Move customers and remove this category’s prices before deleting it.");
          }
          settings.categories = settings.categories.filter((entry) => entry.id !== id);
          summary = `Removed pricing category ${category.name}`;
          detail = { id };
          break;
        }
        case "assignment": {
          const customerId = value("customerId");
          const categoryId = value("categoryId");
          const customer = await tx.customer.findUnique({ where: { id: customerId }, select: { name: true } });
          if (customerId !== "walk-in" && !customer) throw new Error("Choose a customer.");
          if (categoryId && !settings.categories.some((category) => category.id === categoryId)) throw new Error("Choose an existing pricing category.");
          if (categoryId) settings.assignments[customerId] = categoryId;
          else delete settings.assignments[customerId];
          summary = `Updated ${customer?.name ?? "walk-in"} pricing category`;
          detail = { customerId, categoryId };
          break;
        }
        case "rule": {
          const kind = value("kind") as PricingRuleKind;
          if (!Object.hasOwn(RULE_LABELS, kind)) throw new Error("Choose a pricing rule type.");
          const productId = value("productId");
          const product = await tx.product.findUnique({ where: { id: productId, archivedAt: null } });
          if (!product) throw new Error("Choose a product.");
          const targetId = kind === "category" ? value("categoryId")
            : kind === "agreement" || kind === "customer" ? value("customerId") : "";
          if (kind === "category" && !settings.categories.some((category) => category.id === targetId)) {
            throw new Error("Choose a pricing category.");
          }
          if ((kind === "agreement" || kind === "customer") && !await tx.customer.findUnique({ where: { id: targetId }, select: { id: true } })) {
            throw new Error("Choose a customer.");
          }

          const minimumQuantity = number("minimumQuantity", "a minimum quantity");
          const maximumQuantity = value("maximumQuantity") ? number("maximumQuantity", "a maximum quantity") : null;
          const price = number("price", "a unit price");
          const startsOn = parseCalendarDate(value("startsOn"))?.toISOString().slice(0, 10) ?? null;
          const endsOn = parseCalendarDate(value("endsOn"))?.toISOString().slice(0, 10) ?? null;
          const existing = settings.rules.find((entry) => entry.id === value("id"));
          const createdBy = existing?.createdBy ?? value("createdBy");
          if (!createdBy || createdBy.length > 80) throw new Error("Enter the name of the authorised staff member.");
          if (value("id") && !existing) throw new Error("This pricing rule no longer exists.");
          if (maximumQuantity !== null && (maximumQuantity <= 0 || maximumQuantity < minimumQuantity)) {
            throw new Error("The maximum quantity must be positive and at least the minimum quantity.");
          }
          if (startsOn && endsOn && endsOn < startsOn) throw new Error("Expiry must be on or after the start date.");
          if (product.costPrice <= 0) throw new Error("Record the product’s cost before setting a price.");
          if (minimumLineRevenue(product.costPrice, settings.saleCosts[productId] ?? 0, 1, settings.policy, false).gt(price)) {
            throw new Error("This price is below the product’s current minimum.");
          }
          const conflicts = settings.rules.some((entry) =>
            entry.id !== existing?.id && entry.kind === kind && entry.productId === productId &&
            entry.targetId === targetId && entry.minimumQuantity === minimumQuantity &&
            (!entry.endsOn || !startsOn || entry.endsOn >= startsOn) &&
            (!endsOn || !entry.startsOn || endsOn >= entry.startsOn)
          );
          if (conflicts) throw new Error("An overlapping rule already uses this minimum quantity. Edit the existing rule or choose different dates.");
          const rule = {
            id: existing?.id ?? randomUUID(), kind, productId, targetId, price,
            minimumQuantity, maximumQuantity, startsOn, endsOn, createdBy,
          };
          settings.rules = [...settings.rules.filter((entry) => entry.id !== rule.id), rule];
          summary = `Saved ${RULE_LABELS[kind].toLowerCase()} for ${product.name}`;
          detail = { before: existing, after: rule };
          break;
        }
        case "removeRule": {
          const rule = settings.rules.find((entry) => entry.id === value("id"));
          if (!rule) throw new Error("This pricing rule no longer exists.");
          settings.rules = settings.rules.filter((entry) => entry.id !== rule.id);
          summary = `Removed ${RULE_LABELS[rule.kind].toLowerCase()}`;
          detail = rule;
          break;
        }
        default:
          throw new Error("Choose a pricing setting.");
      }

      await tx.appSetting.update({
        where: { key: PRICING_SETTINGS_KEY },
        data: { value: JSON.stringify(settings) },
      });
      await writeAuditTx(tx, "pricing_setting", summary, detail);
    });
    revalidatePath("/settings");
    revalidatePath("/");
    return { saved: true };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
