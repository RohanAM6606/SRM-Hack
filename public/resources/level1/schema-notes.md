# Schema notes
- `customers.customer_id` uniquely identifies a customer.
- `transactions.transaction_id` uniquely identifies a transaction.
- `transactions.customer_id` references `customers.customer_id`.
- `amount` is stored as `DECIMAL(12,2)` to avoid floating-point storage in MySQL.
- Only `COMPLETED` transactions count for the challenge.
- The supplied CSV files are convenient views of the same starter records. `schema.sql` + `seed-data.sql` are the authoritative database setup.
