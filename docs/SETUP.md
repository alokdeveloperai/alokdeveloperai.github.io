# Setup and deployment

## Local preview

1. Run `npx supabase start` from the repository. The local stack applies `supabase/migrations/`. Run `npx supabase status` to find the local API URL, database URL, Studio URL and publishable or anon key.
2. In local Studio, create an email/password user and confirm the email. Run the SQL below in Studio's SQL Editor with that user's UUID to grant organizer access.
3. Set `MPL_DB_URL` to the local database URL and `MPL_ADMIN_ID` to the authorized user's UUID in your shell. Seed the draft and import its published schedule.

   ```sh
   psql "$MPL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
   psql "$MPL_DB_URL" -v ON_ERROR_STOP=1 \
     -v actor_id="$MPL_ADMIN_ID" \
     -v fixture_data="$(cat supabase/season3-fixtures.json)" \
     -f supabase/import-season3-schedule.sql
   ```

4. Set the two exports in `js/config.js` locally using the local API URL and its publishable or legacy anon key. Serve the repository with `python3 -m http.server 8800 --bind 127.0.0.1`, open `http://127.0.0.1:8800/admin/`, and sign in. Open **More tools → Season settings** and publish Season 3 if you want to test public updates from the admin console.

## Hosted project

1. Sign in and link the intended Supabase project. Preview pending migrations with `npx supabase db push --dry-run --remote`, then apply them with `npx supabase db push --remote`. The migrations expect Supabase Auth and the `supabase_realtime` publication. [Supabase CLI migration workflow](https://supabase.com/docs/guides/local-development/cli-workflows)
2. In the hosted project's Auth settings, turn off **Allow new users to sign up**, keep email/password sign-in enabled, and add the exact deployed `/admin/` URL to Redirect URLs. Set that URL as the Auth Site URL if invite or recovery emails should land on the admin page. [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration)
3. Use **Authentication → Users** to invite the organizer or create their account directly. Authorize the account UUID using the SQL below. [Supabase invitations](https://supabase.com/docs/guides/auth/users#inviting-users)

   ```sql
   insert into public.admin_users (user_id)
   values ('AUTH_USER_UUID')
   on conflict (user_id) do update set enabled = true;
   ```

   Revoke organizer access by setting `enabled = false` on that row.

4. Run the same seed and fixture import commands shown above, with the hosted database URL and an enabled organizer UUID. The importer stops if Season 3 already has fixtures or pools. Review the draft before publishing.

## GitHub Pages

Set **GitHub Actions** as the Pages deployment source. Add Actions variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Use the HTTPS project origin and its publishable or legacy anon key. Keep database passwords and service-role keys out of browser files.

The workflow stages the static files and writes the variables into the deployment artifact. The repository templates contain empty browser credentials, so local development can choose its backend independently.

## Verification

Run the generic SQL scenarios against a fresh disposable database after applying migrations and running only the roster seed.

```sh
psql "$MPL_TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tournament.sql
```

For a public fixture update, open an admin tab and a public tab. Save a dated match and verify that it appears under the chosen day. Fixtures without dates appear under **Date to be decided**. Realtime refreshes the list, with a revision check every five seconds while the homepage is visible.
