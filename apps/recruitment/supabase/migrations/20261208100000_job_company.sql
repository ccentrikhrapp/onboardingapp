-- Every job posting belongs to one of the two group companies. Enforced as
-- required in the app (CreateJobDrawer) for every new or edited posting, but
-- left null at the DB level for jobs that already existed before this
-- column was added — there's no reliable signal in the existing data for
-- which company an already-published job belongs to, so TAs are asked to
-- classify those the next time they open/edit them, rather than having one
-- silently guessed for them. The jobs list surfaces unclassified postings
-- so they don't go unnoticed.
alter table jobs add column if not exists company text
  check (company in ('Ccentrik Infotech', 'Ccentrik Global'));
