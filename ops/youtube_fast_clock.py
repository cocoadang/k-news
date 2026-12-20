"""Run the optional GitHub clock using only Google read APIs and the exact app route."""
import time
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

from update_collection_schedule import PROJECT, REGION, SERVICE, TIME_ZONE, gcloud

CLOCK_VAR = "KNEWS_GITHUB_FAST_CLOCK_ENDS_AT_MS"
PROBE_VAR = "KNEWS_GITHUB_FAST_IAM_PROBE_ENDS_AT_MS"
MAX_WINDOW_MS = 48 * 60 * 60 * 1000
PROBE_WINDOW_MS = 60 * 60 * 1000
BASE = "https://cloudscheduler.googleapis.com/v1/"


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
    return mode_for(os.getenv("GITHUB_EVENT_NAME"), os.getenv(CLOCK_VAR), os.getenv(PROBE_VAR))


def service():
    return json.loads(gcloud("run", "services", "describe", SERVICE, "--region", REGION, "--format=json(status.url)"))


def hostname(uri):
    u = urllib.parse.urlsplit(uri)
    if u.scheme != "https" or u.username or u.password or u.port not in (443, None) or u.query or u.fragment:
        return None
    return u.hostname


def approved_target(source, service_url):
    target = source["httpTarget"]
    uri = target["uri"]
    if hostname(uri) not in {hostname(service_url), "news.dsoom.com"} or not hostname(uri):
        raise RuntimeError("Existing poll target not on approved host")
    if urllib.parse.urlsplit(uri).path.rstrip("/") != "/api/jobs/poll" or target.get("httpMethod") != "POST":
        raise RuntimeError("Not the existing poll target")
    if source.get("timeZone") != TIME_ZONE or source.get("state") != "ENABLED":
        raise RuntimeError("Existing poll not enabled in expected timezone")
    if target.get("oauthToken") or target.get("oidcToken"):
        raise RuntimeError("Existing poll uses an identity binding; no new act-as is authorized")
    headers = {k.lower(): v for k, v in target.get("headers", {}).items()
               if k.lower() in ("authorization", "x-cron-secret") and isinstance(v, str) and v.strip()}
    if not headers:
        raise RuntimeError("Existing app-auth HTTP header not readable by current identity")
    parsed = urllib.parse.urlsplit(uri)
    return {"uri": urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, "/api/jobs/youtube-fast", "", "")),
            "httpMethod": "POST", "headers": headers}


class CloudRead:
    def __init__(self):
        self._token = gcloud("auth", "print-access-token").strip()
        if not self._token:
            raise RuntimeError("No access token from existing workload identity")
        self._open = urllib.request.build_opener(NoRedirect()).open

    def call(self, url):
        if not url.startswith(BASE):
            raise RuntimeError("Unexpected read-only API origin")
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + self._token}, method="GET")
        try:
            with self._open(req, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            # Never show response bodies, request headers, or bearer values in Actions.
            raise RuntimeError(f"Google API rejected request (HTTP {exc.code})") from None

def find_poll(cloud, runtime):
    service_url = runtime["status"]["url"]
    hosts = {hostname(service_url), "news.dsoom.com"}
    matches = []
    regions = gcloud("scheduler", "locations", "list", "--format=value(locationId)").split()
    if not regions:
        raise RuntimeError("No Scheduler locations")
    for location in sorted(set(regions)):
        if not re.fullmatch(r"[a-z][a-z0-9-]+", location):
            raise RuntimeError("Invalid Scheduler location")
        parent = f"projects/{PROJECT}/locations/{location}"
        jobs = json.loads(gcloud("scheduler", "jobs", "list", "--location", location,
                                 "--format=json(name,httpTarget.uri,httpTarget.httpMethod)"))
        for job in jobs:
            target = job.get("httpTarget", {})
            uri = target.get("uri", "")
            if hostname(uri) in hosts and hostname(uri) and url_path(uri) == "/api/jobs/poll" and target.get("httpMethod") == "POST":
                if not job["name"].startswith(parent + "/jobs/") or not re.fullmatch(r"[a-zA-Z0-9_-]+", job["name"].split("/")[-1]):
                    raise RuntimeError("Invalid existing poll job name")
                matches.append((parent, job["name"]))
    if len(matches) != 1:
        raise RuntimeError(f"Expected one existing poll job, found {len(matches)}")
    parent, name = matches[0]
    source = cloud.call(BASE + name)
    return approved_target(source, service_url)


def url_path(uri):
    return urllib.parse.urlsplit(uri).path.rstrip("/")


def call_worker(base, target, read_only):
    if not hostname(base):
        raise RuntimeError("Invalid exact endpoint URL")
    headers = dict(target["headers"])
    if read_only:
        headers["X-Knews-Fast-Probe"] = "1"
    else:
        headers["X-Knews-Fast-Clock-Ends-At-Ms"] = os.environ[CLOCK_VAR]
    req = urllib.request.Request(base.rstrip("/") + "/api/jobs/youtube-fast", data=b"",
         headers=headers, method="POST")
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=180 if not read_only else 30) as response:
            result = json.load(response)
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Fast endpoint rejected request (HTTP {exc.code})") from None
    except (OSError, ValueError):
        raise RuntimeError("Fast endpoint request did not return a valid receipt") from None
    if read_only:
        if result not in ({"status": "ready_read_only"}, {"status": "not_ready"}):
            raise RuntimeError("Unexpected no-work probe result")
        return result
    status = result.get("status")
    if status not in ("fast_lane_processed", "fast_lane_throttled", "fast_pilot_window_closed"):
        raise RuntimeError("Worker not ready or unexpected receipt")
    # Never log raw provider, auth or transcript data.
    return {"status":status, **{k:result[k] for k in ("discovered","metadataHeld","transcriptPending","published")
                               if type(result.get(k)) is int and result[k] >= 0}}


def probe(base, target, expected=None):
    result=call_worker(base,target,True)
    if expected is not None and result != {"status": expected}:
        raise RuntimeError("No-work probe did not confirm activation and existing credential bindings")
    return result


def main(action):
    mode = current_mode()
    if action == "gate":
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print(f"mode={mode}", file=output)
        print(f"Clock gate: {mode}")
        return
    if action != "execute":
        raise RuntimeError("Unknown clock action")
    if mode == "off":
        return
    runtime = service()
    base = runtime["status"]["url"]
    target = find_poll(CloudRead(), runtime)
    if mode in ("manual_verify", "schedule_verify"):
        result = probe(base, target)
    else:
        # Time can pass during authentication and Google readback. Recheck prior to POST.
        if current_mode() != "run":
            return
        result = call_worker(base,target,False)
    print(json.dumps({"mode":mode, **result}))


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as exc:
        sys.exit(str(exc) if isinstance(exc, RuntimeError) else "Pilot operation failed; no credential details logged")
