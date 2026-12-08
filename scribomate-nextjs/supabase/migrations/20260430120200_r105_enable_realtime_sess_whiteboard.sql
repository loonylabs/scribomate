-- R105 — Enable Realtime on sess_whiteboard
--
-- Replaces the 2s polling loop in conversation/page.tsx (R103-cleanup leftover).
-- During pipeline runs the story-phase child jobs write conversation messages into
-- sess_whiteboard; the client needs them live. RLS policy
-- `sess_whiteboard_select` (user_id = auth.uid()) is already in place and is
-- respected by Supabase Realtime automatically.

ALTER TABLE public.sess_whiteboard REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sess_whiteboard;
