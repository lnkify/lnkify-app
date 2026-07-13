import bcrypt from "bcryptjs";
import { Prisma, User as PrismaUser } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { signAuthToken } from "../../../utils/auth";
import { emailSchema, nameSchema, passwordSchema, parseOrThrow } from "../../../validation";

const resolvers: Resolvers<Context> = {
  Mutation: {
    signup: async (_parent, args, ctx) => {
      const email = parseOrThrow(emailSchema, args.email);
      const name = parseOrThrow(nameSchema, args.name);
      parseOrThrow(passwordSchema, args.password);

      // bcryptjs is pure JS — consider replacing with native bcrypt for production
      const hashedPw = await bcrypt.hash(args.password, 12);

      const anchorDay = Math.min(new Date().getUTCDate(), 28);

      // Create the user and their FREE subscription atomically: a subscription
      // failure must roll the user back, not leave an orphaned account. The
      // unique constraint on email is authoritative; catching P2002 closes the
      // check-then-create race two concurrent signups could otherwise win.
      let user;
      try {
        user = await ctx.prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: { name, email, password: hashedPw },
          });
          await tx.subscription.create({
            data: {
              userId: created.id,
              plan: "FREE",
              status: "ACTIVE",
              anchorDay,
            },
          });
          return created;
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
          throw new Error("Unable to create account.");
        }
        throw e;
      }

      const token = signAuthToken(user.id, user.tokenVersion);

      const fullUser = (await ctx.prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, name: true, email: true, createdAt: true, updatedAt: true },
      }))!;

      return { token, user: fullUser as PrismaUser };
    },
  },
};

export default resolvers;
