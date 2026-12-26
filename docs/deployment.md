# Deploying on Railway

One Railway service runs everything. The web app serves the pages on Railway's public address and passes `/api` on
to the API, which listens only inside the same machine. `railway.json` sets the build and start commands
(`scripts/railway.mjs`) and the health check (`/api/health`).

## Steps

1. On [railway.com](https://railway.com), choose **New project → Deploy from GitHub repo**, and pick `automobile-erp`.
2. **Variables** tab: add the variables below.
3. **Settings → Networking → Generate domain** for a public address (`https://….up.railway.app`).
4. **Add a volume** to the service, mounted at `/data`. Without one, changes (new leads, payments) reset to the sample
   data on every deploy. With one, they stay.

Each push to GitHub redeploys automatically.

## PostgreSQL (recommended)

1. In the project, **Create → Database → PostgreSQL**. Railway runs it as a second service with its own disk.
2. On the database: **Backups** tab → turn on scheduled backups (daily), so a lost or broken database can be restored.
3. On the app service's **Variables**: add `DATABASE_URL` with the value `${{Postgres.DATABASE_URL}}` (a reference, so
   the password never has to be copied), then redeploy.

On its first start with the database, the app creates one table per kind of record and copies each one across from
the JSON files on the `/data` volume (or the sample data, for anything not yet there). Keep the volume: it is the copy
the database was filled from. To go back to the files, remove `DATABASE_URL`; the files then show the data as it was
at the switch, without anything saved since.

## Variables

| Variable | Needed | Value |
| --- | --- | --- |
| `AUTH_TOKEN_SECRET` | Yes | Any long random text (32+ characters). Without it everyone is signed out on each restart |
| `OPENAI_API_KEY` | For the AI assistants | Your OpenAI key. Anyone with the link can use the chat, which uses your credit |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` | For WhatsApp | As in `apps/api/.env` |
| `TWILIO_WEBHOOK_URL` | For WhatsApp | `https://<your domain>/api/whatsapp/webhook`; also set it in the Twilio sandbox settings |
| `DATABASE_URL` | Recommended | `${{Postgres.DATABASE_URL}}` (see PostgreSQL above). Without it, records are JSON files on the volume |
| `AUTH_DEMO_LOGIN` | No | `true` by default here, so visitors can sign in as the sample users |

Railway sets `PORT` and, with a volume, `RAILWAY_VOLUME_MOUNT_PATH` itself. Keys go only in Railway's Variables tab,
never in the code.

## Resetting the data

With PostgreSQL: drop the tables (Railway's database **Data** tab) and redeploy; each is filled again from the files on
the volume, or from the sample data if those are deleted too.

Without it: delete the files in the volume (or remove and re-add the volume) and redeploy: the API starts again from the sample
data in `mock-data/`.

## Trying the same setup locally

`node scripts/railway.mjs build`, then `PORT=3000 node scripts/railway.mjs start`. Set `INTERNAL_API_PORT` for both if
port 4000 is already taken by the development API.
