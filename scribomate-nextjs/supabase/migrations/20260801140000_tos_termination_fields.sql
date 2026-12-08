-- Terminating the contract of a user who does not accept changed terms.
--
-- The chosen route: a user who declines is given notice with a
-- reasonable period, not locked out. Termination is the milder option — it ends
-- the contract on a date instead of barring access, so until that date the user
-- keeps working and spends the credits they paid for. Whatever is left on the
-- day is refunded. The right to give notice is already in the terms (§ 13), as
-- is the procedure, modelled there for discontinuing the service.
--
-- Two timestamps, because they answer different questions:
--
--   notified_at — when we told them. The period runs from RECEIPT, not from
--                 login. A user who does not sign in for six months would
--                 otherwise never learn of it, their contract would run on
--                 indefinitely, and any change would be blocked by them. It is
--                 also the only evidence that notice was given at all.
--   effective_at — the calendar date the contract ends. One date for everyone
--                 rather than a period per person starting at their own login,
--                 which is both fairer to explain and far simpler to operate.
--
-- Accepting the terms clears both: the notice is withdrawn, nothing expires.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS tos_termination_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS tos_termination_effective_at timestamptz;

COMMENT ON COLUMN user_profiles.tos_termination_notified_at IS
  'When notice of termination was sent. Start of the notice period — it runs from receipt, not from the next login — and the evidence that notice was given.';
COMMENT ON COLUMN user_profiles.tos_termination_effective_at IS
  'Date the contract ends for a user who has not accepted the current terms. NULL means no notice is running. Cleared when the user accepts.';

-- Two questions are asked of this: who still needs notice, and whose term is up.
CREATE INDEX IF NOT EXISTS idx_user_profiles_termination_due
  ON user_profiles (tos_termination_effective_at)
  WHERE tos_termination_effective_at IS NOT NULL;
