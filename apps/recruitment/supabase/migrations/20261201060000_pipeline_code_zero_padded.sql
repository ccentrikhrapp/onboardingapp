-- 20261007200000_reset_business_ids_zero_padded.sql zero-padded candidate_code,
-- job_code and application_code (CAN-00001, JOB-00001, APP-00001) but missed
-- pipeline_code_seq's default, which kept generating PIP-1, PIP-2, ... —
-- inconsistent with every other business ID in the app. This brings it in
-- line, the same way that migration did for the other three.
alter table public.pipeline_candidates alter column pipeline_code set default ('PIP-' || lpad(nextval('public.pipeline_code_seq')::text, 5, '0'));
