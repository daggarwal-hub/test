import axios, { AxiosInstance } from "axios";

export interface HubSpotContact {
  id: string;
  properties: {
    email?: string;
    firstname?: string;
    lastname?: string;
    company?: string;
    phone?: string;
    lifecyclestage?: string;
    hs_lead_status?: string;
    [key: string]: string | undefined;
  };
}

export interface HubSpotDeal {
  id: string;
  properties: {
    dealname?: string;
    dealstage?: string;
    amount?: string;
    closedate?: string;
    pipeline?: string;
    hs_lastmodifieddate?: string;
    hubspot_owner_id?: string;
    [key: string]: string | undefined;
  };
}

export interface HubSpotCompany {
  id: string;
  properties: {
    name?: string;
    domain?: string;
    industry?: string;
    numberofemployees?: string;
    annualrevenue?: string;
    lifecyclestage?: string;
    [key: string]: string | undefined;
  };
}

export interface HubSpotTicket {
  id: string;
  properties: {
    subject?: string;
    content?: string;
    hs_pipeline_stage?: string;
    hs_ticket_priority?: string;
    createdate?: string;
    [key: string]: string | undefined;
  };
}

export class HubSpotClient {
  private http: AxiosInstance;

  constructor(accessToken: string) {
    this.http = axios.create({
      baseURL: "https://api.hubapi.com",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    });
  }

  /** Search contacts by email address */
  async searchContactsByEmail(email: string): Promise<HubSpotContact[]> {
    const resp = await this.http.post("/crm/v3/objects/contacts/search", {
      filterGroups: [
        {
          filters: [
            { propertyName: "email", operator: "EQ", value: email },
          ],
        },
      ],
      properties: [
        "email",
        "firstname",
        "lastname",
        "company",
        "phone",
        "lifecyclestage",
        "hs_lead_status",
      ],
    });
    return resp.data.results ?? [];
  }

  /** Search contacts by name (first or last) */
  async searchContactsByName(name: string): Promise<HubSpotContact[]> {
    const resp = await this.http.post("/crm/v3/objects/contacts/search", {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "firstname",
              operator: "CONTAINS_TOKEN",
              value: name,
            },
          ],
        },
        {
          filters: [
            {
              propertyName: "lastname",
              operator: "CONTAINS_TOKEN",
              value: name,
            },
          ],
        },
      ],
      properties: [
        "email",
        "firstname",
        "lastname",
        "company",
        "phone",
        "lifecyclestage",
        "hs_lead_status",
      ],
      limit: 10,
    });
    return resp.data.results ?? [];
  }

  /** Search deals by name */
  async searchDeals(query: string): Promise<HubSpotDeal[]> {
    const resp = await this.http.post("/crm/v3/objects/deals/search", {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "dealname",
              operator: "CONTAINS_TOKEN",
              value: query,
            },
          ],
        },
      ],
      properties: [
        "dealname",
        "dealstage",
        "amount",
        "closedate",
        "pipeline",
        "hs_lastmodifieddate",
        "hubspot_owner_id",
      ],
      limit: 10,
    });
    return resp.data.results ?? [];
  }

  /** Get deals associated with a contact */
  async getDealsForContact(contactId: string): Promise<HubSpotDeal[]> {
    const assocResp = await this.http.get(
      `/crm/v3/objects/contacts/${contactId}/associations/deals`
    );
    const associations: { id: string }[] = assocResp.data.results ?? [];
    if (associations.length === 0) return [];

    const deals: HubSpotDeal[] = [];
    for (const assoc of associations) {
      const deal = await this.getDeal(assoc.id);
      if (deal) deals.push(deal);
    }
    return deals;
  }

  /** Get a single deal by ID */
  async getDeal(dealId: string): Promise<HubSpotDeal | null> {
    try {
      const resp = await this.http.get(`/crm/v3/objects/deals/${dealId}`, {
        params: {
          properties:
            "dealname,dealstage,amount,closedate,pipeline,hs_lastmodifieddate,hubspot_owner_id",
        },
      });
      return resp.data;
    } catch {
      return null;
    }
  }

  /** Search companies by name or domain */
  async searchCompanies(query: string): Promise<HubSpotCompany[]> {
    const resp = await this.http.post("/crm/v3/objects/companies/search", {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "name",
              operator: "CONTAINS_TOKEN",
              value: query,
            },
          ],
        },
        {
          filters: [
            {
              propertyName: "domain",
              operator: "CONTAINS_TOKEN",
              value: query,
            },
          ],
        },
      ],
      properties: [
        "name",
        "domain",
        "industry",
        "numberofemployees",
        "annualrevenue",
        "lifecyclestage",
      ],
      limit: 10,
    });
    return resp.data.results ?? [];
  }

  /** Get recent tickets (open issues) */
  async getRecentTickets(limit = 10): Promise<HubSpotTicket[]> {
    const resp = await this.http.post("/crm/v3/objects/tickets/search", {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "hs_pipeline_stage",
              operator: "NEQ",
              value: "4", // not closed
            },
          ],
        },
      ],
      sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
      properties: [
        "subject",
        "content",
        "hs_pipeline_stage",
        "hs_ticket_priority",
        "createdate",
      ],
      limit,
    });
    return resp.data.results ?? [];
  }

  /** Search tickets by keyword */
  async searchTickets(query: string): Promise<HubSpotTicket[]> {
    const resp = await this.http.post("/crm/v3/objects/tickets/search", {
      filterGroups: [
        {
          filters: [
            {
              propertyName: "subject",
              operator: "CONTAINS_TOKEN",
              value: query,
            },
          ],
        },
      ],
      properties: [
        "subject",
        "content",
        "hs_pipeline_stage",
        "hs_ticket_priority",
        "createdate",
      ],
      limit: 10,
    });
    return resp.data.results ?? [];
  }

  /** Get a contact by ID */
  async getContact(contactId: string): Promise<HubSpotContact | null> {
    try {
      const resp = await this.http.get(
        `/crm/v3/objects/contacts/${contactId}`,
        {
          params: {
            properties:
              "email,firstname,lastname,company,phone,lifecyclestage,hs_lead_status",
          },
        }
      );
      return resp.data;
    } catch {
      return null;
    }
  }

  /** Get company by ID */
  async getCompany(companyId: string): Promise<HubSpotCompany | null> {
    try {
      const resp = await this.http.get(
        `/crm/v3/objects/companies/${companyId}`,
        {
          params: {
            properties:
              "name,domain,industry,numberofemployees,annualrevenue,lifecyclestage",
          },
        }
      );
      return resp.data;
    } catch {
      return null;
    }
  }
}
