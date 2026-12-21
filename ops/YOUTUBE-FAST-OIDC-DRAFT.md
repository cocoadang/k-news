# Isolated YouTube fast clock: validation only

This draft does not change the normal six-hour collect/poll path, IAM, scheduler resources, runtime gate values, or cron timing. The optional dedicated job no longer lists Scheduler resources, impersonates a service account, or reads/reuses poll secrets. The legacy poll endpoint and scheduled summaries retain their existing verifier and cannot consume these GitHub tokens.

Legacy shared-secret activation is explicitly unavailable in this draft, even through a manual deploy selection. Preserving or disabling existing settings remains separate. Any future enable path requires a separate review and authorization.

After independent review and separate release authorization:
1. Keep runtime fast lane disabled. Verify manual dispatch yields a read-only authenticated receipt (`not_ready` is expected while disabled) with no new state changes.
2. Separately authorize a short existing probe-window configuration, then observe an actual first-attempt GitHub `schedule` at minute 07 or 37. Check the trigger in Actions and the no-work receipt. Manual dispatch cannot establish this. Keep the worker disabled; if a probe is configured, it takes precedence over the work clock.
3. Only if separately approved, set matching future app and workflow deadlines, at most 48 hours, and remove/expire the no-work probe window before expecting work. Do not modify the six-hour job or legacy secrets. Configuration disabled, mismatch, invalid identity, or JWKS failure never runs work.
4. Verify one naturally arriving exact video ID from discovery, to independently verified transcript, to public published summary. A successful no-work receipt proves only caller access. It does not prove transcript availability or promise a published summary.

Rollback: turn off the fast gate or let both deadlines lapse; never extend or restart the pilot without approval. Durable run IDs are checkpointed under the existing worker lock before outbound work; retry/replay is not a fresh work authorization.
