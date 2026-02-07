/**
 * Sales operations issue categories and their diagnostic decision trees.
 * The triage agent uses these to classify incoming requests and guide diagnosis.
 */

export interface CategoryDefinition {
  name: string;
  description: string;
  keywords: string[];
  diagnosticQuestions: string[];
  defaultActions: string[];
}

export const TRIAGE_CATEGORIES: CategoryDefinition[] = [
  {
    name: "Deal / Opportunity Issues",
    description:
      "Problems with a specific deal: stuck pipeline, pricing questions, approval needed, wrong stage, missing data.",
    keywords: [
      "deal",
      "opportunity",
      "opp",
      "pipeline",
      "stage",
      "close",
      "pricing",
      "discount",
      "approval",
      "forecast",
      "commit",
      "quota",
    ],
    diagnosticQuestions: [
      "Which deal or account is affected?",
      "What stage is the deal currently in?",
      "Is this blocking the deal from progressing?",
    ],
    defaultActions: [
      "Look up the deal in HubSpot and verify current stage and owner",
      "Check if any required fields are missing or blocking progression",
      "Escalate to deal owner if action is needed on their side",
    ],
  },
  {
    name: "CRM / HubSpot Data Issues",
    description:
      "Data quality problems: duplicates, wrong contact info, missing records, sync errors, import issues.",
    keywords: [
      "hubspot",
      "crm",
      "data",
      "duplicate",
      "merge",
      "sync",
      "import",
      "export",
      "field",
      "property",
      "record",
      "missing",
      "wrong",
      "incorrect",
    ],
    diagnosticQuestions: [
      "Which record(s) are affected (contact, company, deal)?",
      "What specifically is wrong with the data?",
      "When did the issue start or when was it noticed?",
    ],
    defaultActions: [
      "Search HubSpot for the affected records",
      "Verify data integrity and identify the root cause",
      "Correct the data or escalate to a HubSpot admin if permissions are needed",
    ],
  },
  {
    name: "Lead Routing / Assignment",
    description:
      "Leads not assigned correctly, wrong territory, rep handoff issues, round-robin problems.",
    keywords: [
      "lead",
      "routing",
      "assignment",
      "territory",
      "handoff",
      "transfer",
      "round robin",
      "owner",
      "assign",
      "rep",
      "sdr",
      "bdr",
      "ae",
    ],
    diagnosticQuestions: [
      "Which lead or contact needs to be re-routed?",
      "Who should the correct owner be?",
      "Is this a one-time fix or a recurring routing rule issue?",
    ],
    defaultActions: [
      "Look up the contact/lead in HubSpot to see current assignment",
      "Re-assign to the correct owner if clear",
      "If a routing rule is broken, escalate to Sales Ops admin",
    ],
  },
  {
    name: "Reporting / Dashboard Issues",
    description:
      "Reports showing wrong numbers, dashboard not loading, need a new report, metrics questions.",
    keywords: [
      "report",
      "dashboard",
      "metric",
      "number",
      "analytics",
      "forecast",
      "wrong number",
      "chart",
      "kpi",
    ],
    diagnosticQuestions: [
      "Which report or dashboard is affected?",
      "What numbers look wrong or what do you expect to see?",
      "Is this urgent for a specific meeting or review?",
    ],
    defaultActions: [
      "Verify the report filters and date ranges",
      "Cross-check with raw HubSpot data",
      "Fix the report or create a new one as needed",
    ],
  },
  {
    name: "Tooling / Integration Issues",
    description:
      "Problems with sales tools: email sequences, meeting links, integrations with other systems, access issues.",
    keywords: [
      "integration",
      "tool",
      "sequence",
      "email",
      "meeting",
      "calendar",
      "zoom",
      "access",
      "permission",
      "login",
      "connect",
      "api",
      "zapier",
      "salesforce",
    ],
    diagnosticQuestions: [
      "Which tool or integration is having issues?",
      "What error are you seeing?",
      "Has this worked before or is this a new setup?",
    ],
    defaultActions: [
      "Check integration status in HubSpot settings",
      "Verify user permissions and access levels",
      "Restart the integration or escalate to IT if the issue persists",
    ],
  },
  {
    name: "Process / Workflow Questions",
    description:
      "How-to questions about sales processes, workflow automation, best practices, onboarding.",
    keywords: [
      "how",
      "process",
      "workflow",
      "automation",
      "step",
      "procedure",
      "training",
      "onboard",
      "help",
      "guide",
      "documentation",
    ],
    diagnosticQuestions: [
      "What process or workflow are you asking about?",
      "Are you trying to do something specific right now?",
      "Are you a new team member needing onboarding resources?",
    ],
    defaultActions: [
      "Provide relevant documentation or playbook links",
      "Walk through the process step-by-step",
      "Set up a brief training session if the topic is complex",
    ],
  },
  {
    name: "Billing / Contract Issues",
    description:
      "CPQ problems, contract generation, billing discrepancies, subscription changes.",
    keywords: [
      "billing",
      "invoice",
      "contract",
      "cpq",
      "quote",
      "subscription",
      "renewal",
      "charge",
      "payment",
      "pricing",
      "sku",
    ],
    diagnosticQuestions: [
      "Which account or deal is this related to?",
      "What is the specific billing or contract issue?",
      "Is there an upcoming deadline or renewal date?",
    ],
    defaultActions: [
      "Pull up the deal and associated line items in HubSpot",
      "Verify pricing and contract terms",
      "Escalate to Finance or Legal if outside Sales Ops scope",
    ],
  },
];

/**
 * Score how well a message matches each category based on keyword overlap.
 */
export function classifyMessage(
  message: string
): { category: CategoryDefinition; score: number }[] {
  const lower = message.toLowerCase();
  const scored = TRIAGE_CATEGORIES.map((cat) => {
    const score = cat.keywords.reduce((acc, kw) => {
      return acc + (lower.includes(kw) ? 1 : 0);
    }, 0);
    return { category: cat, score };
  });

  return scored.sort((a, b) => b.score - a.score);
}
