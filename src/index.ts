import "dotenv/config";
import { HubSpotClient } from "./hubspot";
import { TriageAgent } from "./triage";
import { SlackBot } from "./slack";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    console.error(`Copy .env.example to .env and fill in all values.`);
    process.exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  // Load configuration from environment
  const config = {
    slackBotToken: requireEnv("SLACK_BOT_TOKEN"),
    slackSigningSecret: requireEnv("SLACK_SIGNING_SECRET"),
    slackAppToken: requireEnv("SLACK_APP_TOKEN"),
    hubspotAccessToken: requireEnv("HUBSPOT_ACCESS_TOKEN"),
    salesopsBotUserId: requireEnv("SALESOPS_BOT_USER_ID"),
    salesChannelId: requireEnv("SALES_CHANNEL_ID"),
    port: parseInt(process.env.PORT ?? "3000", 10),
  };

  // Initialize HubSpot client (read-only access)
  const hubspot = new HubSpotClient(config.hubspotAccessToken);

  // Initialize the triage agent
  const triageAgent = new TriageAgent(hubspot);

  // Initialize and start the Slack bot
  const bot = new SlackBot(
    {
      botToken: config.slackBotToken,
      signingSecret: config.slackSigningSecret,
      appToken: config.slackAppToken,
      salesChannelId: config.salesChannelId,
      salesopsBotUserId: config.salesopsBotUserId,
      port: config.port,
    },
    triageAgent
  );

  // Graceful shutdown
  const shutdown = async () => {
    console.log("\nShutting down...");
    await bot.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await bot.start();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
