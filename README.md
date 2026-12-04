# LIFE OS

Private, single-owner planning, time tracking, and review for waking sessions. Today records activity and waking sessions. Timeline handles corrections and observed sleep. Projects includes the delegation queue and manual AI usage. Review provides weekly totals and an owner-only JSON export.

## Local database

Use Node 22, Supabase CLI 3.5.0 and a Docker-compatible container runtime. From the repository root:

```sh
supabase config validate
supabase start
supabase db push
npm ci
npm run dev
```

The local API is on port 55421, Postgres is on 55422, Studio is on 55423, and the app binds to `127.0.0.1:3000`. For a local Supabase stack, copy `.env.example` to `.env.local` and fill in the local API URL and publishable key. The configuration uses Postgres 17 and disables self-registration and anonymous sign-ins. Use synthetic users and records for development.

The app accepts `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Keep admin credentials, database passwords, and service-role keys out of the app environment and Git.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:browser
```

The test database is an isolated Postgres 17 instance. The browser smoke test uses installed Chrome and a test-only, loopback Auth/Data API fixture backed by that database. It creates fresh synthetic data on each run and does not contact hosted Supabase. The smoke fixture does not replace verification against real Supabase Auth, the hosted Data API, or an owner device.

## Owner enrollment and recovery

In the dedicated LIFE OS project, disable public sign-ups and anonymous sign-in before enrollment. In Authentication → Users, the operator creates one confirmed user while the owner chooses their password in the dashboard. Use the confirmed user's Auth UUID in the following SQL through an authorized database administration session. The database allows one enrolled owner.

```sql
insert into public.profiles (owner_id) values ('<verified-auth-user-uuid>');
```

Keep an encrypted logical backup of the application tables through the Supabase database tools. The Review JSON export is the portable application data and excludes Auth tokens and mutation receipts. Before restoring, apply the same migrations in an isolated project, configure Auth, and enroll its owner. Map the prior owner UUID to the new Auth UUID across the application tables and preserve the record IDs and relationships. Compare export totals and verify anonymous and non-owner denial before using the restore. For password recovery, use the owner's authorized Supabase dashboard account and update the same Auth user so records keep their owner UUID.

For an app rollback, restore the last verified application revision or deployment. Database changes should move forward with an additive fix. Use an operator-approved recovery plan if a restore is needed.

## Project records

- [Technical checkpoint](docs/technical-checkpoint.md)
- [Permanent Operating Context](https://docs.google.com/document/d/1YTBXjIxFjxtW3gCPOBAoDhGh31YIpKNEXs9xsnIu4sw/edit)
- [Permanent Operating Policy](https://docs.google.com/document/d/1-vXBqdq4eoG7q_Q_bsyCmVrl3yzfDtTYbhDw-6zIIC8/edit)
