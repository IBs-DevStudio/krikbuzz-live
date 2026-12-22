import bcrypt from "bcryptjs";
import { prisma } from "./db";

export async function bootstrap() {
  await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: { id: "demo", teamA: "Nagpur Knights", teamB: "Pune Panthers" },
  });

  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.upsert({
      where: { email },
      // keep the admin in sync with the env on every start
      update: { passwordHash, role: "admin" },
      create: { email, name: "Admin", role: "admin", passwordHash },
    });
  }
}