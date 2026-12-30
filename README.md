# Little Mama | Pizza, Pasta & More

Little Mama's Fès ordering site.

## Run locally

Requires Node.js 22 or later.

```powershell
node local-server.cjs
```

Open http://127.0.0.1:4173.

## Deploy with Vercel + Supabase

1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
2. Set these Vercel project environment variables for Production (and Preview if desired):
   - `SUPABASE_URL`: project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: server-only service role key; never put this in browser code
   - `ADMIN_ACCESS_CODE`: a long private team access code
3. Import this GitHub repository in Vercel and deploy. The site uses Vercel Functions at `/api/*`.
4. Add Little Mama Fès' verified menu and prices in the operations dashboard after signing in.

The Supabase schema denies direct browser access to its tables. Vercel Functions use the service role key on the server. The admin session is a signed, HTTP-only cookie. The current menu content is still demo data until the Fès menu is supplied.
