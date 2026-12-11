# Setup and deployment

## Supabase project

1. Create or select a Supabase project and apply the files in `supabase/migrations/` in order. With the CLI, link the intended project and use `supabase db push --dry-run` to review the pending migrations before running `supabase db push`. The migrations expect Supabase Auth and the `supabase_realtime` publication.
2. Run `supabase/seed.sql` separately if you want to stage the Season 3 draft. A project owner can run the file through the SQL Editor. Repeating the seed skips an existing `season-3` slug. Review the drafted roster and enter the finalized fixtures, pools and scoring rules in the dashboard before publication.
3. In the hosted project's Auth settings, turn off **Allow new users to sign up** and leave email/password sign-in enabled. Set the Site URL to the deployed admin login and allow its exact URL under Redirect URLs. For this repository the expected admin URL is `https://alokdeveloperai.github.io/admin/`. Include the repository path for project Pages deployments. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
4. Use **Authentication → Users → Add user → Send invitation**. Copy the created Auth user's UUID into the following SQL. Authorize the UUID before the recipient opens the invitation. The link opens the admin page to set a password. [Supabase Auth invitations](https://supabase.com/docs/guides/auth/users#inviting-users)

   ```sql
   insert into public.admin_users (user_id)
   values ('AUTH_USER_UUID')
   on conflict (user_id) do update set enabled = true;
   ```

   Revoke tournament access by setting `enabled = false` on the relevant row. Authenticated non-admin accounts can read published data under the same rules as spectators.

## GitHub Pages and local development

1. Set **GitHub Actions** as the GitHub Pages deployment source.
2. Add repository Actions variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Use the HTTPS project origin and its publishable key or legacy anon key. Keep privileged keys and database credentials out of the repository and generated site.
3. The existing Pages workflow stages the browser files and injects the variables into `js/config.js` in the deployment artifact. Run the workflow manually or push to `main`. The deployment uses relative paths, including the admin dashboard and its assets.
4. For local development, temporarily set the two exports in `js/config.js` and serve the repository with `python3 -m http.server 8000`. Open `http://localhost:8000/` or `http://localhost:8000/admin/`. For a local Supabase stack use its local API URL and anon or publishable key. Add the local admin URL to the Auth redirect allowlist if testing invitations.

To run the SQL suite, load the seed and run the test against a dedicated development database with migrations applied.

```sh
psql "$MPL_TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
psql "$MPL_TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tournament.sql
```

The test rolls back its scenarios. Use a fresh disposable database because the scenario expects the season seed in draft form without admin edits.

Once connected, sign in as an authorized admin and verify with a second public browser window that publishing a draft, updating a fixture, confirming a result and applying an adjustment trigger a refresh. The migration adds the seasons table to the Realtime publication and all dashboard mutations advance its revision. The public page also offers manual refresh and polls every 30 seconds while visible. [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
