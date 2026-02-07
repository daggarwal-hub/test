import { HubSpotClient } from "../hubspot";
import { classifyMessage, CategoryDefinition } from "./categories";

export interface TriageInput {
  message: string;
  userName: string;
  userEmail?: string;
  threadContext: string[];
}

export interface TriageResult {
  summary: string;
  category: string;
  priority: string;
  suggestedActions: string[];
  hubspotContext?: string;
}

/**
 * The core triage agent. Given a Slack message (and optional thread context),
 * it classifies the problem, pulls relevant data from HubSpot, and produces
 * a structured diagnosis with suggested next steps.
 */
export class TriageAgent {
  private hubspot: HubSpotClient;

  constructor(hubspot: HubSpotClient) {
    this.hubspot = hubspot;
  }

  async triage(input: TriageInput): Promise<TriageResult> {
    const fullText = [input.message, ...input.threadContext].join("\n");

    // 1. Classify the issue
    const rankings = classifyMessage(fullText);
    const topCategory = rankings[0];

    // 2. Determine priority
    const priority = this.assessPriority(fullText);

    // 3. Pull HubSpot context
    const hubspotContext = await this.gatherHubSpotContext(
      fullText,
      input.userEmail,
      topCategory.category
    );

    // 4. Build the diagnostic summary
    const summary = this.buildSummary(
      fullText,
      topCategory.category,
      priority,
      hubspotContext
    );

    // 5. Compile suggested actions
    const suggestedActions = this.buildActions(
      topCategory.category,
      hubspotContext,
      fullText
    );

    return {
      summary,
      category: topCategory.category.name,
      priority,
      suggestedActions,
      hubspotContext: hubspotContext.contextSummary || undefined,
    };
  }

  private assessPriority(text: string): string {
    const lower = text.toLowerCase();

    const highSignals = [
      "urgent",
      "asap",
      "blocker",
      "blocking",
      "critical",
      "down",
      "broken",
      "ceo",
      "board",
      "deadline today",
      "end of day",
      "eod",
      "immediately",
      "production",
      "revenue impact",
      "lost deal",
      "customer escalation",
    ];

    const mediumSignals = [
      "soon",
      "this week",
      "important",
      "need help",
      "issue",
      "problem",
      "wrong",
      "error",
      "not working",
      "can't",
      "unable",
      "failing",
    ];

    if (highSignals.some((s) => lower.includes(s))) return "high";
    if (mediumSignals.some((s) => lower.includes(s))) return "medium";
    return "low";
  }

  private async gatherHubSpotContext(
    text: string,
    userEmail: string | undefined,
    category: CategoryDefinition
  ): Promise<HubSpotContext> {
    const ctx: HubSpotContext = { contextSummary: "" };
    const parts: string[] = [];

    try {
      // If we have the requester's email, look them up in HubSpot
      if (userEmail) {
        const contacts = await this.hubspot.searchContactsByEmail(userEmail);
        if (contacts.length > 0) {
          const contact = contacts[0];
          parts.push(
            `Requester found in HubSpot: ${contact.properties.firstname ?? ""} ${contact.properties.lastname ?? ""} (${contact.properties.email ?? ""}), lifecycle: ${contact.properties.lifecyclestage ?? "unknown"}`
          );
          ctx.requesterContact = contact;

          // Pull their associated deals
          const deals = await this.hubspot.getDealsForContact(contact.id);
          if (deals.length > 0) {
            ctx.associatedDeals = deals;
            const dealSummaries = deals.slice(0, 5).map(
              (d) =>
                `• ${d.properties.dealname ?? "Unnamed"} — stage: ${d.properties.dealstage ?? "?"}, amount: ${d.properties.amount ?? "?"}`
            );
            parts.push(`Associated deals:\n${dealSummaries.join("\n")}`);
          }
        }
      }

      // Extract potential entity names from the message to search HubSpot
      const entityNames = this.extractEntityNames(text);

      for (const name of entityNames.slice(0, 3)) {
        // Search for matching companies
        const companies = await this.hubspot.searchCompanies(name);
        if (companies.length > 0) {
          const co = companies[0];
          parts.push(
            `Company match for "${name}": ${co.properties.name ?? ""} (${co.properties.domain ?? ""}), industry: ${co.properties.industry ?? "unknown"}, employees: ${co.properties.numberofemployees ?? "?"}`
          );
          ctx.matchedCompanies = [
            ...(ctx.matchedCompanies ?? []),
            ...companies.slice(0, 2),
          ];
        }

        // Search for matching deals
        const deals = await this.hubspot.searchDeals(name);
        if (deals.length > 0) {
          const deal = deals[0];
          parts.push(
            `Deal match for "${name}": ${deal.properties.dealname ?? ""} — stage: ${deal.properties.dealstage ?? "?"}, amount: ${deal.properties.amount ?? "?"}, close date: ${deal.properties.closedate ?? "?"}`
          );
          ctx.matchedDeals = [
            ...(ctx.matchedDeals ?? []),
            ...deals.slice(0, 2),
          ];
        }

        // Search for matching contacts
        const contacts = await this.hubspot.searchContactsByName(name);
        if (contacts.length > 0 && !ctx.requesterContact) {
          const c = contacts[0];
          parts.push(
            `Contact match for "${name}": ${c.properties.firstname ?? ""} ${c.properties.lastname ?? ""} (${c.properties.email ?? ""})`
          );
        }
      }

      // For tooling/integration issues, check recent tickets
      if (
        category.name === "Tooling / Integration Issues" ||
        category.name === "CRM / HubSpot Data Issues"
      ) {
        const tickets = await this.hubspot.getRecentTickets(5);
        if (tickets.length > 0) {
          const ticketLines = tickets.map(
            (t) =>
              `• ${t.properties.subject ?? "No subject"} (priority: ${t.properties.hs_ticket_priority ?? "?"})`
          );
          parts.push(`Recent open tickets:\n${ticketLines.join("\n")}`);
          ctx.recentTickets = tickets;
        }
      }
    } catch (err) {
      console.error("HubSpot context gathering error:", err);
      parts.push(
        "_Could not retrieve some HubSpot data. Manual lookup may be needed._"
      );
    }

    ctx.contextSummary = parts.length > 0 ? parts.join("\n\n") : "";
    return ctx;
  }

  /**
   * Extract potential company/person/deal names from the message text.
   * Looks for capitalized multi-word phrases and quoted strings.
   */
  private extractEntityNames(text: string): string[] {
    const names = new Set<string>();

    // Extract quoted strings (likely entity names)
    const quoted = text.match(/[""]([^""]+)[""]|"([^"]+)"/g);
    if (quoted) {
      for (const q of quoted) {
        const clean = q.replace(/["""]/g, "").trim();
        if (clean.length > 1 && clean.length < 80) {
          names.add(clean);
        }
      }
    }

    // Extract capitalized multi-word phrases (potential company/person names)
    // Skip common Slack patterns like <@U...> and <#C...>
    const cleaned = text.replace(/<[@#!][^>]+>/g, "");
    const capitalizedPattern = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g;
    let match: RegExpExecArray | null;
    while ((match = capitalizedPattern.exec(cleaned)) !== null) {
      const phrase = match[1].trim();
      // Filter out common non-entity phrases
      const skipPhrases = [
        "Sales Ops",
        "Sales Channel",
        "Please Help",
        "Thank You",
        "Hi Team",
        "Hey Team",
      ];
      if (!skipPhrases.includes(phrase) && phrase.length < 60) {
        names.add(phrase);
      }
    }

    return Array.from(names);
  }

  private buildSummary(
    text: string,
    category: CategoryDefinition,
    priority: string,
    hubspotCtx: HubSpotContext
  ): string {
    const parts: string[] = [];

    parts.push(
      `This appears to be a *${category.name}* issue (priority: *${priority}*).`
    );
    parts.push(`\n${category.description}`);

    // Add diagnostic questions the user should consider
    if (category.diagnosticQuestions.length > 0) {
      const unanswered = category.diagnosticQuestions.filter(
        (q) => !this.isQuestionAnsweredInText(q, text)
      );
      if (unanswered.length > 0) {
        parts.push(
          `\nTo help resolve this faster, it would help to know:\n${unanswered.map((q) => `• ${q}`).join("\n")}`
        );
      }
    }

    // If we found HubSpot deals at risk, mention it
    if (hubspotCtx.matchedDeals && hubspotCtx.matchedDeals.length > 0) {
      parts.push(
        `\nI found ${hubspotCtx.matchedDeals.length} potentially related deal(s) in HubSpot — see the HubSpot Context section below.`
      );
    }

    return parts.join("\n");
  }

  private isQuestionAnsweredInText(question: string, text: string): boolean {
    // Simple heuristic: if key nouns from the question appear in the text
    const keyWords = question
      .toLowerCase()
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 4 &&
          !["which", "what", "where", "there", "about", "should"].includes(w)
      );
    const lower = text.toLowerCase();
    const matchCount = keyWords.filter((kw) => lower.includes(kw)).length;
    return matchCount >= Math.ceil(keyWords.length * 0.5);
  }

  private buildActions(
    category: CategoryDefinition,
    hubspotCtx: HubSpotContext,
    text: string
  ): string[] {
    const actions = [...category.defaultActions];

    // Add context-aware actions
    if (hubspotCtx.matchedDeals && hubspotCtx.matchedDeals.length > 0) {
      const deal = hubspotCtx.matchedDeals[0];
      if (deal.properties.hubspot_owner_id) {
        actions.unshift(
          `Reach out to the deal owner (HubSpot owner ID: ${deal.properties.hubspot_owner_id}) for more context`
        );
      }
    }

    if (
      hubspotCtx.recentTickets &&
      hubspotCtx.recentTickets.length > 0 &&
      this.hasRelatedTicket(text, hubspotCtx.recentTickets)
    ) {
      actions.unshift(
        "This may be related to an existing open ticket — check the HubSpot Context section"
      );
    }

    return actions;
  }

  private hasRelatedTicket(
    text: string,
    tickets: { properties: { subject?: string } }[]
  ): boolean {
    const lower = text.toLowerCase();
    return tickets.some((t) => {
      const subject = (t.properties.subject ?? "").toLowerCase();
      const words = subject.split(/\s+/).filter((w) => w.length > 4);
      return words.some((w) => lower.includes(w));
    });
  }
}

interface HubSpotContext {
  contextSummary: string;
  requesterContact?: object;
  associatedDeals?: object[];
  matchedDeals?: { properties: { hubspot_owner_id?: string; [k: string]: string | undefined } }[];
  matchedCompanies?: object[];
  recentTickets?: { properties: { subject?: string; [k: string]: string | undefined } }[];
}
