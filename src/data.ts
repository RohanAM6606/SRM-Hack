export interface Level {
  id: number;
  title: string;
  difficulty: string;
  type: "api" | "sql" | "json" | "code" | "integrated";
  description: string;
  briefing: string;
  deliverable: string;
  dataset: string;
  unlockScore: number;
  status: "open" | "locked";
  points: string[];
  endpoints: { method: string; path: string; purpose: string }[];
}

export const levels: Level[] = [
  {
    id: 1, title: "Customer Spend API", difficulty: "Warm-up", type: "api",
    description: "Ship a production-shaped endpoint for customer spending, with precise filters and a stable response contract.",
    briefing: "The growth team needs a ranked list of customers whose completed purchases exceed a configurable threshold. Refunds and pending payments must not inflate totals.",
    deliverable: "A deployed HTTPS REST endpoint returning the documented top-spenders response.",
    dataset: "Customer Spend Insights — MySQL dump + CSV", unlockScore: 70, status: "open",
    points: ["Count completed purchases only; exclude pending and refunded rows", "Validate minTotal and define empty-result behavior", "Return deterministic ranking with the documented fields"],
    endpoints: [{ method: "GET", path: "/api/v1/customers/top-spenders?minTotal=10000", purpose: "Return customers meeting the spend threshold" }]
  },
  {
    id: 2, title: "Revenue Leak Hunt", difficulty: "Intermediate", type: "sql",
    description: "Investigate a messy commerce ledger and explain where revenue is leaking using one auditable SQL report.",
    briefing: "Finance suspects duplicate payment attempts and late refunds are distorting daily revenue. Reconcile orders, payments and refunds without double-counting an order.",
    deliverable: "A .sql file with the final query and short comments describing the reconciliation rules.",
    dataset: "Orders, payment attempts, refunds and store regions", unlockScore: 75, status: "locked",
    points: ["Keep one canonical successful payment per order", "Attribute refunds to the original purchase date and region", "Rank the three largest day-over-day revenue drops with tie handling"],
    endpoints: [{ method: "UPLOAD", path: "revenue-audit.sql", purpose: "Submit the reconciliation and anomaly query" }]
  },
  {
    id: 3, title: "Customer Signal Lab", difficulty: "Analyst", type: "json",
    description: "Turn noisy transaction history into a ranked customer intelligence report that matches a strict JSON contract.",
    briefing: "The retention team needs to identify high-value customers from completed transactions and attach reproducible totals, counts and summary metadata.",
    deliverable: "A JSON report matching the supplied schema and expected ordering rules.",
    dataset: "transactions.csv + customers.csv", unlockScore: 75, status: "locked",
    points: ["Join each transaction to the correct customer", "Exclude failed or reversed transactions and calculate exact totals", "Match the required JSON schema, ordering and metadata"],
    endpoints: [{ method: "UPLOAD", path: "submission.json", purpose: "Submit structured analytics output" }]
  },
  {
    id: 4, title: "Dispatch Window Optimizer", difficulty: "Advanced", type: "code",
    description: "Schedule delivery batches into the fewest dispatch windows while respecting capacity and preserving input order.",
    briefing: "Each parcel has a weight and must stay in the given route order. A dispatch window has a fixed capacity. Find the minimum number of windows and return each parcel's assigned window.",
    deliverable: "A source archive with a README describing the algorithm and its time and space complexity.",
    dataset: "Parcel weights, route order, capacity constraints and edge-case examples", unlockScore: 80, status: "locked",
    points: ["Reject an individual parcel that exceeds capacity", "Preserve route order; never split a parcel", "Handle empty input and large routes within the stated complexity target"],
    endpoints: [{ method: "UPLOAD", path: "dispatch-optimizer.zip", purpose: "Submit source and algorithm notes for review" }]
  },
  {
    id: 5, title: "Black Friday Incident Room", difficulty: "Final boss", type: "integrated",
    description: "Build a resilient incident-response service that reconciles stock, orders and delivery capacity during a flash sale.",
    briefing: "A flash sale has created oversold items, duplicate payment events and a delivery backlog. Deliver one coherent service that reports safe-to-ship orders and flags inventory conflicts.",
    deliverable: "A deployment bundle with the API URL, SQL reconciliation, JSON incident report and a concise runbook.",
    dataset: "Final integrated commerce dataset", unlockScore: 0, status: "locked",
    points: ["Reconcile duplicate events idempotently", "Reserve stock without exceeding available inventory", "Prioritize dispatches under a capacity limit and explain decisions"],
    endpoints: [{ method: "POST", path: "Final submission bundle", purpose: "Submit the API, SQL, JSON and operational runbook" }]
  }
];

export const productDataset = [
  { id: "p-1001", name: "Mechanical Keyboard", category: "accessories", price: 74.5, available: true },
  { id: "p-1002", name: "USB-C Hub", category: "accessories", price: 39.99, available: true },
  { id: "p-1003", name: "Monitor 27-inch", category: "displays", price: 249.0, available: false },
  { id: "p-1004", name: "Webcam HD", category: "accessories", price: 59.0, available: true },
  { id: "p-1005", name: "Laptop Stand", category: "workspace", price: 42.0, available: true },
  { id: "p-1006", name: "Monitor Arm", category: "workspace", price: 89.0, available: false }
];
