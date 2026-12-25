"""Opt-in collection schedules after deployment.

Verify the existing news/CEO schedule without modifying it. With both GitHub
clocks manual-only, set the existing YouTube job's clock for catch-up checks.
Its four regular discovery times and HTTP/auth bindings remain unchanged.
"""
import concurrent.futures
import json
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

PROJECT = "gen-lang-client-0064554427"
SERVICE = "spacex-intelligence-news-monitor"
REGION = "asia-south1"
SCHEDULE = "5,25 1-22/3 * * *"
TIME_ZONE = "Asia/Seoul"
POLL = "/api/jobs/poll"
YOUTUBE = "/api/jobs/youtube-summaries"
RETRY_SCHEDULE = "0,30 * * * *"
FIELDS = "json(name,schedule,timeZone,state,attemptDeadline,httpTarget.uri,httpTarget.httpMethod)"


def gcloud(*args):
    result = subprocess.run(
        ["gcloud", "--quiet", "--project", PROJECT, *args],
        capture_output=True, text=True, check=False,
    )
    if result.returncode:
        # Scheduler responses and error text can contain target headers.
        description = result.stderr.lower()
        reason = "permission denied" if any(word in description for word in (
            "permission", "forbidden", "not authorized",
        )) else "command failed"
        raise RuntimeError(f"gcloud {' '.join(args[:3])}: {reason}")
    return result.stdout


def read_job(location, name):
    return json.loads(gcloud("scheduler", "jobs", "describe", name, "--location", location,
                             "--format=" + FIELDS))


def set_cron(location, name, schedule):
    # Updating only --schedule preserves the existing URL, timezone, auth, and
    # retry policy. Never copy header values to the job list or command line.
    gcloud("scheduler", "jobs", "update", "http", name, "--location", location,
           "--schedule", schedule)


def change_schedule(location, job, desired):
    name = job["name"].rsplit("/", 1)[-1]
    before = read_job(location, name)
    if before != job:
        raise RuntimeError("Job changed during preflight")
    if before["schedule"] == desired:
        print(f"Already verified {location} schedule {desired} ({TIME_ZONE})")
        return
    expected = {**before, "schedule": desired}
    try:
        set_cron(location, name, desired)
        if read_job(location, name) != expected:
            raise RuntimeError("Schedule readback mismatch")
    except Exception:
        # If the write itself timed out, confirm its effect before rollback.
        # Never replace an unrelated operator change or a changed target.
        observed = read_job(location, name)
        if observed == expected:
            set_cron(location, name, before["schedule"])
            if read_job(location, name) != before:
                raise RuntimeError("Scheduler rollback verification failed") from None
        elif observed != before:
            raise RuntimeError("Unexpected scheduler state, manual review required") from None
        raise
    print(f"Verified {urlsplit(job['httpTarget']['uri']).path} ({location}): {desired}, {TIME_ZONE}")


def one_job(matches, path):
    rows = [(loc, job) for loc, job in matches if urlsplit(job["httpTarget"]["uri"]).path.rstrip("/") == path]
    if len(rows) != 1:
        raise RuntimeError(f"Expected one existing {path} job, found {len(rows)}")
    location, job = rows[0]
    prefix = f"projects/{PROJECT}/locations/{location}/jobs/"
    if not job["name"].startswith(prefix) or not re.fullmatch(r"[A-Za-z0-9_-]+", job["name"][len(prefix):]):
        raise RuntimeError("Unexpected scheduler job identity")
    if job.get("timeZone") != TIME_ZONE or job.get("state") != "ENABLED":
        raise RuntimeError(f"Expected an enabled {path} job in Asia/Seoul")
    return location, job


def require_manual_github_clocks(root=None):
    root = Path(root) if root is not None else Path(__file__).resolve().parents[1]
    for name in ("caption-retry.yml", "youtube-fast-clock.yml"):
        workflow = (root / ".github" / "workflows" / name).read_text(encoding="utf-8")
        triggers = re.search(r"(?ms)^on:[ \t]*\n(.*?)(?=^[^\s#]|\Z)", workflow)
        # Fail closed on unrecognized event configuration (including inline YAML).
        # Both checked-in fallback workflows must be strictly manual.
        if not triggers or triggers.group(1).strip() != "workflow_dispatch:":
            raise RuntimeError(f"Automatic GitHub clock must be retired first: {name}")


def main():
    runtime = json.loads(gcloud("run", "services", "describe", SERVICE, "--region", REGION,
                                "--format=json(status.url,status.traffic)"))
    allowed_hosts = {urlsplit(runtime["status"]["url"]).hostname, "news.dsoom.com"}
    locations = gcloud("scheduler", "locations", "list", "--format=value(locationId)").split()
    if not locations:
        raise RuntimeError("No Cloud Scheduler locations returned")

    def find_jobs(location):
        jobs = json.loads(gcloud("scheduler", "jobs", "list", "--location", location,
                                 "--format=" + FIELDS))
        matches = []
        for job in jobs:
            target = job.get("httpTarget", {})
            uri = urlsplit(target.get("uri", ""))
            if (uri.scheme == "https" and uri.hostname and uri.hostname in allowed_hosts
                    and uri.path.rstrip("/") in (POLL, YOUTUBE) and target.get("httpMethod") == "POST"):
                if uri.netloc != uri.hostname or uri.query or uri.fragment:
                    raise RuntimeError("Unexpected scheduler URL")
                matches.append((location, job))
        return matches

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
        matches = [match for jobs in executor.map(find_jobs, locations) for match in jobs]
    poll_location, poll = one_job(matches, POLL)
    if poll.get("schedule") != SCHEDULE:
        raise RuntimeError("News/CEO schedule differs, left unchanged")
    print("Verified existing six-hour news/CEO schedule, unchanged.")
    sha = os.environ.get("GITHUB_SHA", "")
    if (os.environ.get("GITHUB_REPOSITORY") != "cocoadang/k-news"
            or os.environ.get("GITHUB_REF") != "refs/heads/main"
            or os.environ.get("GITHUB_EVENT_NAME") != "workflow_dispatch"
            or not re.fullmatch("[a-f0-9]{40}", sha)):
        return
    active = [t["revisionName"] for t in runtime["status"]["traffic"] if t.get("percent") == 100]
    if active != [SERVICE + "-gh-" + sha[:12]]:
        raise RuntimeError("Serving revision does not match this deployment")
    require_manual_github_clocks()
    location, job = one_job(matches, YOUTUBE)
    if job.get("schedule") not in ("0 3,9,15,21 * * *", "0 3-21/6 * * *", "0 3-23/6 * * *", RETRY_SCHEDULE, "*/30 * * * *"):
        raise RuntimeError("Unrecognized YouTube schedule, left unchanged")
    if float(job.get("attemptDeadline", "180s").removesuffix("s")) < 180:
        raise RuntimeError("YouTube deadline is too short, left unchanged")
    if job["schedule"] == "*/30 * * * *":
        print("Verified existing YouTube half-hour clock.")
        return
    change_schedule(location, job, RETRY_SCHEDULE)


if __name__ == "__main__":
    main()
