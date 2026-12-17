-- Engagement score: count "came to the show" once per fan per show.
-- A group buyer's tickets each get scanned at the door, which created one check_in per ticket
-- and multiplied their score (8 tickets = 8 x 30 points for one show).
-- mc_refresh_core() lives only in the database, so this patches its scoring step in place.
DO $$
DECLARE
  def text := pg_get_functiondef('public.mc_refresh_core()'::regprocedure);
  old_part text := E'    FROM "FanActivity" GROUP BY "fanId"\n  ) sub';
  new_part text := E'    FROM (\n      SELECT "fanId", type, "occurredAt" FROM "FanActivity" WHERE type <> \'check_in\'\n      UNION ALL\n      -- one check_in per show, however many of their tickets were scanned\n      SELECT "fanId", \'check_in\', min("occurredAt") FROM "FanActivity" WHERE type = \'check_in\'\n      GROUP BY "fanId", coalesce("showId", id)\n    ) a GROUP BY "fanId"\n  ) sub';
BEGIN
  IF position(new_part IN def) > 0 THEN
    RAISE NOTICE 'mc_refresh_core already scores one check_in per show';
  ELSIF position(old_part IN def) = 0 THEN
    RAISE EXCEPTION 'mc_refresh_core scoring step not found; not changed';
  ELSE
    EXECUTE replace(def, old_part, new_part);
  END IF;
END $$;

-- Recalculate scores now rather than waiting for the next refresh.
UPDATE "Fan" f SET score = round(sub.s::numeric, 1)
FROM (
  SELECT "fanId", sum(
    CASE type WHEN 'check_in' THEN 30 WHEN 'ticket_order' THEN 20 WHEN 'merch_order' THEN 15
              WHEN 'registration' THEN 5 WHEN 'vote' THEN 3 ELSE 1 END
    * exp(-extract(epoch FROM (now() - "occurredAt")) / 86400.0 / 365.0)) AS s
  FROM (
    SELECT "fanId", type, "occurredAt" FROM "FanActivity" WHERE type <> 'check_in'
    UNION ALL
    SELECT "fanId", 'check_in', min("occurredAt") FROM "FanActivity" WHERE type = 'check_in'
    GROUP BY "fanId", coalesce("showId", id)
  ) a GROUP BY "fanId"
) sub
WHERE sub."fanId" = f.id AND f.score IS DISTINCT FROM round(sub.s::numeric, 1);
