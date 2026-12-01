"""Change only the cron of the existing K-news Cloud Scheduler HTTP job."""
import concurrent.futures
import json
import subprocess
from urllib.parse import urlsplit

PROJECT = "gen-lang-client-0064554427"
SERVICE = "spacex-intelligence-news-monitor"
REGION = "asia-south1"
SCHEDULE = "5,25 1-22/3 * * *"
TIME_ZONE = "Asia/Seoul"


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


def main():
    service_url = gcloud("run", "services", "describe", SERVICE,
                         "--region", REGION, "--format=value(status.url)").strip()
    allowed_hosts = {urlsplit(service_url).hostname, "news.dsoom.com"}
    locations = gcloud("scheduler", "locations", "list",
                       "--format=value(locationId)").split()
    if not locations:
        raise RuntimeError("No Cloud Scheduler locations returned")

    def find_jobs(location):
        jobs = json.loads(gcloud("scheduler", "jobs", "list", "--location", location,
                                 "--format=json(name,schedule,timeZone,state,httpTarget.uri,httpTarget.httpMethod)"))
        for job in jobs:
            target = job.get("httpTarget", {})
            uri = urlsplit(target.get("uri", ""))
            if (uri.scheme == "https" and uri.hostname in allowed_hosts
                    and uri.path.rstrip("/") == "/api/jobs/poll"
                    and target.get("httpMethod") == "POST"):
                yield location, job

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
        matches = [match for jobs in executor.map(lambda location: list(find_jobs(location)), locations)
                   for match in jobs]
    if len(matches) != 1:
        raise RuntimeError(f"Expected one existing K-news poll job, found {len(matches)}")
    location, job = matches[0]
    if job.get("timeZone") != TIME_ZONE or job.get("state") != "ENABLED":
        raise RuntimeError("Expected an enabled K-news poll job in Asia/Seoul")
    if job.get("schedule") == SCHEDULE:
        print("K-news collection schedule already verified.")
        return

    name = job["name"].rsplit("/", 1)[-1]
    gcloud("scheduler", "jobs", "update", "http", name, "--location", location,
           "--schedule", SCHEDULE)
    actual = json.loads(gcloud("scheduler", "jobs", "describe", name, "--location", location,
                               "--format=json(schedule,timeZone,state,httpTarget.uri,httpTarget.httpMethod)"))
    if (actual.get("schedule") != SCHEDULE or actual.get("timeZone") != TIME_ZONE
            or actual.get("state") != "ENABLED" or actual.get("httpTarget") != job["httpTarget"]):
        raise RuntimeError("Cloud Scheduler verification did not match the expected settings")
    print(f"Verified K-news poll job ({location}): {SCHEDULE}, {TIME_ZONE}")


if __name__ == "__main__":
    main()
