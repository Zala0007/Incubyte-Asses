import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { createApp } from "./app.js";

const config = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_SECRET: z.string().min(32),
    WEB_ORIGIN: z.url().default("http://127.0.0.1:5173"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  })
  .parse(process.env);

const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL });
await db.$connect();
const app = createApp({
  db,
  jwtSecret: config.JWT_SECRET,
  webOrigin: config.WEB_ORIGIN,
  trustProxyHops: config.TRUST_PROXY_HOPS,
});
const server = app.listen(config.PORT, () =>
  console.log("Frontrow API listening on port " + config.PORT),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => {
      void db.$disconnect();
    });
  });
}
