-- jobs.created_by was never actually populated on insert (the column existed
-- but nothing set it, client-side or server-side) — every job's "posted by"
-- was silently null. Default it to the inserting user's own id, the same
-- pattern already used elsewhere for *_by/actor columns; existing jobs are
-- left as-is (we have no way to know who really created them).
alter table jobs alter column created_by set default auth.uid();
