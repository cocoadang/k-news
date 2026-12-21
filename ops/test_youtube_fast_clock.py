import os
import unittest
from unittest.mock import patch

import youtube_fast_clock as clock

class FastClockTest(unittest.TestCase):
    def test_gate_is_default_off_and_manual_never_runs_work(self):
        self.assertEqual(clock.mode_for("schedule","","",1000),"off")
        self.assertEqual(clock.mode_for("workflow_dispatch","9999999999999","",1000),"manual_verify")
        self.assertEqual(clock.mode_for("pull_request","","",1000),"off")

    @patch.dict(os.environ, {"ACTIONS_ID_TOKEN_REQUEST_URL":"https://token.actions.githubusercontent.com/request?api-version=2",
                             "ACTIONS_ID_TOKEN_REQUEST_TOKEN":"synthetic",
                             "GITHUB_RUN_ATTEMPT":"2"})
    def test_reruns_are_off_and_readonly_probe_has_only_dedicated_origin(self):
        self.assertEqual(clock.current_mode(),"off")
        with patch.object(clock,"current_mode",return_value="manual_verify"), patch.object(clock,"fetch_json",side_effect=[{"value":"a.b.c"},{"status":"not_ready"}]) as fetch:
            self.assertEqual(clock.execute("manual_verify"),{"status":"not_ready"})
        issued,posted=(call.args[0] for call in fetch.call_args_list)
        self.assertIn("audience=https%3A%2F%2Fnews.dsoom.com",issued.full_url)
        self.assertEqual(posted.full_url,clock.TARGET)
        self.assertEqual(posted.headers["X-knews-fast-probe"],"1")
        self.assertNotIn("X-cron-secret",posted.headers)
