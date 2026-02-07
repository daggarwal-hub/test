import { App, LogLevel, AppMentionEvent } from "@slack/bolt";
import { WebClient } from "@slack/web-api";
import { KnownBlock } from "@slack/types";
import { TriageAgent } from "../triage/agent";

export interface SlackBotConfig {
  botToken: string;
  signingSecret: string;
  appToken: string;
  salesChannelId: string;
  salesopsBotUserId: string;
  port: number;
}

export class SlackBot {
  private app: App;
  private triageAgent: TriageAgent;
  private config: SlackBotConfig;

  constructor(config: SlackBotConfig, triageAgent: TriageAgent) {
    this.config = config;
    this.triageAgent = triageAgent;

    this.app = new App({
      token: config.botToken,
      signingSecret: config.signingSecret,
      appToken: config.appToken,
      socketMode: true,
      logLevel: LogLevel.INFO,
    });

    this.registerHandlers();
  }

  private registerHandlers(): void {
    // Listen for messages that mention the @salesops-oncall user
    this.app.event("app_mention", async ({ event, client }) => {
      await this.handleMention(event, client);
    });

    // Also listen for messages in the sales channel that mention the bot user ID
    this.app.message(
      new RegExp(`<@${this.config.salesopsBotUserId}>`),
      async ({ message, client }) => {
        if (message.subtype) return; // ignore edited/deleted etc
        const msg = message as {
          text: string;
          user: string;
          ts: string;
          channel: string;
          thread_ts?: string;
        };
        await this.handleTriageRequest(
          msg.text,
          msg.user,
          msg.channel,
          msg.ts,
          msg.thread_ts,
          client
        );
      }
    );
  }

  private async handleMention(
    event: AppMentionEvent,
    client: WebClient
  ): Promise<void> {
    if (!event.user) return;
    await this.handleTriageRequest(
      event.text,
      event.user,
      event.channel,
      event.ts,
      event.thread_ts,
      client
    );
  }

  private async handleTriageRequest(
    text: string,
    userId: string,
    channel: string,
    ts: string,
    threadTs: string | undefined,
    client: WebClient
  ): Promise<void> {
    const replyTs = threadTs ?? ts;

    // Acknowledge receipt immediately
    await client.reactions.add({
      channel,
      name: "eyes",
      timestamp: ts,
    });

    try {
      // Gather thread context if this is in a thread
      let threadContext: string[] = [];
      if (threadTs) {
        threadContext = await this.getThreadMessages(channel, threadTs, client);
      }

      // Get user info for personalization
      const userInfo = await client.users.info({ user: userId });
      const userName =
        userInfo.user?.real_name ?? userInfo.user?.name ?? "there";
      const userEmail = userInfo.user?.profile?.email;

      // Run the triage agent
      const triageResult = await this.triageAgent.triage({
        message: text,
        userName,
        userEmail,
        threadContext,
      });

      // Post the triage response as a threaded reply
      await client.chat.postMessage({
        channel,
        thread_ts: replyTs,
        text: triageResult.summary,
        blocks: this.buildResponseBlocks(triageResult, userName),
      });

      // Mark as triaged
      await client.reactions.add({
        channel,
        name: "white_check_mark",
        timestamp: ts,
      });
    } catch (err) {
      console.error("Triage error:", err);

      await client.chat.postMessage({
        channel,
        thread_ts: replyTs,
        text: `Hey <@${userId}>, I ran into an issue while triaging your request. A human from the Sales Ops team has been notified and will follow up shortly.`,
      });

      await client.reactions.add({
        channel,
        name: "warning",
        timestamp: ts,
      });
    }
  }

  private async getThreadMessages(
    channel: string,
    threadTs: string,
    client: WebClient
  ): Promise<string[]> {
    try {
      const result = await client.conversations.replies({
        channel,
        ts: threadTs,
        limit: 20,
      });
      return (result.messages ?? []).map(
        (m) => `<@${m.user}>: ${m.text ?? ""}`
      );
    } catch {
      return [];
    }
  }

  private buildResponseBlocks(
    triageResult: {
      summary: string;
      category: string;
      priority: string;
      suggestedActions: string[];
      hubspotContext?: string;
    },
    userName: string
  ): KnownBlock[] {
    const priorityEmoji: Record<string, string> = {
      high: ":red_circle:",
      medium: ":large_yellow_circle:",
      low: ":white_circle:",
    };

    const blocks: KnownBlock[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "Sales Ops Triage",
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Hi *${userName}*, I've reviewed your request. Here's what I found:`,
        },
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Category:*\n${triageResult.category}`,
          },
          {
            type: "mrkdwn",
            text: `*Priority:* ${priorityEmoji[triageResult.priority] ?? ""} ${triageResult.priority}`,
          },
        ],
      },
      { type: "divider" },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Assessment:*\n${triageResult.summary}`,
        },
      },
    ];

    if (triageResult.hubspotContext) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*HubSpot Context:*\n${triageResult.hubspotContext}`,
        },
      });
    }

    if (triageResult.suggestedActions.length > 0) {
      blocks.push(
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "*Suggested Next Steps:*\n" +
              triageResult.suggestedActions
                .map((a, i) => `${i + 1}. ${a}`)
                .join("\n"),
          },
        }
      );
    }

    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: "_This is an automated triage by SalesOps On-Call Bot. If this doesn't resolve your issue, reply in this thread and a human will follow up._",
        },
      ],
    });

    return blocks;
  }

  async start(): Promise<void> {
    await this.app.start(this.config.port);
    console.log(
      `SalesOps On-Call Bot is running on port ${this.config.port}`
    );
    console.log(
      `Monitoring channel ${this.config.salesChannelId} for @salesops-oncall mentions`
    );
  }

  async stop(): Promise<void> {
    await this.app.stop();
  }
}
