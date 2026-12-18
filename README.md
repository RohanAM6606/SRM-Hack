# SRM HACKATHON EVENT MANAGEMENT PLATFORM


**Backend:** Node.js, Express, TypeScript  
**Database:** PostgreSQL  
**Deployment:** Vercel + Supabase PostgreSQL

---



## 2. Project Overview
A team competition platform designed to manage hackathon participants, challenge levels, submissions, organizer operations and leaderboard tracking.

The platform provides:

- Participant registration and authentication.
- Individual participant accounts associated with team names.
- Five distinct challenge tracks.
- Submission of HTTPS API URLs and supporting files.
- Participant dashboard and submission history.
- Live leaderboard.
- Organizer dashboard.
- Participant account management.
- Submission review and scoring.
- Challenge-level controls.
- Submission freeze and resume controls.
- PostgreSQL-based persistent storage.

The platform uses a centralized backend and database to maintain participant information, competition settings and submission records.

---

## 3. Technology Stack

| Component | Technology |
|---|---|
| Backend runtime | Node.js 20+ |
| Backend framework | Express |
| Language | TypeScript |
| Database | PostgreSQL 14+ |
| Database hosting | Supabase PostgreSQL |
| Application hosting | Vercel |
| Authentication | Session-based authentication |
| Password hashing | Argon2id |
| Frontend | HTML, CSS, JavaScript |
| Development environment | npm |
| Containerization | Docker Compose |

---

## 4. Platform Architecture

The application consists of three primary components.

### 4.1 Participant Interface

The participant-facing interface handles:

- Registration and login.
- Participant authentication.
- Dashboard access.
- Challenge information.
- Submission uploads.
- Submission history.
- Leaderboard visibility.

### 4.2 Backend API

The Express backend handles:

- Authentication and session management.
- Participant account creation.
- Submission processing.
- File handling.
- Challenge-level information.
- Leaderboard calculations.
- Organizer authorization.
- Competition configuration.
- Database operations.

### 4.3 PostgreSQL Database

PostgreSQL maintains:

- Participant accounts.
- Participant status.
- Submission records.
- Uploaded artifact data.
- Evaluation results.
- Organizer notes.
- Challenge unlock status.
- Competition freeze settings.
- Organizer audit logs.

---

## 5. Participant Functionality

### 5.1 Registration and Login

Participants can register through the SRM Hackathon landing page.

Registration creates an individual participant account associated with a team name.

Authentication supports participant and provisioned organizer accounts.

Important security restrictions:

- Participant registration always creates a `PARTICIPANT` role.
- Organizer privileges cannot be assigned through registration requests.
- Locked participants cannot sign in or submit.
- Passwords are stored using secure password hashing.

### 5.2 Participant Dashboard

The participant dashboard provides:

- Team information.
- Competition activity.
- Submission history.
- Leaderboard position.
- Available challenge information.

### 5.3 Challenge Tracks

The platform includes five distinct challenge tracks:

1. Customer API.
2. SQL Revenue Investigation.
3. JSON Intelligence.
4. Dispatch Optimization.
5. Integrated Incident-Response Final.

### 5.4 Submission System

Participants can submit:

- HTTPS API URLs.
- JSON files.
- SQL files.
- Source-code archives.

Submissions are associated with the authenticated participant account.

Submission intake is blocked when the organizer freezes submissions.

---

## 6. Submission Evaluation

The current implementation supports submission storage and limited deterministic evaluation.

| Submission type | Current functionality |
|---|---|
| HTTPS API URL | HTTPS format validation; endpoint is not contacted |
| JSON | Level 3 deterministic comparison against a private expected-output fixture |
| SQL | Stored for organizer review; not executed |
| C++ source (.cpp) | Queued in PostgreSQL, compiled with g++, run against organizer test cases, and retained for approval |

### Evaluation limitations

API Arena is a competition management MVP, not a fully automated execution-based judging system.

The following capabilities are not implemented:

- Live API endpoint testing.
- Automated SQL execution.
- Source-code archive execution.
- Isolated participant execution environments.

The Level 3 JSON evaluator compares submissions against a private expected-output fixture.

The expected JSON answer is maintained at:

`data/private/level3-expected.json`

It must never be exposed through public static hosting.

---

## 7. Organizer Console

The organizer dashboard is available at:

`/admin.html`

Organizer accounts must be provisioned manually in PostgreSQL with the `ORGANIZER` role.

### 7.1 Organizer Capabilities

The organizer console supports:

- Live leaderboard monitoring.
- Participant search.
- Participant lock and unlock.
- Submission review.
- Submission status updates.
- Score assignment.
- Organizer notes.
- Artifact downloads.
- Challenge-level unlocking.
- Submission freeze and resume.

### 7.2 Participant Management

Organizers can change participant status:

- `active`: Participant can access the platform.
- `locked`: Participant cannot sign in or submit.

### 7.3 Submission Management

Organizers can:

- View participant submissions.
- Review uploaded artifacts.
- Download stored files.
- Update evaluation status.
- Assign scores.
- Add internal review notes.

### 7.4 Competition Controls

Organizers can:

- Freeze submissions.
- Resume submissions.
- Unlock challenge levels.

The submission freeze state is maintained in PostgreSQL.

### 7.5 Organizer Security

Organizer access requires:

- An active PostgreSQL account.
- The `ORGANIZER` role.
- Valid authentication.
- A secure session cookie.

Organizer API requests are rate limited and recorded in `organizer_audit_logs`.

Organizer roles are verified against PostgreSQL on protected requests.

---

## 8. Database and Persistence

PostgreSQL is the primary persistent storage layer.

### 8.1 Main Database Tables

| Table | Purpose |
|---|---|
| `participants` | Participant accounts, roles and account status |
| `submissions` | Submission records, scores, notes and uploaded artifacts |
| `arena_settings` | Competition configuration |
| `event_controls` | Challenge unlock and submission freeze controls |
| `organizer_audit_logs` | Organizer activity and API audit records |

### 8.2 Uploaded File Storage

Uploaded artifact contents are stored directly in PostgreSQL.

Storage column:

`submissions.artifact_data`

Data type:

`BYTEA`

Uploaded files are not dependent on the local `uploads/` directory for persistent storage.

Existing JSON files under `data/` are not automatically imported into PostgreSQL.

### 8.3 Database Initialization

The application creates and updates its PostgreSQL schema during startup.

The database must be accessible through `DATABASE_URL` before the application can start successfully.

---

## 9. Project Requirements

Install the following:

- Node.js 20 or later.
- npm.
- PostgreSQL 14 or later.

For local development, PostgreSQL must be running before starting the application.

---

## 10. Local Development Setup

### Step 1: Create the Database

Create a PostgreSQL database named:

`api_arena`

Using pgAdmin or PowerShell:

```powershell
createdb -U postgres api_arena
```

### Step 2: Configure Environment Variables

Copy the example environment file:

```powershell
Copy-Item .env.example .env
```

Configure the following:

```env
DATABASE_URL=your_postgresql_connection_string
SESSION_SECRET=your_random_secret_of_at_least_32_characters
```

Keep all credentials private.

### Step 3: Install Dependencies

```bash
npm install
```

### Step 4: Start the Application

```bash
npm run dev
```

The application initializes or updates its database schema during startup.

It will not start if PostgreSQL cannot be reached through the configured database connection.

### Step 5: Access the Application

| Interface | Local URL |
|---|---|
| Landing page | http://localhost:3000 |
| Participant login | http://localhost:3000/login.html |
| Participant dashboard | http://localhost:3000/dashboard.html |
| Organizer dashboard | http://localhost:3000/admin.html |

---

## 11. Organizer Account Provisioning

Organizer accounts are created separately and cannot be generated through participant registration.

### Step 1

Install dependencies and initialize the application database.

### Step 2

Run:

```bash
npm run create-organizer
```

Enter the organizer account details in the interactive terminal.

The password prompt does not display the entered password.

### Step 3

Copy the generated SQL `INSERT` statement.

Execute it using:

- pgAdmin Query Tool, or
- `psql`.

Ensure the query is executed against the correct API Arena database.

### Step 4

Open:

`/login.html`

Select the Organizer tab and authenticate using the provisioned account.

### Organizer Password Reset

Run:

```bash
npm run reset-organizer-password
```

Enter the organizer email and new password.

This command updates an existing organizer account and refuses to update participant accounts.

**Security:** Never share generated SQL statements or password hashes.

---

## 12. Vercel Deployment with Supabase PostgreSQL

Vercel hosts the application frontend and API function. PostgreSQL is hosted separately using Supabase.

Vercel does not provide persistent PostgreSQL storage or persistent function filesystem storage.

### Step 1: Create a Supabase Project

Create a Supabase project and configure its PostgreSQL database.

Keep the database password private.

### Step 2: Migrate Existing Data (If Required)

If local PostgreSQL data must be retained:

1. Back up the local database.
2. Restore the backup into Supabase.
3. Verify the restored tables and records.
4. Configure the application to use the new database.

Use pgAdmin Backup/Restore or:

```bash
pg_dump
pg_restore
```

For database restoration, use the Supabase direct connection or session pooler rather than the transaction pooler.

Do not commit database credentials or backups to source control.

### Step 3: Import the Project into Vercel

Import the project repository into Vercel.

Configure:

| Setting | Value |
|---|---|
| Root Directory | `api-arena` |
| Framework Preset | Node.js / Other |
| Output Directory | Leave unset |

The project root must point to the folder containing `package.json`.

The Vercel configuration serves:

- `public/` as the static frontend.
- `api/` as the serverless API function.

### Step 4: Configure Environment Variables

Add the following environment variables in Vercel Project Settings.

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase pooled PostgreSQL connection string |
| `PGSSL` | `true` |
| `PG_POOL_SIZE` | `2` |
| `SESSION_SECRET` | Private random secret, minimum 32 characters |
| `CORS_ORIGIN` | Full deployed application origin |

Example:

```env
DATABASE_URL=your_supabase_pooled_connection_string
PGSSL=true
PG_POOL_SIZE=2
SESSION_SECRET=your_private_random_secret
CORS_ORIGIN=https://your-project.vercel.app
```

If a custom domain is configured, include its full origin in `CORS_ORIGIN` as well.

The transaction pooler is suitable for the application's serverless runtime.

### Step 5: Deploy

After configuring environment variables, redeploy the application.

The first API request initializes the application tables.

### Step 6: Verify Deployment

Open:

```text
https://your-project.vercel.app/api/v1/health
```

Verify that the health endpoint responds successfully.

Then:

1. Register a test participant.
2. Verify participant registration.
3. Confirm the participant record in Supabase's `participants` table.
4. Test participant authentication.
5. Verify dashboard access.
6. Test submission intake.
7. Verify organizer authentication separately.

### Step 7: Provision the Production Organizer

Run the organizer creation command locally with `DATABASE_URL` temporarily configured to the Supabase database.

```bash
npm run create-organizer
```

Execute the generated SQL in Supabase SQL Editor.

Then authenticate at:

```text
https://your-project.vercel.app/login.html?mode=organizer
```

Never expose database credentials in frontend code or Vercel build logs.

### Deployment Notes

- Configure Production and Preview environment variables deliberately.
- Local PostgreSQL data remains on the local machine until explicitly backed up and restored.
- Do not assume a deployment automatically migrates local database records.
- Verify database connectivity after deployment.

---

## 13. Docker Compose

The project also supports Docker Compose.

Configure:

```env
POSTGRES_PASSWORD=your_database_password
SESSION_SECRET=your_random_secret
```

Start the application using:

```bash
docker compose up --build
```

Ensure that the required environment variables are configured before starting the containers.

---

## 14. API Documentation

Base API prefix:

`/api/v1`

### 14.1 General Endpoints

| Method | Endpoint | Function |
|---|---|---|
| GET | `/health` | Application health check |
| GET | `/events/current` | Current event information and public freeze state |
| GET | `/levels` | Challenge levels and lock state |
| GET | `/leaderboard` | Calculated live leaderboard |
| POST | `/auth/register` | Participant registration |
| POST | `/auth/login` | Participant or organizer login |
| GET | `/submissions` | Signed-in participant's submission history |
| POST | `/submissions` | Submit API URL or artifact |

Full endpoint examples:

```text
GET  /api/v1/health
GET  /api/v1/events/current
GET  /api/v1/levels
GET  /api/v1/leaderboard

POST /api/v1/auth/register
POST /api/v1/auth/login

GET  /api/v1/submissions
POST /api/v1/submissions
```

### 14.2 Organizer Endpoints

All organizer endpoints require an authenticated organizer account.

| Method | Endpoint | Function |
|---|---|---|
| GET | `/api/v1/admin/overview` | Organizer dashboard overview |
| GET | `/api/v1/admin/participants` | Participant listing |
| PATCH | `/api/v1/admin/participants/:id` | Update participant status |
| GET | `/api/v1/admin/event-controls` | View event controls |
| PATCH | `/api/v1/admin/event-controls` | Update submission freeze state |
| GET | `/api/v1/admin/submissions` | View submissions |
| GET | `/api/v1/admin/submissions/:id/artifact` | Download submission artifact |
| PATCH | `/api/v1/admin/submissions/:id` | Update submission evaluation |
| POST | `/api/v1/admin/levels/:id/unlock` | Unlock a challenge level |

### 14.3 Organizer API Examples

**Lock a participant**

```json
{
  "status": "locked"
}
```

**Unlock a participant**

```json
{
  "status": "active"
}
```

**Freeze submissions**

```json
{
  "submissionsFrozen": true
}
```

**Resume submissions**

```json
{
  "submissionsFrozen": false
}
```

**Update submission evaluation**

```json
{
  "status": "evaluated",
  "score": 90,
  "adminNote": "Reviewed"
}
```

**Unlock a challenge level**

```json
{
  "unlocked": true
}
```

---

## 15. Organizer Audit Logs

Organizer API requests are rate limited and recorded in:

`organizer_audit_logs`

The log records include:

- Creation timestamp.
- Organizer account ID.
- Action performed.
- Resource accessed.
- Request IP.
- Response status.

To inspect recent activity:

```sql
SELECT
    created_at,
    actor_id,
    action,
    resource,
    client_ip,
    response_status
FROM public.organizer_audit_logs
ORDER BY created_at DESC
LIMIT 100;
```

These records help monitor organizer activity and administrative operations.

---

## 16. Challenge Resources

Public participant resources are served under:

`/resources/`

### Level 1 Resources

```text
/resources/level1/PROBLEM_STATEMENT.md
/resources/level1/schema.sql
/resources/level1/seed-data.sql
/resources/level1/customers.csv
/resources/level1/transactions.csv
/resources/level1/API_SPECIFICATION.md
```

### Level 3 Resources

```text
/resources/level3/PROBLEM_STATEMENT.md
/resources/level3/schema.json
/resources/level3/sample-submission.json
```

### Private Evaluation Data

```text
data/private/level3-expected.json
```

The private expected-output fixture must never be exposed through Express static hosting.

Do not place private test data or expected answers inside `public/`.

---

## 17. Build and Type Checking

Run the following commands to verify the project.

### Type Checking

```bash
npm run typecheck
```

### Production Build

```bash
npm run build
```

### Start Production Application Locally

```bash
npm start
```

Resolve build or type-checking errors before deploying.

---

## 18. Security and Operational Considerations

The following restrictions are part of the current implementation.

### Authentication

- Participant registration cannot assign organizer privileges.
- Organizer privileges are assigned through database provisioning.
- Organizer roles are verified against PostgreSQL.
- Locked accounts cannot access participant functionality.
- Passwords use Argon2id hashing.

### Database

- Keep database credentials private.
- Use secure database connections.
- Configure backups and retention.
- Monitor database storage.
- Never expose private evaluation fixtures.

### File Storage

Uploaded artifacts are stored in PostgreSQL's `BYTEA` column.

Monitor database size because uploaded files can increase storage consumption quickly.

### Organizer APIs

- Organizer endpoints require authorization.
- Organizer requests are rate limited.
- Organizer activity is recorded in audit logs.

### API and Code Execution

Do not execute untrusted participant submissions directly inside the application.

If automated evaluation is introduced in the future, it requires a separate isolated evaluation system.

---

## 19. Current Implementation Limitations

EVAL ENGINE [TSH] is a runnable competition management MVP.

The following features are not currently implemented:

| Feature | Status |
|---|---|
| Participant registration | Implemented |
| Participant authentication | Implemented |
| Organizer authentication | Implemented |
| Participant dashboard | Implemented |
| Submission intake | Implemented |
| Submission history | Implemented |
| Leaderboard | Implemented |
| Organizer console | Implemented |
| Participant lock/unlock | Implemented |
| Submission freeze/resume | Implemented |
| Challenge-level controls | Implemented |
| Submission review and scoring | Implemented |
| Level 3 JSON comparison | Implemented |
| API endpoint execution | Not implemented |
| SQL execution | Not implemented |
| Source-code archive execution | Not implemented |
| Team invitation and approval | Not implemented |
| Organizer multi-factor authentication | Not implemented |
| Queue-backed isolated evaluation | Not implemented |

### Future Technical Requirements

Before enabling automated API evaluation:

- Separate evaluator service.
- SSRF-resistant egress controls.
- DNS and IP revalidation.
- Redirect restrictions.
- Private-network blocking.
- Execution timeouts.
- Response-size limits.

Before enabling SQL execution:

- Disposable isolated MySQL instances.
- Restricted database permissions.
- Resource limits.

Before enabling source-code execution:

- Isolated execution sandbox.
- Network disabled by default.
- CPU, memory and execution-time limits.
- Filesystem isolation.

These are future requirements, not claims about existing functionality.

---

## 20. Production Maintenance

Recommended maintenance responsibilities:

1. Monitor PostgreSQL database size.
2. Maintain regular database backups.
3. Verify database connectivity.
4. Keep environment variables secure.
5. Monitor Vercel deployment logs.
6. Verify participant and organizer authentication.
7. Review organizer audit logs.
8. Keep private evaluation data outside public directories.
9. Test submission intake before competition operations.
10. Verify freeze and unlock controls before the event.

---

## 21. Project Responsibility

**Developer:** Rohan A M  
**FOR:** TEAM SRM HACKATHON  
**Responsibility:** Design, development, deployment and maintenance.

All documentation and operational instructions are limited to this project and its actual implementation.

---

**SRM HACKATHON  2026**

*Built and maintained exclusively by Rohan A M.*

*Restricted to authorized SRM Hackathon use. Reuse or redistribution without explicit authorization is prohibited.*
