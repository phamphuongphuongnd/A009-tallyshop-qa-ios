#!/usr/bin/env bash
# A009 iOS QA: one lane = one booted simulator, fresh install, one appearance + Dynamic Type size, the Maestro suite
# qa/ios/flows, then evidence: screenshots (jpg), junit, app log, crash reports and checks Maestro cannot do:
#   G05  Documents/SQLite (DB) and Documents/listings (photos) carry the "excluded from backup" xattr (product.md §11)
#   G06  the automatic backup really wrote Tallyshop-backup-*.tallyshop into "On My iPhone" (ios-files bookmark)
#   CRASH no crash report for Tallyshop
# Exits 1 when any flow failed, a G05/G06 check failed or the app crashed — a green job must mean "passed".
# Usage: run-ios.sh <lane> <udid> <appearance light|dark> <content_size> <app_path> <out_root> [flows] [biometric 0|1]
set -u
LANE=$1 UDID=$2 APPEARANCE=$3 CONTENT_SIZE=$4 APP=$5 OUT_ROOT=$6 FLOWS=${7:-} BIOMETRIC=${8:-0}
REPO=$(cd "$(dirname "$0")/../.." && pwd)
SUITE="$REPO/qa/ios/flows"
FIXTURES="$REPO/src/csv/__fixtures__"
BUNDLE=com.mandaglobalvn.tallyshop
PROC=Tallyshop
OUT="$OUT_ROOT/$LANE"
TIMEOUT=${LANE_TIMEOUT:-3000}
mkdir -p "$OUT/shots" "$OUT/crash" "$OUT/raw"
log() { echo "[$LANE $(date +%H:%M:%S)] $*"; }

# FLOWS="06,08" → only those numbered flows (+ 01, which installs the sample shops every later flow needs).
if [ -n "$FLOWS" ]; then
  T="${TMPDIR:-/tmp}/qa-suite-$LANE"
  python3 "$REPO/qa/ios/mksuite.py" "$SUITE" "$T" "only:01,$FLOWS"
  SUITE="$T"
fi
RAN_BACKUP=0
[ -f "$SUITE/11_backup.yaml" ] && RAN_BACKUP=1

xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1
xcrun simctl uninstall "$UDID" "$BUNDLE" >/dev/null 2>&1
xcrun simctl install "$UDID" "$APP" || log "install failed"
xcrun simctl spawn "$UDID" defaults write -g AppleLocale en_US
xcrun simctl spawn "$UDID" defaults write -g AppleLanguages '("en-US")'
xcrun simctl ui "$UDID" appearance "$APPEARANCE"
xcrun simctl ui "$UDID" content_size "$CONTENT_SIZE"
# Photos permission is never asked by these flows; notifications are declined in-app ("Not now").

# "On My iPhone" (File Provider local storage): emptied, then the three Etsy CSV fixtures copied in for flow 08.
FP=$(xcrun simctl get_app_container "$UDID" com.apple.FileProvider.LocalStorage groups 2>/dev/null | awk '/group.com.apple.FileProvider.LocalStorage/ {print $2}')
if [ -z "$FP" ]; then
  META=$(grep -l "group.com.apple.FileProvider.LocalStorage" \
    "$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Containers/Shared/AppGroup"/*/.com.apple.mobile_container_manager.metadata.plist 2>/dev/null | head -1)
  [ -n "$META" ] && FP=$(dirname "$META")
fi
FPS="${FP:+$FP/File Provider Storage}"
if [ -n "$FPS" ]; then
  mkdir -p "$FPS"
  find "$FPS" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null
  cp "$FIXTURES"/*.csv "$FPS/" 2>/dev/null
fi
log "appearance=$APPEARANCE size=$CONTENT_SIZE biometric=$BIOMETRIC onMyIphone='${FPS:-not found}' files=$(ls "$FPS" 2>/dev/null | wc -l | tr -d ' ')"

# Biometric lane: enrol Face ID / Touch ID, then answer every system prompt with a match (every 6 s, so the lock
# screen stays visible long enough for Maestro to see it). Non-biometric lanes go down the app-PIN path.
MATCHER=""
if [ "$BIOMETRIC" = 1 ]; then
  xcrun simctl spawn "$UDID" notifyutil -s com.apple.BiometricKit.enrollmentChanged 1
  xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit.enrollmentChanged
  (
    while true; do
      sleep 6
      xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit_Sim.pearl.match
      xcrun simctl spawn "$UDID" notifyutil -p com.apple.BiometricKit_Sim.fingerTouch.match
    done
  ) >/dev/null 2>&1 &
  MATCHER=$!
fi

MARKER="$OUT/raw/.marker"
touch "$MARKER"
LOG_START=$(date '+%Y-%m-%d %H:%M:%S')
T0=$(date +%s)
run_maestro() { # <suite dir> <tag>
  ( cd "$OUT/raw" || exit 99
    perl -e 'alarm shift; exec @ARGV' "$TIMEOUT"       maestro --device "$UDID" test "$1"       --format junit --output "$OUT/junit$2.xml" --debug-output "$OUT/debug$2" --test-output-dir "$OUT/maestro-out$2"       -e "LANE=$LANE" >> "$OUT/maestro.log" 2>&1 )
}
# AX_WORKAROUND=1 enables the B-106 detour below (off by default: a green AX lane must mean the dialog is reachable).
AXMODE=normal
case "$CONTENT_SIZE" in accessibility*) [ "${AX_WORKAROUND:-0}" = 1 ] && AXMODE=detour ;; esac
case "$AXMODE" in
  detour)
    # At AX sizes the notification pre-prompt dialog is taller than the screen and "Not now" can't be reached
    # (BUGS B-106): run flow 01 at AX size (it records the bug), answer the dialog at the default size, then run the
    # other flows at AX size again.
    SUITE_A="${TMPDIR:-/tmp}/qa-suite-$LANE-a"; SUITE_B="${TMPDIR:-/tmp}/qa-suite-$LANE-b"
    python3 "$REPO/qa/ios/mksuite.py" "$SUITE" "$SUITE_A" "only:01"
    python3 "$REPO/qa/ios/mksuite.py" "$SUITE" "$SUITE_B" "all-but:01"
    run_maestro "$SUITE_A" a; CODE_A=$?
    xcrun simctl ui "$UDID" content_size large
    cat > "$OUT/raw/dismiss_prompt.yaml" <<'YML'
appId: com.mandaglobalvn.tallyshop
---
- launchApp
- runFlow:
    when:
      visible: "Get a weekly reminder.*"
    commands:
      - tapOn: "Not now"
- extendedWaitUntil:
    visible: "Overview(, tab.*)?"
    timeout: 30000
YML
    ( cd "$OUT/raw" && perl -e 'alarm shift; exec @ARGV' 300 maestro --device "$UDID" test dismiss_prompt.yaml >> "$OUT/maestro.log" 2>&1 )
    xcrun simctl ui "$UDID" content_size "$CONTENT_SIZE"
    xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1
    if [ -n "$(ls "$SUITE_B"/[0-9][0-9]_*.yaml 2>/dev/null)" ]; then run_maestro "$SUITE_B" b; CODE=$?; else CODE=0; fi
    [ "$CODE_A" -gt "$CODE" ] && CODE=$CODE_A
    ;;
  *)
    run_maestro "$SUITE" ""; CODE=$?
    ;;
esac
SECS=$(( $(date +%s) - T0 ))
[ -n "$MATCHER" ] && kill "$MATCHER" 2>/dev/null
log "maestro exit $CODE after ${SECS}s"

# Screenshots (Maestro writes them to the cwd and its test-output dir) → small jpgs.
find "$OUT/raw" "$OUT"/maestro-out* "$OUT"/debug* -newer "$MARKER" -name '*.png' 2>/dev/null | while read -r f; do
  base=$(basename "$f" .png)
  # Failure screenshots have the same step name in every flow: prefix the flow folder.
  flow=$(echo "$f" | sed -n 's#.*/\([0-9][0-9]_[a-z0-9_]*\)/.*#\1#p')
  case "$base" in step-*) base="${flow:-x}_$base" ;; esac
  sips -s format jpeg -s formatOptions 70 -Z 1400 "$f" --out "$OUT/shots/$base.jpg" >/dev/null 2>&1 && rm -f "$f"
done
# Simulator / XCTest device logs are 25-55 MB per flow: keep only the last 300 lines.
find "$OUT"/maestro-out* "$OUT"/debug* -name 'device-*.log' 2>/dev/null | while read -r f; do
  tail -300 "$f" > "$f.tail" && mv "$f.tail" "$f"
done
find "$OUT" -maxdepth 1 -name 'xctest_runner_*.log' -exec sh -c 'tail -300 "$1" > "$1.t" && mv "$1.t" "$1"' _ {} \;

# App log + crash reports.
xcrun simctl spawn "$UDID" log show --style compact --start "$LOG_START" \
  --predicate "process == \"$PROC\" AND (messageType == error OR messageType == fault OR subsystem == \"com.facebook.react.log\")" \
  > "$OUT/app.log" 2>/dev/null || true
find "$HOME/Library/Logs/DiagnosticReports" -newer "$MARKER" \( -name "$PROC*" -o -name '*.ips' \) 2>/dev/null \
  | xargs -I{} grep -l "$PROC" {} 2>/dev/null | xargs -I{} cp {} "$OUT/crash/" 2>/dev/null || true

# G05: DB + photo folders excluded from iCloud / computer backups.
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null)
{
  for d in SQLite listings; do
    P="$DATA/Documents/$d"
    if [ ! -d "$P" ]; then echo "G05 $d MISSING"; continue; fi
    if xattr -p com.apple.metadata:com_apple_backup_excludeItem "$P" >/dev/null 2>&1; then echo "G05 $d EXCLUDED"; else echo "G05 $d NOT_EXCLUDED"; fi
  done
  ls -la "$DATA/Documents" 2>/dev/null | sed 's/^/  /'
  ls -la "$DATA/Documents/SQLite" 2>/dev/null | sed 's/^/  /'
} > "$OUT/g05.txt"

# G06: backups written into "On My iPhone" (Weekly on → first backup; restart → "Back up now" through the bookmark).
{
  if [ "$RAN_BACKUP" != 1 ]; then
    echo "G06 skipped (flow 11 not in this run)"
  elif [[ "$LANE" == *ax3* ]]; then
    echo "G06 skipped (the AX3 lane stops flow 11 at the password sheet; the other lanes cover the folder)"
  elif [ -n "$FPS" ]; then
    N=$(find "$FPS" -name 'Tallyshop-backup-*.tallyshop' 2>/dev/null | wc -l | tr -d ' ')
    echo "G06 backups_in_folder=$N"
    find "$FPS" -name 'Tallyshop-backup-*' -exec ls -la {} \; 2>/dev/null | sed 's/^/  /'
  else
    echo "G06 folder_storage_not_found"
  fi
} > "$OUT/g06.txt"

python3 - "$OUT" "$LANE" "$APPEARANCE" "$CONTENT_SIZE" "$SECS" "$CODE" <<'PY'
import json, os, sys, xml.etree.ElementTree as ET
out, lane, app, size, secs, code = sys.argv[1:7]
flows = []
try:
    import glob
    for jf in sorted(glob.glob(os.path.join(out, 'junit*.xml'))):
        for tc in ET.parse(jf).getroot().iter('testcase'):
            bad = tc.find('failure') if tc.find('failure') is not None else tc.find('error')
            flows.append({'flow': tc.get('name'), 'ok': bad is None, 'secs': tc.get('time'),
                          'why': (bad.get('message') or bad.text or '')[:300] if bad is not None else ''})
    if not flows:
        raise FileNotFoundError('junit*.xml')
except Exception as e:
    flows.append({'flow': 'junit', 'ok': False, 'secs': None, 'why': f'no junit: {e}'})
g05 = [l for l in open(os.path.join(out, 'g05.txt')).read().split('\n') if l.startswith('G05')]
g06 = [l for l in open(os.path.join(out, 'g06.txt')).read().split('\n') if l.startswith('G06')]
crashes = os.listdir(os.path.join(out, 'crash'))
problems = [f"flow {f['flow']}" for f in flows if not f['ok']]
problems += [l for l in g05 if not l.endswith('EXCLUDED') or l.endswith('NOT_EXCLUDED')]
problems += [l for l in g06 if 'skipped' not in l and not (l.startswith('G06 backups_in_folder=') and int(l.split('=')[1]) >= 1)]
problems += [f'crash {c}' for c in crashes]
if int(code) not in (0, 1) and not any(not f['ok'] for f in flows):
    problems.append(f'maestro exit {code} (timeout / driver)')
res = {'lane': lane, 'appearance': app, 'content_size': size, 'seconds': int(secs), 'maestro_exit': int(code),
       'flows': flows, 'g05': g05, 'g06': g06, 'crashes': crashes, 'problems': problems, 'ok': not problems}
json.dump(res, open(os.path.join(out, 'result.json'), 'w'), indent=1)
print(f'## Lane {lane} ({app}, {size}) — {secs}s, maestro exit {code}')
for f in flows:
    print(f"- {'✅' if f['ok'] else '❌'} {f['flow']} {f['secs'] or ''}s {f['why'][:160]}")
for l in g05 + g06:
    print(f'- {l}')
print(f"- crashes: {len(crashes)}")
print(f"- LANE {'PASS' if not problems else 'FAIL: ' + '; '.join(problems)[:400]}")
sys.exit(0 if not problems else 1)
PY
