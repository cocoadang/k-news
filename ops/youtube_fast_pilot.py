"""Opt-in fast-lane Scheduler operations. Never modify any other job."""
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

from update_collection_schedule import PROJECT, REGION, SERVICE, TIME_ZONE, gcloud

FLAG = "KNEWS_YOUTUBE_FAST_LANE_ENABLED"
JOB = "knews-youtube-fast-30m"
CRON = "7,37 * * * *"
NEEDED = ["cloudscheduler.jobs." + p for p in ("create", "get", "fullView", "list", "pause", "enable")]
BASE = "https://cloudscheduler.googleapis.com/v1/"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_context():
    if (os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_REF"),
        os.environ.get("GITHUB_EVENT_NAME")) != ("cocoadang/k-news", "refs/heads/main", "workflow_dispatch"):
        raise RuntimeError("Not approved workflow context")


def service():
    return json.loads(gcloud("run", "services", "describe", SERVICE, "--region", REGION, "--format=json"))


def pilot_flag(doc):
    env = doc["spec"]["template"]["spec"]["containers"][0].get("env", [])
    values = [e for e in env if e["name"] == FLAG]
    if not values:
        return False
    if len(values) != 1 or values[0].get("value") not in ("true", "false") or "valueFrom" in values[0]:
        raise RuntimeError("Unexpected fast-lane flag binding")
    return values[0]["value"] == "true"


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


class Scheduler:
    def __init__(self):
        self._token = gcloud("auth", "print-access-token").strip()
        if not self._token:
            raise RuntimeError("No access token from existing workload identity")
        self._open = urllib.request.build_opener(NoRedirect()).open

    def call(self, url, body=None, missing=False):
        req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Authorization": "Bearer " + self._token, "Content-Type": "application/json"})
        try:
            with self._open(req, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if missing and exc.code == 404:
                return None
            # Never show response bodies, request headers, or bearer values in Actions.
            raise RuntimeError(f"Google API rejected request (HTTP {exc.code})") from None

    def permission_probe(self):
        result = self.call(f"https://cloudresourcemanager.googleapis.com/v1/projects/{PROJECT}:testIamPermissions",
                           {"permissions": NEEDED})
        missing = sorted(set(NEEDED) - set(result.get("permissions", [])))
        print(json.dumps({"requestedSchedulerPermissions": NEEDED, "missing": missing}))
        if missing:
            raise RuntimeError("Existing workload identity lacks verified Scheduler permissions; do not change IAM")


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
    return parent, approved_target(source, service_url)


def url_path(uri):
    return urllib.parse.urlsplit(uri).path.rstrip("/")


def probe(base, target):
    if not hostname(base):
        raise RuntimeError("Invalid candidate URL")
    req = urllib.request.Request(base.rstrip("/") + "/api/jobs/youtube-fast", data=b"",
         headers={**target["headers"], "X-Knews-Fast-Probe": "1"}, method="POST")
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=30) as response:
            result = json.load(response)
    except (OSError, ValueError):
        raise RuntimeError("Authenticated read-only fast-lane probe failed") from None
    if result != {"status": "ready_read_only"}:
        raise RuntimeError("Read-only fast-lane probe did not confirm bound credentials and gate")


def verify_job(actual, name, target, expected_state):
    if not actual or any(actual.get(k) != v for k, v in {"name": name, "state": expected_state,
            "schedule": CRON, "timeZone": TIME_ZONE, "attemptDeadline": "180s"}.items()):
        raise RuntimeError("Dedicated job not in exact requested configuration")
    http = actual.get("httpTarget") or {}
    actual_headers = {k.lower(): v for k, v in http.get("headers", {}).items()
                      if not k.lower().startswith("x-cloudscheduler") and k.lower() not in ("user-agent",)}
    if (http.get("uri") != target["uri"] or http.get("httpMethod") != "POST"
            or actual_headers != target["headers"] or http.get("body") or http.get("oidcToken") or http.get("oauthToken")
            or actual.get("retryConfig", {}).get("retryCount", 0) != 0):
        raise RuntimeError("Dedicated job target or bindings do not match approved scope")


def main(mode):
    verify_context()
    if mode not in {"verify", "prepare", "require_paused", "resume", "stop"}:
        raise RuntimeError("Unknown pilot action")
    runtime = service()
    revisions = [t for t in runtime["status"]["traffic"] if t.get("percent", 0) > 0]
    if (len(revisions) != 1 or revisions[0].get("percent") != 100
            or revisions[0].get("revisionName") != runtime["status"].get("latestReadyRevisionName")
            or revisions[0].get("revisionName") != runtime["status"].get("latestCreatedRevisionName")):
        raise RuntimeError("Pilot controls need one stable exact latest serving revision")
    enabled = pilot_flag(runtime)
    cloud = Scheduler()
    if mode in {"verify", "prepare"}:
        cloud.permission_probe()
    parent, target = find_poll(cloud, runtime)
    name = f"{parent}/jobs/{JOB}"
    url = BASE + name
    old = cloud.call(url, missing=True)
    if mode == "verify":
        if old:
            verify_job(old, name, target, old.get("state"))
        print(json.dumps({"mode": mode, "schedulerState": old.get("state", "absent") if old else "absent",
                          "fastFlagEnabled": enabled, "onlySiblingJob": JOB, "anyMutation": False}))
        return
    if mode == "prepare" and not old:
        if enabled:
            raise RuntimeError("Refuse to create enabled Scheduler job while runtime flag is active")
        # Scheduler creates enabled, not atomically paused. Keep runtime gate off,
        # avoid creating near a due minute, and pause immediately after create.
        now = dt.datetime.now(dt.timezone.utc)
        if min((minute - now.minute) % 60 for minute in (7, 37)) <= 2:
            raise RuntimeError("Too near a due minute to safely prepare; retry after slot")
        cloud.call(BASE + parent + "/jobs", {"name": name, "description": "K-news YouTube recent-video pilot",
                   "schedule": CRON, "timeZone": TIME_ZONE, "attemptDeadline": "180s",
                   "retryConfig": {"retryCount": 0}, "httpTarget": target})
        cloud.call(url + ":pause", {})
        expected = "PAUSED"
    elif mode == "resume":
        if not enabled:
            raise RuntimeError("Pilot flag is not active")
        verify_job(old, name, target, "PAUSED")
        probe(runtime["status"]["url"], target)
        cloud.call(url + ":resume", {})
        expected = "ENABLED"
    elif mode == "stop":
        if old and old.get("state") == "ENABLED":
            # Pause only this exact previously owned job.
            verify_job(old, name, target, "ENABLED")
            cloud.call(url + ":pause", {})
        expected = "PAUSED"
    else:
        expected = "PAUSED"
    verify_job(cloud.call(url), name, target, expected)
    print(json.dumps({"mode": mode, "job": JOB, "state": expected, "schedule": CRON,
                      "timeZone": TIME_ZONE, "fastFlagEnabled": enabled}))


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as exc:
        # Our RuntimeErrors are sanitized; other exceptions may embed raw API data.
        sys.exit(str(exc) if isinstance(exc, RuntimeError) else "Pilot preflight failed; no credential details logged")
