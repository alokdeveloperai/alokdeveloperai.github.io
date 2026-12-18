import { read } from '../js/supabase-client.js';

export const liveTable = 'cricket_live_scorecards';
export const liveInterval = 4000;
export const liveScorecardUrl = code => `live.html?fixture=${encodeURIComponent(code)}`;

export function readLiveScorecard(client, matchId) {
  return read(client.from(liveTable).select('scorecard, revision, updated_at').eq('match_id', matchId).maybeSingle());
}

export function publishLiveScorecard(client, matchId, scorecard, revision) {
  return read(client.rpc('mpl_publish_cricket_scorecard', {
    p_match: matchId, p_scorecard: scorecard, p_revision: revision
  }));
}
