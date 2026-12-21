"""Isolated GitHub OIDC caller; no Google IAM, Scheduler or shared poll headers."""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

CLOCK_VAR = "KNEWS_GITHUB_FAST_CLOCK_ENDS_AT_MS"
PROBE_VAR = "KNEWS_GITHUB_FAST_IAM_PROBE_ENDS_AT_MS"
MAX_WINDOW_MS = 48 * 60 * 60 * 1000
PROBE_WINDOW_MS = 60 * 60 * 1000
TARGET = "https://news.dsoom.com/api/jobs/youtube-fast"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def mode_for(event, run_until, probe_until, now=None):
    if event == "workflow_dispatch":
        return "manual_verify"
    if event != "schedule":
        return "off"
    if now is None:
        now = time.time_ns() // 1_000_000
    def in_window(raw, minimum, maximum):
        return bool(re.fullmatch(r"[0-9]{13}", raw or "") and minimum <= int(raw) - now <= maximum)
    if in_window(probe_until, 1, PROBE_WINDOW_MS):
        return "schedule_verify"
    if in_window(run_until, 150_000, MAX_WINDOW_MS):
        return "run"
    return "off"


def current_mode():
    if (os.getenv("GITHUB_REPOSITORY"), os.getenv("GITHUB_REF")) != ("cocoadang/k-news", "refs/heads/main"):
        return "off"
    if os.getenv("GITHUB_REPOSITORY_ID") != "1438422736" or os.getenv("GITHUB_RUN_ATTEMPT") != "1":
        return "off"
    return mode_for(os.getenv("GITHUB_EVENT_NAME"), os.getenv(CLOCK_VAR), os.getenv(PROBE_VAR))


def fetch_json(request, timeout):
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=timeout) as response:
        return json.loads(response.read(16384))

def execute(mode):
    url = urllib.parse.urlsplit(os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"])
    if url.scheme != "https" or url.hostname not in {"pipelines.actions.githubusercontent.com", "token.actions.githubusercontent.com"} or url.username or url.password or url.port:
        raise RuntimeError("Unexpected GitHub OIDC request issuer")
    query = urllib.parse.parse_qsl(url.query, keep_blank_values=True)
    query = [(k,v) for k,v in query if k != "audience"] + [("audience", TARGET)]
    token_url = urllib.parse.urlunsplit(url._replace(query=urllib.parse.urlencode(query)))
    secret = os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]
    token = fetch_json(urllib.request.Request(token_url, headers={"Authorization":"Bearer "+secret}), 10)["value"]
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", token):
        raise RuntimeError("Invalid GitHub OIDC response")
    if current_mode() != mode:
        return {"status":"gate_closed"}
    headers = {"Authorization":"Bearer "+token}
    probe = mode in ("manual_verify", "schedule_verify")
    if probe:
        headers["X-Knews-Fast-Probe"] = "1"
    else:
        headers["X-Knews-Fast-Clock-Ends-At-Ms"] = os.environ[CLOCK_VAR]
    result = fetch_json(urllib.request.Request(TARGET, data=b"", headers=headers, method="POST"), 165)
    statuses = {"ready_read_only","not_ready"} if probe else {"fast_lane_processed","fast_lane_throttled","fast_pilot_window_closed","fast_run_already_recorded"}
    if result.get("status") not in statuses:
        raise RuntimeError("Unexpected fast lane receipt")
    return {"status":result["status"]}

if __name__ == "__main__":
    try:
        selected = current_mode()
        if selected != "off":
            print(json.dumps({"mode":selected, **execute(selected)}))
    except Exception:
        sys.exit("Isolated fast-lane request failed; no credential details logged")
