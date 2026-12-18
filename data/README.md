`private/level3-expected.json` is the private Level 3 evaluator fixture. It must not be served publicly or included in participant challenge downloads.

Participant accounts, event controls, submission metadata, scores, reviews and uploaded artifact bytes are persisted in PostgreSQL. Configure `DATABASE_URL`; the application creates its schema on startup.
