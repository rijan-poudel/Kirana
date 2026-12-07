
import { NativeSelect } from "@/components/ui/native-select";
import type { ReactNode } from "react";
import { formatNPR } from "@/lib/format";
import prisma from "@/lib/prisma";
import { readPricingSettings } from "@/lib/pricing";
import { minimumLineRevenue } from "@/lib/pricing-policy";
import { RULE_LABELS, type PricingRule } from "@/lib/pricing-types";
import { PricingForm } from "./pricing-form";

const control = "h-10 w-full rounded-xl border border-control-border bg-surface px-3 text-sm text-ink outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-32 gap-2 text-sm font-medium text-ink">{label}{children}</label>;
}

export default async function PricingSettings() {
  const [settings, products, customers] = await Promise.all([
    readPricingSettings(prisma),
    prisma.product.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, baseUnit: true, costPrice: true } }),
    prisma.customer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, phone: true } }),
  ]);
  const productOptions = products.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.baseUnit})</option>);
  const customerOptions = customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ""}</option>);
  const categoryOptions = settings.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>);

  function ruleFields(rule?: PricingRule) {
    return (
      <>
        <Field label="Rule type">
          <NativeSelect name="kind" className={control} defaultValue={rule?.kind ?? "agreement"}>
            {Object.entries(RULE_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Product">
          <NativeSelect required name="productId" className={control} defaultValue={rule?.productId ?? ""}><option value="">Choose product</option>{productOptions}</NativeSelect>
        </Field>
        <Field label="Customer (individual rules)">
          <NativeSelect name="customerId" className={control} defaultValue={rule?.targetId ?? ""}><option value="">Choose customer</option>{customerOptions}</NativeSelect>
        </Field>
        <Field label="Category (category rules)">
          <NativeSelect name="categoryId" className={control} defaultValue={rule?.targetId ?? ""}><option value="">Choose category</option>{categoryOptions}</NativeSelect>
        </Field>
        <Field label="Price per base unit (Rs.)"><input required type="number" min="0" step="0.01" name="price" className={control} defaultValue={rule?.price} /></Field>
        <Field label="Minimum base units"><input type="number" min="0" step="0.01" name="minimumQuantity" className={control} defaultValue={rule?.minimumQuantity ?? 0} /></Field>
        <Field label="Maximum base units (optional)"><input type="number" min="0.01" step="0.01" name="maximumQuantity" className={control} defaultValue={rule?.maximumQuantity ?? ""} /></Field>
        <Field label="Starts (optional)"><input type="date" name="startsOn" className={control} defaultValue={rule?.startsOn ?? ""} /></Field>
        <Field label="Expires (optional)"><input type="date" name="endsOn" className={control} defaultValue={rule?.endsOn ?? ""} /></Field>
        {!rule && <Field label="Authorised staff member"><input required maxLength={80} name="createdBy" className={control} /></Field>}
      </>
    );
  }

  return (
    <div className="space-y-5">
      <section className="surface-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="text-lg font-bold">Pricing history</h2>
          <p className="text-sm text-ink-muted">Download sale prices, suggestions, cleared carts, and subsequent bill changes for review.</p>
        </div>
        <a href="/api/pricing-history" download className="rounded-md border border-border px-3 py-2 text-sm font-semibold">Download pricing history</a>
      </section>
      <section className="surface-card space-y-4 p-5">
        <div>
          <h2 className="text-lg font-bold">Minimum selling price</h2>
          <p className="text-sm text-ink-muted">Checkout includes stock cost, per-product sale expenses, minimum profit, and the configured fee allowance.</p>
        </div>
        <PricingForm action="policy">
          <Field label="Minimum profit per base unit (Rs.)"><input required type="number" min="0" step="0.01" name="minimumProfit" className={control} defaultValue={settings.policy.minimumProfit} /></Field>
          <Field label="Fee allowance (% of sale)"><input required type="number" min="0" max="50" step="0.01" name="saleFeePercent" className={control} defaultValue={settings.policy.saleFeePercent} /></Field>
          <Field label="Optional first-visit suggestion (%)"><input type="number" min="0" max="50" step="0.01" name="introductoryDiscountPercent" className={control} defaultValue={settings.policy.introductoryDiscountPercent ?? 0} /></Field>
        </PricingForm>
        <PricingForm action="saleCost">
          <Field label="Product"><NativeSelect required name="productId" className={control} defaultValue=""><option value="">Choose product</option>{productOptions}</NativeSelect></Field>
          <Field label="Packaging or other sale cost per base unit (Rs.)"><input required type="number" min="0" step="0.01" name="amount" className={control} /></Field>
        </PricingForm>
        {products.some((product) => settings.saleCosts[product.id] > 0) && (
          <ul className="space-y-1 text-sm text-ink-muted">
            {products.filter((product) => settings.saleCosts[product.id] > 0).map((product) => (
              <li key={product.id}>{product.name} · {formatNPR(settings.saleCosts[product.id])} per {product.baseUnit}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface-card space-y-4 p-5">
        <h2 className="text-lg font-bold">Customer pricing categories</h2>
        <PricingForm action="category" submitLabel="Add category">
          <Field label="New category name"><input required name="name" maxLength={60} className={control} /></Field>
        </PricingForm>
        {settings.categories.map((category) => (
          <div key={category.id} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
            <PricingForm action="category" id={category.id} submitLabel="Rename">
              <Field label="Category name"><input required name="name" maxLength={60} className={control} defaultValue={category.name} /></Field>
            </PricingForm>
            <PricingForm action="removeCategory" id={category.id} submitLabel="Remove" />
          </div>
        ))}
        <PricingForm action="assignment" submitLabel="Update customer category">
          <Field label="Customer"><NativeSelect required name="customerId" className={control} defaultValue=""><option value="">Choose customer</option><option value="walk-in">Walk-in customers</option>{customerOptions}</NativeSelect></Field>
          <Field label="Pricing category"><NativeSelect name="categoryId" className={control}><option value="">No category</option>{categoryOptions}</NativeSelect></Field>
        </PricingForm>
        {(settings.assignments["walk-in"] || customers.some((customer) => settings.assignments[customer.id])) && (
          <ul className="space-y-1 text-sm text-ink-muted">
            {settings.assignments["walk-in"] && <li>Walk-in customers · {settings.categories.find((category) => category.id === settings.assignments["walk-in"])?.name}</li>}
            {customers.filter((customer) => settings.assignments[customer.id]).map((customer) => (
              <li key={customer.id}>{customer.name} · {settings.categories.find((category) => category.id === settings.assignments[customer.id])?.name}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface-card space-y-4 p-5">
        <div>
          <h2 className="text-lg font-bold">Pricing rules</h2>
          <p className="text-sm text-ink-muted">Priority runs from agreements to customer rules, category prices, quantity tiers, standard selling prices, and catalog prices.</p>
        </div>
        <PricingForm action="rule" submitLabel="Add price rule">{ruleFields()}</PricingForm>
        {settings.rules.map((rule) => {
          const product = products.find((entry) => entry.id === rule.productId);
          const target = (rule.kind === "category" ? settings.categories : customers).find((entry) => entry.id === rule.targetId);
          const underFloor = product && (product.costPrice <= 0 ||
            minimumLineRevenue(product.costPrice, settings.saleCosts[product.id] ?? 0, 1, settings.policy, false).gt(rule.price));
          return (
            <details key={rule.id} className="space-y-3 border-t border-border pt-3">
              <summary className="cursor-pointer text-sm font-semibold">
                {product?.name ?? "Removed product"} · {RULE_LABELS[rule.kind]}{target ? ` · ${target.name}` : ""} · {formatNPR(rule.price)}
                {underFloor && <span className="ml-2 text-danger">Below current minimum</span>}
              </summary>
              <p className="text-xs text-ink-muted">Created by {rule.createdBy}</p>
              <PricingForm action="rule" id={rule.id}>{ruleFields(rule)}</PricingForm>
              <PricingForm action="removeRule" id={rule.id} submitLabel="Remove rule" />
            </details>
          );
        })}
      </section>
    </div>
  );
}
