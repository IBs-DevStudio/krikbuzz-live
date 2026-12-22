import { NextFunction, Request, Response, Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "./db";

const rawSecret = process.env.JWT_SECRET;
if (!rawSecret) throw new Error("JWT_SECRET is required");
const JWT_SECRET: string = rawSecret;

export type AuthedRequest = Request & { user?: { id: number; role: string } };

const publicUser = (u: { id: number; email: string; name: string; role: string }) => ({
  id: u.id, email: u.email, name: u.name, role: u.role,
});
const issueToken = (u: { id: number; role: string }) =>
  jwt.sign({ sub: String(u.id), role: u.role }, JWT_SECRET, { expiresIn: "7d", algorithm: "HS256" });

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get("Authorization") ?? "");
  if (!m) return res.status(401).json({ error: "missing or malformed token" });
  try {
    const p = jwt.verify(m[1], JWT_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    req.user = { id: Number(p.sub), role: String(p.role) };
    next();
  } catch {
    res.status(401).json({ error: "invalid or expired token" });
  }
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "admin only" });
  next();
}

export const authRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: "valid email required" });
  if (typeof password !== "string" || password.length < 8)
    return res.status(400).json({ error: "password must be at least 8 characters" });
  if (typeof name !== "string" || !name.trim())
    return res.status(400).json({ error: "name required" });

  const normalized = email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email: normalized } }))
    return res.status(409).json({ error: "email already registered" });

  // signup always creates a fan; admins are seeded, never self-assigned
  const user = await prisma.user.create({
    data: { email: normalized, name: name.trim(), passwordHash: await bcrypt.hash(password, 10) },
  });
  res.status(201).json({ token: issueToken(user), user: publicUser(user) });
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string")
    return res.status(400).json({ error: "email and password required" });

  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    return res.status(401).json({ error: "invalid credentials" });

  res.json({ token: issueToken(user), user: publicUser(user) });
});