"use client";

import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  DollarSign,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusPill } from "@/components/status-pill";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { DataTable } from "@/components/data-table";
import { SubNav } from "@/components/sub-nav";
import { ALL_CATEGORY_THEMES, getCategoryTheme } from "@/lib/category-colors";

interface SampleRow {
  id: string;
  name: string;
  category: string;
  rate: string;
  stock: string;
  status: string;
}

const SAMPLE_DATA: SampleRow[] = [
  { id: "1", name: "Mansuli Rice (चामल) 25kg", category: "Rice & Grains", rate: "Rs. 2,150", stock: "14 Bora", status: "PAID" },
  { id: "2", name: "Dhara Mustard Oil (तोरीको तेल) 1L", category: "Oils & Ghee", rate: "Rs. 285", stock: "42 Pcs", status: "UDHARO" },
  { id: "3", name: "Musuro Dal (मुसुरो दाल)", category: "Lentils & Dal", rate: "Rs. 165", stock: "8 kg", status: "PARTIAL" },
  { id: "4", name: "Wai Wai Noodles (चाउचाउ) Pack", category: "Snacks & Noodles", rate: "Rs. 25", stock: "120 Pcs", status: "DELIVERED" },
  { id: "5", name: "Lifebuoy Soap (साबुन)", category: "Soaps & Detergents", rate: "Rs. 45", stock: "0 Pcs", status: "VOID" },
];

export default function DesignPreviewPage() {
  const [chipState, setChipState] = useState("all");
  const [segState, setSegState] = useState("retail");

  return (
    <div className="space-y-10 pb-16">
      {/* Page Header */}
      <PageHeader
        title="Design System & Component Preview"
        subtitle="Visual verification of tokens, typography, surfaces, and interactive states for Milan Kirana POS v2."
        icon={<Sparkles className="h-6 w-6" />}
        actions={
          <>
            <Button variant="secondary" size="sm">
              Secondary Pill
            </Button>
            <Button size="sm">
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
                <Plus className="h-3 w-3" />
              </span>
              <span>Primary Action</span>
            </Button>
          </>
        }
      />

      {/* ── 1. Color Token Swatches ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">1. Core Color Tokens</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <div className="rounded-2xl border border-border bg-canvas p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-canvas border border-border" />
            <p className="mt-2 text-xs font-bold text-ink">Canvas</p>
            <p className="text-[10px] text-ink-muted">#F3F5F8</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-surface border border-border" />
            <p className="mt-2 text-xs font-bold text-ink">Surface</p>
            <p className="text-[10px] text-ink-muted">#FFFFFF</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-surface-muted" />
            <p className="mt-2 text-xs font-bold text-ink">Surface Muted</p>
            <p className="text-[10px] text-ink-muted">#EEF1F5</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-brand" />
            <p className="mt-2 text-xs font-bold text-ink">Brand Green</p>
            <p className="text-[10px] text-ink-muted">#1E4D43</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-accent" />
            <p className="mt-2 text-xs font-bold text-ink">Accent Lime</p>
            <p className="text-[10px] text-ink-muted">#A6E86A</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-status-success-bg border border-status-success-border" />
            <p className="mt-2 text-xs font-bold text-status-success-text">Success Pastel</p>
            <p className="text-[10px] text-ink-muted">#DDF3EA / #1E7A5A</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className="h-10 w-full rounded-xl bg-status-danger-bg border border-status-danger-border" />
            <p className="mt-2 text-xs font-bold text-status-danger-text">Danger Pastel</p>
            <p className="text-[10px] text-ink-muted">#FDE3E8 / #C8213F</p>
          </div>
        </div>
      </section>

      {/* ── 2. Typography Scale ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">2. Typography Scale (Plus Jakarta Sans + Noto Devanagari)</h2>
        <div className="rounded-[24px] border border-border bg-surface p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between border-b border-border/60 pb-3">
            <span className="text-xs font-semibold text-ink-muted uppercase">Big Total (36-48px, bold)</span>
            <span className="font-heading text-4xl sm:text-5xl font-bold tracking-tight text-brand-ink">
              Rs. 48,250.00
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between border-b border-border/60 pb-3">
            <span className="text-xs font-semibold text-ink-muted uppercase">Page Title (24-28px, bold)</span>
            <span className="font-heading text-2xl sm:text-[26px] font-bold text-ink">
              दैनिक बिक्री काउन्टर — Milan Grocery
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between border-b border-border/60 pb-3">
            <span className="text-xs font-semibold text-ink-muted uppercase">Section Title (18px, semibold)</span>
            <span className="font-heading text-lg font-semibold text-ink">
              Recent Transactions & Udharo Settlements
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between border-b border-border/60 pb-3">
            <span className="text-xs font-semibold text-ink-muted uppercase">Body Text (14-15px, medium)</span>
            <span className="text-sm font-medium text-ink">
              १००% अफलाइन किराना व्यवस्थापन, दैनिक बिलिङ, स्टक तथा उधारो खाता
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between">
            <span className="text-xs font-semibold text-ink-muted uppercase">Tiny Label (12px, semibold)</span>
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
              FISCAL YEAR 2082/83 • GAINDAKOT-1
            </span>
          </div>
        </div>
      </section>

      {/* ── 3. Pill Buttons & Actions ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">3. Pill Buttons & CTA Styles</h2>
        <div className="flex flex-wrap items-center gap-3">
          {/* Primary CTA with lime badge */}
          <Button size="lg">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>Add New Item</span>
          </Button>

          {/* Accent Lime Pill */}
          <Button variant="accent" size="lg">
            <span>Checkout Bill (F2)</span>
            <ArrowRight className="h-4 w-4" />
          </Button>

          {/* Secondary Light Gray Pill */}
          <Button variant="secondary" size="lg">
            Secondary Action
          </Button>

          {/* Outline Pill */}
          <Button variant="outline" size="lg">
            Filter Results
          </Button>

          {/* Destructive Pill */}
          <Button variant="destructive" size="lg">
            <Trash2 className="h-4 w-4" />
            <span>Void Bill</span>
          </Button>

          {/* Wholesale Indigo Pill */}
          <Button variant="wholesale" size="lg">
            <span>Wholesale Mode</span>
          </Button>
        </div>

        {/* Button Sizes */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button size="xs">Extra Small (xs)</Button>
          <Button size="sm">Small (sm)</Button>
          <Button size="default">Default (md)</Button>
          <Button size="lg">Large (lg)</Button>
          <Button size="xl">Hero (xl)</Button>
        </div>
      </section>

      {/* ── 4. SubNav Tabs ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">4. SubNav Pill Navigation (Secondary Tabs with Lime Accent)</h2>
        <SubNav
          items={[
            { href: "/design-preview", labelEn: "Stock & Inventory", labelNe: "सामान तथा मौज्दात" },
            { href: "/count", labelEn: "Count Sheet", labelNe: "भौतिक गणना", badge: "•" },
            { href: "/reorder", labelEn: "Reorder Sheet", labelNe: "पुनः अर्डर पाना", badge: 4 },
          ]}
        />
      </section>

      {/* ── 5. Status Pills ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">5. Status Pills (Pastel Pairs)</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusPill status="PAID" />
          <StatusPill status="UDHARO" />
          <StatusPill status="PARTIAL" />
          <StatusPill status="DELIVERED" />
          <StatusPill status="IN_TRANSIT" />
          <StatusPill status="PENDING" />
          <StatusPill status="VOID" />
          <StatusPill status="WHOLESALE" />
          <StatusPill status="RETAIL" />
        </div>
      </section>

      {/* ── 6. Stat Cards ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">6. Stat Cards (Metrics & Hierarchy)</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Today's Sales"
            value="Rs. 24,850"
            subtitle="28 bills issued"
            icon={ShoppingCart}
            variant="brand"
            trend={{ value: "+14%", direction: "up" }}
          />
          <StatCard
            label="Cash In Drawer"
            value="Rs. 18,200"
            subtitle="Reconciled"
            icon={DollarSign}
            variant="success"
            trend={{ value: "Exact", direction: "neutral" }}
          />
          <StatCard
            label="Udharo Added"
            value="Rs. 6,650"
            subtitle="4 customers"
            icon={Users}
            variant="warning"
            trend={{ value: "+5%", direction: "down" }}
          />
          <StatCard
            label="Low Stock Items"
            value="7 Items"
            subtitle="Order needed"
            icon={Package}
            variant="danger"
          />
        </div>
      </section>

      {/* ── 7. Data Table with Kebab Row Actions ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">7. Data Table (Zebra, Sticky Header & Row Actions)</h2>
        <DataTable
          data={SAMPLE_DATA}
          keyExtractor={(row) => row.id}
          caption="Sample Kirana Catalog"
          columns={[
            {
              header: "Item Name",
              cell: (row) => (
                <div>
                  <p className="font-semibold text-ink">{row.name}</p>
                  <p className="text-xs text-ink-muted">{row.category}</p>
                </div>
              ),
            },
            {
              header: "Rate",
              cell: (row) => <span className="font-mono font-semibold">{row.rate}</span>,
            },
            {
              header: "Stock On Hand",
              cell: (row) => (
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink">
                  {row.stock}
                </span>
              ),
            },
            {
              header: "Status",
              cell: (row) => <StatusPill status={row.status} />,
            },
            {
              header: "Actions",
              headerClassName: "text-right",
              className: "text-right",
              cell: (row) => (
                <RowActionsMenu
                  actions={[
                    { label: "View Details", onClick: () => alert(`Viewing ${row.name}`) },
                    { label: "Edit Product", onClick: () => alert(`Editing ${row.name}`) },
                    { label: "Void / Delete", variant: "destructive", onClick: () => alert(`Deleting ${row.name}`) },
                  ]}
                />
              ),
            },
          ]}
        />
      </section>

      {/* ── 8. Category Pastel Tiles ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">8. Category Tiles (Centralized Color Palette)</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {ALL_CATEGORY_THEMES.map((theme) => (
            <div
              key={theme.id}
              className={`rounded-[20px] border p-3.5 transition-all hover:scale-[1.02] cursor-pointer ${theme.bg} ${theme.border}`}
            >
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${theme.dot}`} />
                <span className={`text-xs font-bold ${theme.text}`}>{theme.nameEn}</span>
              </div>
              <p className="mt-1 text-[11px] text-ink-muted">{theme.nameNe}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── 9. Form Controls & Dialog ── */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">9. Form Inputs, Chips & Modal Dialog</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Inputs & Segmented */}
          <div className="rounded-[24px] border border-border bg-surface p-6 space-y-4">
            <h3 className="font-heading text-base font-bold text-ink">Inputs & Controls</h3>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-ink-muted uppercase">Search / Barcode</label>
              <Input placeholder="Scan barcode or type item name..." />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-ink-muted uppercase">Sale Mode</label>
              <div>
                <Segmented aria-label="Sale Mode">
                  <SegmentedItem checked={segState === "retail"} onClick={() => setSegState("retail")}>
                    Retail (खुद्रा)
                  </SegmentedItem>
                  <SegmentedItem checked={segState === "wholesale"} onClick={() => setSegState("wholesale")}>
                    Wholesale (थोक)
                  </SegmentedItem>
                </Segmented>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-ink-muted uppercase">Category Filter Chips</label>
              <div className="flex flex-wrap gap-2">
                <Chip pressed={chipState === "all"} onClick={() => setChipState("all")}>
                  All (सबै)
                </Chip>
                <Chip pressed={chipState === "rice"} onClick={() => setChipState("rice")}>
                  Rice & Grains
                </Chip>
                <Chip pressed={chipState === "oil"} onClick={() => setChipState("oil")}>
                  Oils & Ghee
                </Chip>
                <Chip tone="danger" pressed={chipState === "low"} onClick={() => setChipState("low")}>
                  Low Stock
                </Chip>
              </div>
            </div>
          </div>

          {/* Dialog Modal Preview */}
          <div className="rounded-[24px] border border-border bg-surface p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-2">
              <h3 className="font-heading text-base font-bold text-ink">Modal Dialog Surface</h3>
              <p className="text-sm text-ink-muted">
                Dialogs use 28px rounded corners, deep backdrop blur, and full pill action buttons.
              </p>
            </div>

            <Dialog>
              <DialogTrigger render={<Button size="lg" className="w-full sm:w-auto" />}>
                Open Sample Modal Dialog
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Confirm Cash Checkout</DialogTitle>
                  <DialogDescription>
                    Record a retail sale for Rs. 2,150 paid in cash. This will print an 80mm receipt and decrement stock.
                  </DialogDescription>
                </DialogHeader>

                <div className="my-3 space-y-3 rounded-2xl bg-surface-muted/60 p-3.5 text-xs">
                  <div className="flex justify-between font-medium">
                    <span className="text-ink-muted">Total Amount:</span>
                    <span className="font-bold text-ink">Rs. 2,150.00</span>
                  </div>
                  <div className="flex justify-between font-medium">
                    <span className="text-ink-muted">Tender Method:</span>
                    <span className="font-bold text-emerald-600">Cash (नगद)</span>
                  </div>
                </div>

                <DialogFooter showCloseButton>
                  <Button variant="accent">
                    Confirm & Print Receipt
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </section>
    </div>
  );
}
