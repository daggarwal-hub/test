# SalesOps On-Call Triage Bot

A Slack bot that automatically triages sales operations requests when `@salesops-oncall` is tagged in your company's sales channel. It diagnoses the issue, pulls context from HubSpot, and posts a structured response directly back to the user.

## How It Works

1. A team member tags `@salesops-oncall` in the sales Slack channel with a question or issue
2. The bot acknowledges the message immediately (👀 reaction)
3. The triage agent:
   - **Classifies** the issue into a category (deal issues, CRM data, lead routing, reporting, tooling, process questions, billing)
   - **Assesses priority** (high / medium / low) based on urgency signals in the message
   - **Queries HubSpot** (read-only) to pull related contacts, deals, companies, and tickets for context
   - **Drafts a structured response** with diagnosis, HubSpot context, and suggested next steps
4. The bot posts the response as a threaded reply directly to the user

## Architecture

```
src/
├── index.ts              # Entry point — loads config, wires modules, starts bot
├── slack/
│   ├── bot.ts            # Slack Bolt app — listens for @mentions, posts responses
│   └── index.ts
├── hubspot/
│   ├── client.ts         # HubSpot API client — contacts, deals, companies, tickets
│   └── index.ts
└── triage/
    ├── agent.ts          # Core triage logic — classifies, gathers context, builds response
    ├── categories.ts     # Issue categories, keywords, diagnostic trees
    └── index.ts
```

## Setup

### 1. Slack App Configuration

Create a Slack App at [api.slack.com/apps](https://api.slack.com/apps):

**Bot Token Scopes** (OAuth & Permissions):
- `app_mentions:read` — detect when @salesops-oncall is mentioned
- `channels:history` — read messages in the sales channel
- `channels:read` — list channel info
- `chat:write` — post triage responses
- `reactions:write` — add 👀 and ✅ reactions
- `users:read` — look up user names/emails
- `users:read.email` — get user email for HubSpot lookup

**Event Subscriptions** (enable Socket Mode):
- `app_mention` — fires when the bot is @mentioned
- `message.channels` — fires on new messages in channels the bot is in

**Socket Mode**: Enable socket mode and generate an app-level token with `connections:write` scope.

### 2. HubSpot Private App

Create a Private App in HubSpot (Settings → Integrations → Private Apps):

**Required scopes (read-only)**:
- `crm.objects.contacts.read`
- `crm.objects.companies.read`
- `crm.objects.deals.read`
- `crm.objects.tickets.read`

### 3. Environment Variables

```bash
cp .env.example .env
```

Fill in all values in `.env`:

| Variable | Description |
|---|---|
| `SLACK_BOT_TOKEN` | Bot User OAuth Token (`xoxb-...`) |
| `SLACK_SIGNING_SECRET` | App signing secret |
| `SLACK_APP_TOKEN` | App-Level Token (`xapp-...`) for Socket Mode |
| `HUBSPOT_ACCESS_TOKEN` | HubSpot Private App access token |
| `SALESOPS_BOT_USER_ID` | Slack user ID of the bot (find in Slack admin) |
| `SALES_CHANNEL_ID` | Channel ID of the sales channel to monitor |
| `PORT` | Port for the app (default: 3000) |

### 4. Install & Run

```bash
npm install
npm run build
npm start
```

For development:

```bash
npm run dev
```

## Triage Categories

| Category | Triggers On |
|---|---|
| Deal / Opportunity Issues | deal, pipeline, pricing, approval, forecast |
| CRM / HubSpot Data Issues | duplicate, sync, import, missing record |
| Lead Routing / Assignment | lead routing, territory, handoff, assignment |
| Reporting / Dashboard | report, dashboard, metrics, wrong numbers |
| Tooling / Integration | integration, sequence, access, permissions |
| Process / Workflow Questions | how-to, process, workflow, training |
| Billing / Contract Issues | billing, contract, quote, renewal |

## Example Interaction

**User in #sales-ops:**
> @salesops-oncall The Acme Corp deal is stuck in negotiation stage. Discount approval needed urgently, close date is this Friday.

**Bot responds (threaded):**

> **Sales Ops Triage**
>
> **Category:** Deal / Opportunity Issues | **Priority:** 🔴 high
>
> **Assessment:**
> This appears to be a Deal / Opportunity issue (priority: high). I found 1 potentially related deal in HubSpot.
>
> **HubSpot Context:**
> Deal match for "Acme Corp": Acme Corp Enterprise — stage: negotiation, amount: $150,000, close date: 2026-02-13
>
> **Suggested Next Steps:**
> 1. Reach out to the deal owner for more context
> 2. Look up the deal in HubSpot and verify current stage and owner
> 3. Check if any required fields are missing or blocking progression
