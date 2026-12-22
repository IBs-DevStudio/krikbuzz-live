import bcrypt from "bcryptjs";
import { prisma } from "./db";

export async function bootstrap() {
  await prisma.match.upsert({
    where: { id: "demo" }, update: {},
    create: { id: "demo", teamA: "Nagpur Knights", teamB: "Pune Panthers" },
  });
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    await prisma.user.upsert({
      where: { email }, update: {},
      create: { email, name: "Admin", role: "admin", passwordHash: await bcrypt.hash(password, 10) },
    });
  }
}
