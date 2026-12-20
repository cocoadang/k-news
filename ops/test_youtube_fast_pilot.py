import copy
import unittest
from unittest.mock import patch

import youtube_fast_pilot as pilot


class PilotTests(unittest.TestCase):
    parent = f"projects/{pilot.PROJECT}/locations/{pilot.REGION}"
    name = f"{parent}/jobs/{pilot.JOB}"
    old_secret = "fixture-test-value"
    source = {"timeZone": "Asia/Seoul", "state": "ENABLED", "httpTarget":
              {"uri": "https://news.dsoom.com/api/jobs/poll", "httpMethod": "POST",
               "headers": {"X-Cron-Secret": old_secret, "Cookie": "never copy"}}}
    target = {"uri": "https://news.dsoom.com/api/jobs/youtube-fast", "httpMethod": "POST",
              "headers": {"x-cron-secret": old_secret}}
    stable = {"spec": {"template": {"spec": {"containers": [{"env": []}]}}},
              "status": {"url": "https://news.dsoom.com", "traffic": [{"revisionName": "v1", "percent": 100}],
                         "latestReadyRevisionName": "v1", "latestCreatedRevisionName": "v1"}}

    def job(self, state):
        return {"state": state, "name": self.name, "schedule": pilot.CRON, "timeZone": "Asia/Seoul",
                "attemptDeadline": "180s", "httpTarget": copy.deepcopy(self.target)}

    def test_auth_only_copy(self):
        self.assertEqual(self.target, pilot.approved_target(self.source, "https://run.example"))
        bad = copy.deepcopy(self.source)
        bad["httpTarget"]["uri"] = "https://news.dsoom.com/api/jobs/poll?secret=fixture"
        with self.assertRaises(RuntimeError):
            pilot.approved_target(bad, "https://run.example")

    def test_rejects_job_drift(self):
        job = self.job("PAUSED")
        for key, value in (("schedule", "* * * * *"), ("retryConfig", {"retryCount": 1}),
                           ("httpTarget", {**self.target, "uri": "https://other.example/api/jobs/youtube-fast"})):
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                pilot.verify_job({**job, key: value}, self.name, self.target, "PAUSED")
        pilot.verify_job(job, self.name, self.target, "PAUSED")

    def simulate(self, mode, enabled=False, missing_permission=False):
        stable = copy.deepcopy(self.stable)
        if enabled:
            stable["spec"]["template"]["spec"]["containers"][0]["env"] = [{"name": pilot.FLAG, "value": "true"}]
        calls = []
        state = None if mode in {"prepare", "verify"} else ("ENABLED" if mode == "stop" else "PAUSED")

        class FakeCloud:
            def permission_probe(inner):
                if missing_permission:
                    raise RuntimeError("permission missing")

            def call(inner, url, body=None, missing=False):
                nonlocal state
                calls.append((url, body is not None))
                if url.endswith(":pause"):
                    state = "PAUSED"
                elif url.endswith(":resume"):
                    state = "ENABLED"
                elif body is not None:
                    self.assertEqual(url, pilot.BASE + self.parent + "/jobs")
                    self.assertEqual((body["name"], body["httpTarget"]), (self.name, self.target))
                    state = "ENABLED"
                return self.job(state) if state else None

        with patch.object(pilot, "Scheduler", FakeCloud), patch.object(pilot, "verify_context"), \
             patch.object(pilot, "service", return_value=stable), patch.object(pilot, "find_poll", return_value=(self.parent, self.target)), \
             patch.object(pilot, "probe") as check, patch.object(pilot.dt, "datetime") as timer, patch("builtins.print"):
            timer.now.return_value.minute = 0
            try:
                pilot.main(mode)
            except RuntimeError:
                return calls, check.call_count, False
            return calls, check.call_count, True

    def test_verify_has_no_mutations_and_missing_permission_fails_closed(self):
        good = self.simulate("verify")
        self.assertTrue(good[2])
        self.assertFalse(any(write for _, write in good[0]))
        self.assertEqual(self.simulate("verify", missing_permission=True), ([], 0, False))

    def test_prepare_only_sibling_while_disabled(self):
        calls, _, ok = self.simulate("prepare")
        self.assertTrue(ok)
        self.assertEqual([url for url, write in calls if write],
                         [pilot.BASE + self.parent + "/jobs", pilot.BASE + self.name + ":pause"])
        calls, _, ok = self.simulate("prepare", enabled=True)
        self.assertFalse(ok)
        self.assertFalse(any(write for _, write in calls))

    def test_resume_requires_enabled_and_read_only_probe(self):
        calls, probes, ok = self.simulate("resume", enabled=True)
        self.assertTrue(ok)
        self.assertEqual(probes, 1)
        self.assertEqual([url for url, write in calls if write], [pilot.BASE + self.name + ":resume"])
        self.assertFalse(self.simulate("resume", enabled=False)[2])

    def test_stop_only_exact_sibling(self):
        calls, probes, ok = self.simulate("stop", enabled=True)
        self.assertTrue(ok)
        self.assertEqual(probes, 0)
        self.assertEqual([url for url, write in calls if write], [pilot.BASE + self.name + ":pause"])
