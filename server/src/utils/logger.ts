import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

const transport = isProduction
  ? undefined
  : ({
      target: "pino-pretty",
      options: { colorize: true, translateTime: "SYS:HH:MM:ss.l", ignore: "pid,hostname" },
    } as const);

export const logger = transport
  ? pino({ level: process.env.LOG_LEVEL || (isProduction ? "info" : "debug"), transport })
  : pino({ level: process.env.LOG_LEVEL || "info" });
