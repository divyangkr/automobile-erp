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

## Variables

| Variable | Needed | Value |
| --- | --- | --- |
| `AUTH_TOKEN_SECRET` | Yes | Any long random text (32+ characters). Without it everyone is signed out on each restart |
| `OPENAI_API_KEY` | For the AI assistants | Your OpenAI key. Anyone with the link can use the chat, which uses your credit |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` | For WhatsApp | As in `apps/api/.env` |
| `TWILIO_WEBHOOK_URL` | For WhatsApp | `https://<your domain>/api/whatsapp/webhook`; also set it in the Twilio sandbox settings |
| `AUTH_DEMO_LOGIN` | No | `true` by default here, so visitors can sign in as the sample users |

Railway sets `PORT` and, with a volume, `RAILWAY_VOLUME_MOUNT_PATH` itself. Keys go only in Railway's Variables tab,
never in the code.

## Resetting the data

Delete the files in the volume (or remove and re-add the volume) and redeploy: the API starts again from the sample
data in `mock-data/`.

## Trying the same setup locally

`node scripts/railway.mjs build`, then `PORT=3000 node scripts/railway.mjs start`. Set `INTERNAL_API_PORT` for both if
port 4000 is already taken by the development API.
