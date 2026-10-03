/**
 * One-time cleanup: removes GUI-test residue (test transactions, the test
 * customer, and the test delivery log) so the shop starts with a clean khata.
 * Seeded products are kept.
 *
 * DANGER — this wipes every khata and every bill record permanently:
 *   node scripts/clean-test-data.js --yes
 * Without --yes it prints what it would remove and touches nothing.
 */
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This PERMANENTLY removes every transaction, customer and delivery log.");
    console.log("Nothing was deleted. Re-run with --yes to confirm:");
    console.log("  node scripts/clean-test-data.js --yes");
    return;
  }

  const counts = {
    transactions: await prisma.transaction.count(),
    customers: await prisma.customer.count(),
    deliveryLogs: await prisma.deliveryLog.count(),
  };

  // Deliveries go first: the DeliveryLog → Customer foreign key is
  // ON DELETE RESTRICT, so deleting customers first used to throw P2003 —
  // after the transactions were already gone, leaving the books half-wiped.
  await prisma.deliveryLog.deleteMany({});
  await prisma.transaction.deleteMany({});
  await prisma.customer.deleteMany({});

  console.log(
    `Removed: ${counts.transactions} transactions, ${counts.customers} customers, ${counts.deliveryLogs} delivery logs.`,
  );
  console.log(`Products kept: ${await prisma.product.count()}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
