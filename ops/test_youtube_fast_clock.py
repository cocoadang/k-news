import unittest
from unittest.mock import patch

import youtube_fast_clock as clock


class ClockTests(unittest.TestCase):
    now = 1797770000000

    def test_schedule_deadline_expired_missing_and_malformed_are_off(self):
        for v in ("", "invalid", str(self.now-1), str(self.now+149999), str(self.now+clock.MAX_WINDOW_MS+1)):
            self.assertEqual(clock.mode_for("schedule", v, "", self.now), "off")
        self.assertEqual(clock.mode_for("schedule", str(self.now+150000), "", self.now), "run")
        self.assertEqual(clock.mode_for("schedule", str(self.now+clock.MAX_WINDOW_MS), "", self.now), "run")

    def test_scheduled_probe_cannot_select_work_even_when_run_enabled(self):
        self.assertEqual(clock.mode_for("schedule", str(self.now+1_000_000),
                                        str(self.now+clock.PROBE_WINDOW_MS), self.now), "schedule_verify")
        self.assertEqual(clock.mode_for("workflow_dispatch", str(self.now+1_000_000),
                                        "", self.now), "manual_verify")

    def test_off_makes_no_google_calls(self):
        with patch.object(clock, "current_mode", return_value="off"), patch.object(clock, "CloudRead") as api, patch.object(clock, "service") as service:
            clock.main("execute")
            api.assert_not_called()
            service.assert_not_called()

    def test_manual_and_schedule_probe_make_only_explicit_probe(self):
        for mode in ("manual_verify","schedule_verify"):
            with self.subTest(mode=mode), patch.object(clock, "current_mode", return_value=mode), \
                 patch.object(clock, "service", return_value={"status":{"url":"https://news.dsoom.com"}}), \
                 patch.object(clock, "CloudRead"), patch.object(clock, "find_poll", return_value={}), \
                 patch.object(clock, "probe", return_value={"status":"not_ready"}) as probe, \
                 patch.object(clock, "call_worker") as worker, patch("builtins.print"):
                clock.main("execute")
                probe.assert_called_once()
                worker.assert_not_called()

    def test_expiry_rechecked_after_cloud_read(self):
        with patch.object(clock, "current_mode", side_effect=["run","off"]), \
             patch.object(clock, "service", return_value={"status":{"url":"https://news.dsoom.com"}}), \
             patch.object(clock, "CloudRead"), patch.object(clock, "find_poll", return_value={}), \
             patch.object(clock, "call_worker") as worker:
            clock.main("execute")
            worker.assert_not_called()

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
