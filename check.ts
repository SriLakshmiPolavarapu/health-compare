import { providersFromEnv, providerReport } from "./providers.ts";

console.log("Provider status:");
console.log(providerReport(process.env).join("\n"));
console.log("");

const providers = providersFromEnv();
if (providers.length === 0) {
  console.log("No providers are ON. Fix .env first (see the OFF reasons above).");
  process.exit(1);
}

console.log("Sending one small test message to each provider (this can take a minute if one is busy)...");
for (const provider of providers) {
  const start = Date.now();
  try {
    const reply = await provider.ask("Reply with the single word OK.");
    const short = reply.text.replace(/\s+/g, " ").slice(0, 40);
    console.log(`${provider.name}: WORKS in ${Date.now() - start} ms, reply: ${short}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(`${provider.name}: FAILED after ${Date.now() - start} ms`);
    console.log(`  ${message.replace(/\s+/g, " ").slice(0, 400)}`);
  }
}