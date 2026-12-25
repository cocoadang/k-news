import unittest
from unittest.mock import patch

import youtube_fast_clock as clock


class ClockTests(unittest.TestCase):
    now = 1797770000000

    def test_scheduled_clock_is_retired_even_with_valid_deadline(self):
        for v in ("", "invalid", str(self.now-1), str(self.now+150000), str(self.now+clock.MAX_WINDOW_MS)):
            self.assertEqual(clock.mode_for("schedule", v, "", self.now), "off")
            self.assertEqual(clock.mode_for("schedule", v, str(self.now+clock.PROBE_WINDOW_MS), self.now), "off")
        self.assertEqual(clock.mode_for("workflow_dispatch", str(self.now+1_000_000),
                                        "", self.now), "manual_verify")

    def test_off_makes_no_google_calls(self):
        with patch.object(clock, "current_mode", return_value="off"), patch.object(clock, "CloudRead") as api, patch.object(clock, "service") as service:
            clock.main("execute")
            api.assert_not_called()
            service.assert_not_called()

    def test_manual_probe_calls_only_readiness_endpoint(self):
        with patch.object(clock, "current_mode", return_value="manual_verify"), \
             patch.object(clock, "service", return_value={"status":{"url":"https://news.dsoom.com"}}), \
             patch.object(clock, "CloudRead"), patch.object(clock, "find_poll", return_value={}), \
             patch.object(clock, "probe", return_value={"status":"not_ready"}) as probe, \
             patch.object(clock, "call_worker") as worker, patch("builtins.print"):
            clock.main("execute")
            probe.assert_called_once()
            worker.assert_not_called()

    def test_fast_worker_call_is_disallowed_before_request(self):
        with patch.object(clock.urllib.request, "build_opener") as opener:
            with self.assertRaisesRegex(RuntimeError, "retired"):
                clock.call_worker("https://news.dsoom.com", {"headers":{}}, False)
            opener.assert_not_called()

    def test_probe_copies_only_existing_auth_to_fixed_approved_service(self):
        source={"timeZone":"Asia/Seoul","state":"ENABLED","httpTarget":{
            "uri":"https://news.dsoom.com/api/jobs/poll","httpMethod":"POST",
            "headers":{"X-CRON-SECRET":"fixture","Cookie":"not copied"}}}
        target=clock.approved_target(source,"https://service.run.app")
        self.assertEqual(target["uri"],"https://news.dsoom.com/api/jobs/youtube-fast")
        self.assertEqual(target["headers"],{"x-cron-secret":"fixture"})
        source["httpTarget"]["uri"]+="?secret=x"
        with self.assertRaises(RuntimeError):
            clock.approved_target(source,"https://service.run.app")
