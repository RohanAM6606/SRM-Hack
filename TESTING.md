# Local acceptance test

1. Install PostgreSQL, create `api_arena`, configure `DATABASE_URL` and `SESSION_SECRET` in `.env`.
2. Run `npm install`, `npm run typecheck`, `npm run build`, then `npm start` (or use `npm run dev`).
3. Open `http://localhost:3000/`; confirm the SRM Hackathon landing page and registration link load.
4. Register a participant account at `/login.html` and confirm it opens `/dashboard.html`.
5. Confirm the five distinct challenge briefs appear and Level 1 is open by default.
6. Submit a Level 1 HTTPS API URL; verify it appears in the participant history and organizer review.
7. Generate an organizer `INSERT` statement using `npm run create-organizer`, execute it manually in pgAdmin/psql, then sign in using the Organizer tab on `/login.html`.
8. Confirm the organizer dashboard displays the live leaderboard, registered teams and submissions; verify each dashboard/API operation appears in `organizer_audit_logs`.
9. Lock the test participant. Confirm their existing session cannot load participant data or submit. Unlock them and verify access returns.
10. Freeze submissions. Confirm the participant dashboard displays the pause notice and a direct submission API request is rejected with HTTP 423. Resume submissions.
11. Unlock Level 3, submit valid and invalid JSON files, and verify deterministic results.
12. Review a submission, publish a score, and verify the leaderboard updates for the participant's team.
13. Restart the server and verify accounts, scores, access settings, freeze state and artifact downloads persist in PostgreSQL.

## Database checks

- Uploaded artifact bytes are in `submissions.artifact_data` (`BYTEA`).
- Passwords use Argon2id hashes; existing scrypt hashes are upgraded to Argon2id at next successful login.
- Account roles are stored in PostgreSQL. Only an active `ORGANIZER` account may access organizer APIs.
- Organizer sessions use HttpOnly, SameSite=Strict cookies (Secure and `__Host-` prefixed in production).
- The database should be backed up before testing participant lock/freeze actions on a live event.

## Safety limitations

- API URL submissions are not contacted.
- SQL and source archives are not executed.
- Do not use a placeholder session secret on a public deployment.
