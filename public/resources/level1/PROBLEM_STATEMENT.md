# Level 1 — Customer Spend Insights API

## Scenario
An online marketplace wants a simple analytics endpoint to identify customers whose completed transactions meet a minimum spend threshold. Your task is to build a REST API using the supplied MySQL data.

## Objective
Implement an API endpoint that returns each customer whose **sum of completed transaction amounts** is greater than or equal to a caller-supplied threshold.

## Provided resources
- MySQL schema and seed data
- CSV exports for inspection
- API contract and public examples

## Required endpoint
`GET /api/v1/customers/top-spenders?minTotal=10000`

### Rules
1. Only transactions with status `COMPLETED` count toward the total.
2. `PENDING` and `FAILED` transactions must not contribute to totals or counts.
3. Include a customer only when their completed transaction total is **greater than or equal to** `minTotal`.
4. `minTotal` is optional and defaults to `10000`.
5. `minTotal` must be a finite number greater than or equal to `0`. If missing, use the default. If invalid or negative, return HTTP `400`.
6. Include customers with no qualifying completed transactions only if the threshold is `0`; their total and count should be `0`.
7. Return `totalTransactionValue` as a JSON number rounded to two decimal places, and `completedTransactionCount` as an integer.
8. Sort results by `totalTransactionValue` descending. Break ties by `customerId` ascending.
9. Do not return email addresses or other unnecessary personal information.
10. The response must follow the exact JSON structure in `API_SPECIFICATION.md`.

## Technical requirements
- Use any backend language/framework that can expose an HTTP REST endpoint.
- Use MySQL as the source database.
- Your API must be reachable over HTTPS for final submission.
- The endpoint must respond within 2 seconds for the supplied dataset under normal conditions.
- Do not hard-code the public sample response; calculate results from the database.
- Your solution should correctly handle empty results, threshold boundaries, and non-completed transactions.

## Submission
Submit:
- Deployed HTTPS base URL
- Confirmation that `GET /api/v1/customers/top-spenders` is implemented
- Optional source-code archive if requested by organizers

## Scoring (100 points)
- Correct totals and status filtering: 35
- Threshold handling and validation: 20
- Correct response shape and data types: 15
- Ordering and tie-breaking: 10
- Edge cases and empty results: 10
- Response time and reliability: 10
