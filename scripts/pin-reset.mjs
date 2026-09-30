/**
 * The owner's forgotten-PIN escape hatch.
 *
 *   npm run pin:reset
 *
 * Removes the PIN hash, salt and cookie secret from the AppSetting table so the
 * books open again. Safe by design: it is the ONLY way out of a forgotten PIN
 * (there is no email, no recovery code, no server), and it needs shell access to
 * the shop PC — which is already the trust boundary for the whole app.
 *
 * Run it with the app stopped, so nothing re-writes the setting underneath.
 */
import { PrismaClient } from "@prisma/client";

const PIN_KEYS = ["pinHash", "pinSalt", "pinSecret"];
const prisma = new PrismaClient();

try {
  const existing = await prisma.appSetting.findMany({ where: { key: { in: PIN_KEYS } } });
  if (existing.length === 0) {
    console.log("No owner PIN is set — nothing to reset.");
  } else {
    await prisma.appSetting.deleteMany({ where: { key: { in: PIN_KEYS } } });
    console.log("Owner PIN cleared (hash, salt, cookie secret). The books are open to everyone again.");
    console.log("Set a new one from Reports → Owner PIN, and restart the app.");
  }
} catch (error) {
  console.error("error: could not reach the database —", error?.message ?? error);
  console.error("Is the app stopped? Is prisma/shop.db present?");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
