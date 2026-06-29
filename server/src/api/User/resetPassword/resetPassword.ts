import bcrypt from "bcryptjs";
import type { User as PrismaUser } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { signAuthToken } from "../../../utils/auth";
import { passwordSchema, parseOrThrow } from "../../../validation";

// NOTE: This resolver implements an in-app password change (authenticated user
// provides oldPassword + newPassword). There is no email-based reset flow (the
// codebase has no mail provider integration). The name "resetPassword" is a
// GraphQL operation name only — the actual behaviour is a password change.
const resolvers: Resolvers<Context> = {
  Mutation: {
    resetPassword: async (_parent, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      const userWithPassword = await ctx.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, password: true },
      });
      if (!userWithPassword) throw new Error("Invalid credentials.");

      const isMatch = await bcrypt.compare(args.oldPassword, userWithPassword.password);
      if (!isMatch) throw new Error("Invalid credentials.");

      parseOrThrow(passwordSchema, args.newPassword);

      const password = await bcrypt.hash(args.newPassword, 12);

      const updated = await ctx.prisma.user.update({
        where: { id: userId },
        data: { password, tokenVersion: { increment: 1 } },
      });

      const token = signAuthToken(updated.id, updated.tokenVersion);

      const fullUser = (await ctx.prisma.user.findUnique({
        where: { id: updated.id },
        select: { id: true, name: true, email: true, createdAt: true, updatedAt: true },
      }))!;

      return { token, user: fullUser as PrismaUser };
    },
  },
};

export default resolvers;
