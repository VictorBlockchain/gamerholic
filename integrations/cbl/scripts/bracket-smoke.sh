#!/usr/bin/env bash
# CBL Tourny bracket smoke test (local replica).
#
# Verifies the fixture layer that the platform bracket uses:
#   openCblBracket → one challenge per fixture with UNIQUE ids → settle each
#   fixture's challenge → reportCblFixture derives the winner → next round is
#   created exactly once → final sets the champion and completes the tournament.
# Also covers 8 players, a tie (fixture stays open), a duplicate report and a
# non-4/8 participant count.
#
# Usage:
#   dfx start --background          (once)
#   ./integrations/cbl/scripts/bracket-smoke.sh
#   SKIP_DEPLOY=1 …                 reuse whatever is already installed
#
# Requires: dfx with a controller identity for the local gh_backend, jq, bash.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"
NETWORK="${NETWORK:-local}"
CANISTER="${CANISTER:-gh_backend}"

if [[ "${SKIP_DEPLOY:-0}" != "1" ]]; then
  echo "· reinstalling $CANISTER on $NETWORK"
  NO_COLOR=1 TERM=xterm-256color dfx deploy "$CANISTER" --network "$NETWORK" --mode reinstall --yes >/dev/null 2>&1
fi

call() { # call <method> <candid-args>  → raw json
  NO_COLOR=1 TERM=xterm-256color dfx canister call "$CANISTER" "$1" "${@:2}" --network "$NETWORK" --output json 2>/tmp/cbl-bracket-call.err
}
callq() { # callq <method> <candid-args>  → compact json
  call "$@" | jq -c .
}
fail() { echo "✖ $1" >&2; exit 1; }
assert_eq() { # assert_eq <label> <expected> <actual>
  [[ "$2" == "$3" ]] || fail "$1: expected [$2], got [$3]"
  echo "✔ $1"
}

create_tournament() { # create_tournament <max> <title>
  call createTournamentEx "(\"host\",0,\"ICP\",$1,0,false,\"CBL\",\"smoke\",\"$2\",\"PC\",0,false,\"\",0,false,\"\")" | jq -r .
}
join_all() { # join_all <tid> <prefix> <count>
  local tid="$1" prefix="$2" count="$3" i
  for ((i = 1; i <= count; i++)); do
    [[ "$(callq joinTournament "(\"$tid\",\"$prefix$i\")")" == "true" ]] \
      || fail "join $prefix$i failed"
  done
  echo "✔ $count players joined"
}
settle_fixture() { # settle_fixture <challengeId> <p1score> <p2score> <reporter> <confirmer>
  [[ "$(callq submitScoreEx "(\"$1\",$2,$3,\"$4\",true)")" == "true" ]] || fail "submit $1 failed"
  [[ "$(callq confirmScore "(\"$1\",\"$5\")")" == "true" ]] || fail "confirm $1 failed"
}
challenge_at() { # challenge_at <tid> <round> <position>
  call getCblBracket "(\"$1\")" | jq -r ".rounds[$2][$3].challengeId"
}

echo "— four-player bracket"
T4="$(create_tournament 4 "CBL smoke 4")"
[[ -n "$T4" && "$T4" != "null" ]] || fail "create tournament returned no id"
join_all "$T4" p 4

assert_eq "openCblBracket" "true" "$(callq openCblBracket "(\"$T4\")")"
BRACKET="$(call getCblBracket "(\"$T4\")")"
assert_eq "round count after open" "1" "$(jq -r '.rounds|length' <<<"$BRACKET"|tail -1)"
assert_eq "fixtures in round 0" "2" "$(jq -r '.rounds[0]|length' <<<"$BRACKET"|tail -1)"
UNIQUE="$(jq -r '[.rounds[][]|.challengeId]|unique|length' <<<"$BRACKET"|tail -1)"
assert_eq "distinct challenge ids" "2" "$UNIQUE"
assert_eq "no winner before play" "0" "$(jq -r '[.rounds[][]|select((.winner|length)>0)]|length' <<<"$BRACKET"|tail -1)"

C0="$(challenge_at "$T4" 0 0)"
C1="$(challenge_at "$T4" 0 1)"
[[ "$(callq joinChallengeEx "(\"$C0\",\"p2\",\"\")")" == "true" ]] || fail "seat fixture 0"
[[ "$(callq joinChallengeEx "(\"$C1\",\"p4\",\"\")")" == "true" ]] || fail "seat fixture 1"
settle_fixture "$C0" 3 1 p1 p2
settle_fixture "$C1" 2 5 p4 p3

assert_eq "report semi 1" "true" "$(callq reportCblFixture "(\"$T4\",0,0,\"court-a\")")"
assert_eq "duplicate report is a no-op" "true" "$(callq reportCblFixture "(\"$T4\",0,0,\"court-a\")")"
assert_eq "out-of-range fixture refused" "false" "$(callq reportCblFixture "(\"$T4\",0,7,\"court-x\")")"
assert_eq "report semi 2 (advances)" "true" "$(callq reportCblFixture "(\"$T4\",0,1,\"court-b\")")"

BRACKET="$(call getCblBracket "(\"$T4\")")"
assert_eq "round count after semis" "2" "$(jq -r '.rounds|length' <<<"$BRACKET"|tail -1)"
assert_eq "final pairing home" "p1" "$(jq -r '.rounds[1][0].player1' <<<"$BRACKET"|tail -1)"
assert_eq "final pairing away" "p4" "$(jq -r '.rounds[1][0].player2' <<<"$BRACKET"|tail -1)"

CF="$(challenge_at "$T4" 1 0)"
[[ "$(callq joinChallengeEx "(\"$CF\",\"p4\",\"\")")" == "true" ]] || fail "seat final"
settle_fixture "$CF" 6 4 p1 p4
assert_eq "report final" "true" "$(callq reportCblFixture "(\"$T4\",1,0,\"court-c\")")"
BRACKET="$(call getCblBracket "(\"$T4\")")"
assert_eq "champion" "p1" "$(jq -r '.champion[0]' <<<"$BRACKET"|tail -1)"

echo "— eight-player bracket, tie stays open"
T8="$(create_tournament 8 "CBL smoke 8")"
join_all "$T8" q 8
assert_eq "openCblBracket (8)" "true" "$(callq openCblBracket "(\"$T8\")")"
assert_eq "fixtures in round 0 (8)" "4" "$(call getCblBracket "(\"$T8\")" | jq -r '.rounds[0]|length'|tail -1)"
C8="$(challenge_at "$T8" 0 0)"
[[ "$(callq joinChallengeEx "(\"$C8\",\"q2\",\"\")")" == "true" ]] || fail "seat 8-player fixture"
settle_fixture "$C8" 2 2 q1 q2
assert_eq "tie does not advance" "false" "$(callq reportCblFixture "(\"$T8\",0,0,\"court-tie\")")"
assert_eq "tie leaves the fixture open" "0" "$(call getCblBracket "(\"$T8\")" | jq -r '[.rounds[0][]|select(.challengeId=="'"$C8"'" and (.winner|length)>0)]|length'|tail -1)"

echo "— unsupported size"
T2="$(create_tournament 2 "CBL smoke 2")"
[[ "$(callq joinTournament "(\"$T2\",\"z1\")")" == "true" ]] || fail "join z1"
[[ "$(callq joinTournament "(\"$T2\",\"z2\")")" == "true" ]] || fail "join z2"
assert_eq "2-player bracket refused" "false" "$(callq openCblBracket "(\"$T2\")")"

echo "✔ CBL bracket smoke passed"
