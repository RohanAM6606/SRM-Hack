import "dotenv/config";
import argon2 from "argon2";
import { Pool } from "pg";
import { StringDecoder } from "node:string_decoder";
import { createInterface } from "node:readline";

function ask(question: string): Promise<string> {
  return new Promise(resolve => {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    prompt.question(question, answer => {
      prompt.close();
      resolve(answer.trim());
    });
  });
}

function askPassword(): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal so the password can be entered without echo.");
  }

  process.stdout.write("New password (hidden): ");
  input.setRawMode(true);
  input.resume();
  return new Promise((resolve, reject) => {
    let password = "";
    let escapeState = 0;
    const decoder = new StringDecoder("utf8");
    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener("data", onData);
      process.stdout.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const character of decoder.write(chunk)) {
        if (escapeState === 1) {
          escapeState = character === "[" || character === "O" ? 2 : 0;
          continue;
        }
        if (escapeState === 2) {
          if (character >= "@" && character <= "~") escapeState = 0;
          continue;
        }
        if (character === "\u001b") {
          escapeState = 1;
          continue;
        }
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Password entry cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(password);
          return;
        }
        if (character === "\b" || character === "\u007f") {
          password = Array.from(password).slice(0, -1).join("");
        } else if (character >= " ") {
          password += character;
        }
      }
    };
    input.on("data", onData);
  });
}

async function main(): Promise<void> {
  const email = (await ask("Existing organizer email: ")).toLowerCase();
  const password = await askPassword();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Enter a valid email address.");
  }
  if (password.length < 10 || password.length > 128) {
    throw new Error("Password must be 10–128 characters.");
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing. Run this command from the project with its configured .env file.");
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined,
    max: 1
  });
  try {
    const result = await pool.query(
      `UPDATE participants
       SET password_hash = $1, password_salt = NULL
       WHERE email = $2 AND role = 'ORGANIZER'
       RETURNING id, email, role`,
      [passwordHash, email]
    );
    if (result.rowCount !== 1) {
      throw new Error("No organizer account with that email exists in the database configured by DATABASE_URL.");
    }
    console.log(`Password reset successfully for organizer ${result.rows[0].email}. Sign in using the new password.`);
  } finally {
    await pool.end();
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Could not generate organizer password reset SQL.");
  process.exitCode = 1;
});
