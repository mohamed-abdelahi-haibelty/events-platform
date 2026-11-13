import { drizzle } from "drizzle-orm/node-postgres";

import { schema } from "@/db/schema";
import { createAuth } from "./create-auth";

/** Schema generation only: never connects or sends mail. */
export const auth = createAuth(
  drizzle({ connection: "postgres://localhost/schema_generation", schema }),
  {
    secret: "schema-generation-only-not-a-runtime-secret",
    baseURL: "http://localhost:3000",
    sendCode: async () => {
      throw new Error("Schema generation cannot send email");
    },
  },
);
