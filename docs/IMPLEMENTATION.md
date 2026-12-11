# Implementation checklist

- [x] Audit the original static HTML, JavaScript, CSS and Pages deployment.
- [x] Add migrations, RLS, server-side result automation, and a separate draft seed.
- [x] Render teams, lineups, date filters, fixtures, results, brackets and standings from Supabase.
- [x] Add protected admin workflows for season, roster, fixtures, scoring, corrections and points.
- [x] Add public Realtime invalidation, polling and manual refresh.
- [x] Add repeatable SQL scenarios covering all four sports, progression, tied qualification, correction, RLS and duplicate result submissions.
- [x] Set the overall points rule for wins, losses and Chess league draws.
- [ ] Organizer reviews and updates the tournament data in the dashboard.
- [ ] Apply and configure a hosted project, issue admin invites, and verify live Auth, Realtime and GitHub Pages.
- [ ] Simulate the finalized tournament using the organizer's fixture and scoring configuration.

## Season 3 source and open decisions

The former website lists four teams, 45 unique players, 12 Carrom pairs, eight Table Tennis pairs, 16 Chess entries and four Cricket squads with 10 players each. The schedule showed 14–19 December 2026. Existing roster exclusions from Cricket were preserved. The former page includes no confirmed fixtures, pool assignments, sessions, game results or point allocations. The match codes in the implementation plan illustrate dependencies.

The organizer will maintain the roster, fixtures, sessions, pools and sport settings directly in the dashboard. The draft seed starts unpublished. Overall team points default to 1 for a win, 0 for a loss, and 0.5 for a Chess league draw.
