import "dotenv/config";
import { z } from "zod";
import { signUpSchema } from "../validators/auth.validators.js";

const adminSeedEnvSchema = z.object({
  ADMIN_NAME: z.string().trim().min(2).max(80).default("PizzaHub Admin"),
  ADMIN_EMAIL: z.string().trim().min(1, "ADMIN_EMAIL is required"),
  ADMIN_PASSWORD: z.string().min(1, "ADMIN_PASSWORD is required"),
  ADMIN_PHONE: z.string().trim().min(1, "ADMIN_PHONE is required"),
});

const seedAdmin = async (): Promise<void> => {
  const rawEnv = adminSeedEnvSchema.safeParse({
    ADMIN_NAME: process.env.ADMIN_NAME || undefined,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    ADMIN_PHONE: process.env.ADMIN_PHONE,
  });

  if (!rawEnv.success) {
    const details = rawEnv.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    console.error(
      `Missing admin seed environment variables:\n${details}\n\nExample:\n  ADMIN_EMAIL=admin@pizzahub.com ADMIN_PASSWORD=StrongPassword123 ADMIN_PHONE=+8801712345678 npm run seed:admin`,
    );
    process.exit(1);
  }

  const validated = signUpSchema.safeParse({
    name: rawEnv.data.ADMIN_NAME,
    email: rawEnv.data.ADMIN_EMAIL.toLowerCase(),
    password: rawEnv.data.ADMIN_PASSWORD,
    phone: rawEnv.data.ADMIN_PHONE,
    role: "customer",
  });

  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    console.error(`Invalid admin seed input:\n${details}`);
    process.exit(1);
  }

  const { name, email, password, phone } = validated.data;

  const [{ auth }, { client, connectDB, db }] = await Promise.all([
    import("../config/auth.js"),
    import("../config/db.js"),
  ]);

  await connectDB();

  try {
    const users = db.collection("user");
    const existingUser = await users.findOne<{ role?: string }>({ email });

    if (existingUser) {
      if (existingUser.role === "admin") {
        console.log(`Admin user already exists: ${email}`);
        return;
      }

      await users.updateOne(
        { email },
        {
          $set: {
            role: "admin",
            emailVerified: true,
            updatedAt: new Date(),
          },
        },
      );
      console.log(`Existing user promoted to admin: ${email}`);
      return;
    }

    await auth.api.signUpEmail({
      body: {
        name,
        email,
        password,
        phone,
        role: "customer",
      },
    });

    const updateResult = await users.updateOne(
      { email },
      {
        $set: {
          role: "admin",
          emailVerified: true,
          updatedAt: new Date(),
        },
      },
    );

    if (updateResult.matchedCount === 0) {
      throw new Error(
        "Admin user was created by Better Auth but not found in user collection",
      );
    }

    console.log(`Admin user seeded successfully: ${email}`);
  } finally {
    await client.close();
  }
};

seedAdmin()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error("Failed to seed admin user:", error);
    process.exit(1);
  });
