import bcrypt from "bcryptjs";
import type { User as PrismaUser } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { signAuthToken } from "../../../utils/auth";

const resolvers: Resolvers<Context> = {
  Mutation: {
    login: async (_parent, args, ctx) => {
      if (!args.email || !args.password) {
        throw new Error("Email and password are required.");
      }
      const email = args.email.trim().toLowerCase();
      
      const userWithPassword = await ctx.prisma.user.findUnique({
        where: { email },
        select: { id: true, password: true, tokenVersion: true },
      });
      if (!userWithPassword) throw new Error("Invalid credentials.");

      const isMatch = await bcrypt.compare(args.password, userWithPassword.password);
      if (!isMatch) throw new Error("Invalid credentials.");

      const token = signAuthToken(userWithPassword.id, userWithPassword.tokenVersion);

      const fullUser = (await ctx.prisma.user.findUnique({
        where: { id: userWithPassword.id },
        select: { id: true, name: true, email: true, createdAt: true, updatedAt: true },
      }))!;

      return { token, user: fullUser as PrismaUser };
    },
  },
};

export default resolvers;
