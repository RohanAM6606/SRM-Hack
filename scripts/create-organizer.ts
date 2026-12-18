import argon2 from "argon2";
import { createInterface } from "node:readline";
import { StringDecoder } from "node:string_decoder";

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

  process.stdout.write("Password (hidden): ");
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

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

async function main(): Promise<void> {
  const displayName = await ask("Organizer name: ");
  const email = (await ask("Organizer email: ")).toLowerCase();
  const teamName = await ask("Organization/team name: ");
  const password = await askPassword();

  if (displayName.length < 2 || displayName.length > 60) throw new Error("Name must be 2–60 characters.");
  if (teamName.length < 2 || teamName.length > 50) throw new Error("Organization/team name must be 2–50 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("Enter a valid email address.");
  if (password.length < 10 || password.length > 128) throw new Error("Password must be 10–128 characters.");

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });
  const [emailSql, displayNameSql, teamNameSql, passwordHashSql] =
    [email, displayName, teamName, passwordHash].map(sqlLiteral);
  console.log("\nRun this statement in pgAdmin Query Tool or psql against the API Arena database:\n");
  console.log(`INSERT INTO participants (id, email, display_name, team_name, password_salt, password_hash, status, role)
VALUES (gen_random_uuid(), ${emailSql}, ${displayNameSql}, ${teamNameSql}, NULL, ${passwordHashSql}, 'active', 'ORGANIZER');`);
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Could not generate organizer SQL.");
  process.exitCode = 1;
});
