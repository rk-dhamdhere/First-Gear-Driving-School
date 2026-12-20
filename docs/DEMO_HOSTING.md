# Free online demo

Made-up data only. Not for real learners: the backend stays in development mode, and free plans
sleep, have small limits and keep no proper backups.

| Part | Host | Set up by |
| :--- | :--- | :--- |
| Website | Vercel | `vercel.json` |
| Backend | Render | `render.yaml` |
| Database | Neon | Steps below |
| Documents | Not included yet | See "Document uploads" |
| n8n | Left out | No messages are sent |

Vercel and Render both deploy from `dev`, so merge the hosting files there first.

## 1. Database (Neon)

1. Create a project in the **Singapore** region.
2. Open **Connect**, turn **Connection pooling** off, and copy the connection string.
3. Change its start from `postgresql://` to `postgresql+psycopg://`. Keep the rest.

## 2. Backend (Render)

1. Choose **New > Blueprint**, pick this repository and the `dev` branch.
2. Enter `DATABASE_URL` (from step 1) and, for now, `CORS_ORIGINS` as `["http://localhost:5173"]`.
3. When it is live, note its address, for example `https://firstgear-api.onrender.com`.
4. Copy `JWT_SECRET` from the service's **Environment** page. You need it in step 3.

## 3. Tables and demo data (your computer)

Create `.env.demo` in the project folder. Git ignores it. Never share or commit it.
Write the values without quotes:

```
DATABASE_URL=postgresql+psycopg://...
JWT_SECRET=...
N8N_WEBHOOK_SECRET=not-used-by-these-commands-000000000
N8N_SERVICE_API_KEY=not-used-by-these-commands-000000000
```

Then run these one at a time, with Docker running:

```powershell
docker build -t firstgear-backend ./backend
```

```powershell
docker run --rm --env-file .env.demo firstgear-backend alembic upgrade head
```

```powershell
docker run --rm --env-file .env.demo firstgear-backend python -m app.db.demo
```

## 4. Website (Vercel)

1. Import the repository. Leave the detected settings (Vite) as they are.
2. Add the environment variable `VITE_API_BASE_URL` with the Render address, without a `/` at the end.
3. In the project settings, set the production branch to `dev`, then redeploy.
4. In Render, change `CORS_ORIGINS` to the website's address, with the brackets and quotes and
   without a `/` at the end: `["https://your-site.vercel.app"]`

`VITE_API_BASE_URL` is built into the site, so redeploy after changing it.

## On the day of the demo

Demo lessons belong to the day the data was loaded, so reload it shortly before. The first command
**deletes everything** in the database that `.env.demo` points to:

```powershell
docker run --rm --env-file .env.demo firstgear-backend alembic downgrade base
```

```powershell
docker run --rm --env-file .env.demo firstgear-backend alembic upgrade head
```

```powershell
docker run --rm --env-file .env.demo firstgear-backend python -m app.db.demo
```

Open the website a few minutes early. Render sleeps after 15 minutes without visitors and takes about
a minute to wake.

To sign in, request a code on the website, then read it here. Phone numbers are in
[FRONTEND.md](FRONTEND.md#sign-in).

```powershell
docker run --rm --env-file .env.demo firstgear-backend python -m app.services.auth +910000000102
```

For moving cars on the owner's live map, leave this running (Ctrl+C stops it):

```powershell
docker run --rm -it --env-file .env.demo firstgear-backend python -m app.simulate_gps
```

## Document uploads

Uploading a document fails until storage is added. Everything else works without it. The backend
needs a private S3-compatible bucket that accepts browser uploads from the website and the
`If-None-Match: *` header. Set `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY` and
`S3_SECRET_KEY` in Render, then test one upload. No provider has been tested yet.
