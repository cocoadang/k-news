import copy
import json
import os
import unittest
from unittest.mock import patch

import update_collection_schedule as clock


class YouTubeClockTests(unittest.TestCase):
    def setUp(self):
        sha = "a" * 40
        self.env = dict(GITHUB_SHA=sha, GITHUB_EVENT_NAME="workflow_dispatch",
                        GITHUB_REPOSITORY="cocoadang/k-news", GITHUB_REF="refs/heads/main")
        self.service = {"status": {"url": "https://news.run.app",
                                   "traffic": [{"revisionName": clock.SERVICE + "-gh-" + sha[:12], "percent": 100}]}}
        self.location = "asia-northeast3"
        self.poll = self.job("poll", clock.POLL, clock.SCHEDULE)
        self.episodes = self.job("videos", clock.YOUTUBE, "0 3,9,15,21 * * *")
        self.jobs = [self.poll, self.episodes]
        self.updates = []
        self.error = None

    def job(self, name, path, schedule):
        return {"name": f"projects/{clock.PROJECT}/locations/{self.location}/jobs/{name}",
                "httpTarget": {"uri": "https://news.run.app" + path, "httpMethod": "POST"},
                "state": "ENABLED", "timeZone": "Asia/Seoul", "schedule": schedule, "attemptDeadline": "180s"}

    def gcloud(self, *args):
        if args[:3] == ("run", "services", "describe"):
            return json.dumps(self.service)
        if args[:3] == ("scheduler", "locations", "list"):
            return self.location
        if args[:3] == ("scheduler", "jobs", "list"):
            return json.dumps(self.jobs)
        if args[:3] == ("scheduler", "jobs", "describe"):
            return json.dumps(next(job for job in self.jobs if job["name"].endswith("/" + args[3])))
        self.assertEqual(args[:-1], ("scheduler", "jobs", "update", "http", "videos",
                                    "--location", self.location, "--schedule"))
        self.updates.append(args[-1])
        if self.error == "forbidden":
            raise RuntimeError("Permission denied")
        self.episodes["schedule"] = args[-1]
        if self.error == "timeout":
            self.error = None
            raise RuntimeError("Timeout")

    def activate(self):
        with patch.dict(os.environ, self.env, clear=True), patch.object(clock, "gcloud", self.gcloud):
            clock.main()

    def test_one_youtube_cron_only_and_repeat_is_read_only(self):
        poll = copy.deepcopy(self.poll)
        self.activate()
        self.activate()
        self.assertEqual(self.updates, ["0,30 * * * *"])
        self.assertEqual(self.poll, poll)

    def test_block_wrong_service_schedule_or_deadline(self):
        for target, field, value in ((self.episodes, "attemptDeadline", "150s"),
                                      (self.episodes, "state", "PAUSED"), (self.episodes, "timeZone", "UTC"),
                                      (self.episodes, "schedule", "0 * * * *"), (self.poll, "schedule", "0 7 * * *"),
                                      (self.service["status"], "traffic", [])):
            with self.subTest(field=field), patch.dict(target, {field: value}), self.assertRaises(RuntimeError):
                self.activate()
        self.assertEqual(self.updates, [])

    def test_duplicate_or_changed_target_is_ignored(self):
        self.jobs.append(self.job("duplicate", clock.YOUTUBE, self.episodes["schedule"]))
        with self.assertRaises(RuntimeError):
            self.activate()
        self.jobs.pop()
        self.episodes["httpTarget"]["uri"] = "https://news.run.app.evil/api/jobs/youtube-summaries"
        with self.assertRaises(RuntimeError):
            self.activate()
        self.assertEqual(self.updates, [])

    def test_non_manual_trigger_cannot_activate(self):
        self.env["GITHUB_EVENT_NAME"] = "push"
        self.activate()
        self.assertEqual(self.updates, [])

    def test_uncertain_update_is_read_back_then_rolled_back(self):
        previous = self.episodes["schedule"]
        self.error = "timeout"
        with self.assertRaisesRegex(RuntimeError, "Timeout"):
            self.activate()
        self.assertEqual(self.updates, [clock.RETRY_SCHEDULE, previous])
        self.assertEqual(self.episodes["schedule"], previous)

    def test_denial_does_not_trigger_other_mutations(self):
        self.error = "forbidden"
        with self.assertRaisesRegex(RuntimeError, "Permission denied"):
            self.activate()
        self.assertEqual(self.updates, [clock.RETRY_SCHEDULE])
