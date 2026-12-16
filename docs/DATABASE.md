# Database and tournament calculations

Versioned migrations live in `supabase/migrations/`. Season-owned tables carry a season UUID. Composite foreign keys also enforce sport and team membership where applicable. The separate roster seed creates a draft. The fixture importer loads the published dates, pools, participants, session labels and dependencies while leaving each fixture Scheduled.

## Access and updates

RLS grants spectators access only to records belonging to published seasons. Authorization for draft access and privileged operations looks up the authenticated UUID in `admin_users`. That authorization table has no browser grants. Audit rows are visible to authorized administrators.

`mpl_snapshot` reads a consistent view of one season using the caller's RLS permissions. Mutations go through the administrator-only `mpl_save`, `mpl_create_season`, `mpl_confirm_result` and `mpl_reopen_match` RPCs. Writes lock the season row and check its expected revision. An identical confirmed result returns the existing result, including when the original request revision is stale. Successful mutations record an audit entry and advance the revision used by Realtime.

## Results and qualification

A fixture has two named sides. A slot can derive its entry from a direct assignment, winner, loser, pool qualification rank or manually confirmed participant. The database checks cycles through both match and pool dependencies. A projected participant change is allowed on unstarted matches. A change that conflicts with a started or completed match aborts the transaction until an administrator resolves that match. A draw can carry a separate advancement side with a recorded reason.

Pool points default to 1, 0.5 and 0 for Chess. Other pool allocations use configured rules. The overall defaults are 1 point for a win and 0 for a loss. Chess league draws award 0.5 points each. The Season 3 importer sets the same allocation for the Chess pool matches that make up its league stage. Draws in other sports contribute 0 overall points. Winners, losses and draws come from confirmed results. The leaderboard adds signed manual adjustments to the sport-by-sport team points and ranks equal totals together.

Automatic pool qualification requires a completed fixture list marked ready, every non-cancelled pool fixture completed, and at least one scored match for every entrant. Ranking uses points, then the ordered tie-breakers selected by the organizer. The available metrics are wins, net score and score for. Net score is the sum of score-for minus score-against from each entry's perspective. Carrom subtracts each side’s remaining coins from nine to calculate its pocketed coins and net margin. Table Tennis uses match wins and then the cumulative game point difference for Season 3 pool qualification. Chess uses 1/0.5/0 per game, and Cricket uses runs. Identical criteria produce a shared rank. Manual confirmation can fill a rank with a recorded reason.

## Validation options

| Sport | Required or configurable validation |
|---|---|
| Carrom | Two players per side. Enter 0–9 remaining coins per side, excluding the Queen. The side with fewer coins wins. Equal counts call for a recorded coin tie-break winner unless draws are enabled. Season 3 has a 20-minute playing limit, and duration is not needed to publish a result. |
| Table Tennis | Two players per side, one 21-point game with a two-point winning margin by default, and a best-of-three final. The organizer can configure other stage formats, margins and caps. |
| Chess | One player. Draws are allowed in pool and league fixtures. A drawn match produces no automatic winner or loser. |
| Cricket | Team entry, runs, wickets, completed overs and 0–5 balls in the partial over. Configure innings limits and whether draws are allowed. An official result can override the runs-based outcome. |

Scoring updates recompute points from the confirmed history. Sport validation updates apply to subsequent result previews or confirmations.
