# LIFE OS

Private, single-owner planning, time tracking, and review for waking sessions. The initial checkout contains the database configuration and engineering checkpoint.

## Local database

Use Supabase CLI 3.5.0 and a Docker-compatible container runtime. From the repository root:

```sh
supabase config validate
supabase start
```

The local API is on port 55421, Postgres is on 55422, and Studio is on 55423. The configuration uses Postgres 17 and disables self-registration and anonymous sign-ins. Use synthetic data for development. Keep hosted configuration changes and credentials separate from local setup.

## Project records

- [Technical checkpoint](docs/technical-checkpoint.md)
- [Permanent Operating Context](https://docs.google.com/document/d/1YTBXjIxFjxtW3gCPOBAoDhGh31YIpKNEXs9xsnIu4sw/edit)
- [Permanent Operating Policy](https://docs.google.com/document/d/1-vXBqdq4eoG7q_Q_bsyCmVrl3yzfDtTYbhDw-6zIIC8/edit)
