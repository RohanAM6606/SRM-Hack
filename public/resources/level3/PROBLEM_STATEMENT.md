# Level 3 — Transaction Insights JSON

Analyze the supplied Level 1 customer and transaction CSV files. Produce a JSON report for the default spend threshold of 10,000.

Rules:
- Count only `COMPLETED` transactions.
- Include customers whose completed transaction total is at least 10,000.
- Return `customerId`, `totalTransactionValue`, and `completedTransactionCount`.
- Sort by total descending, then customer ID ascending.
- The top-level response must contain `results` and `meta`.
- `meta` must contain `minTotal` and `resultCount`.
- Do not include personal details such as customer names or city.

Submit one `.json` file through the participant dashboard. This local MVP performs exact deterministic comparison for this configured Level 3 fixture. The organizer-only expected output is stored outside the public directory.
