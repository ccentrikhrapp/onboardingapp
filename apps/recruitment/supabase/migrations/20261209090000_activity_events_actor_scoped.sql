-- A plain TA could previously see every event on an application they could
-- open (any event, by any actor) — the Activity Timeline redesign requires
-- a TA to see only their own actions; admin/admin_ta/hr keep seeing
-- everything, same as they do for the application itself. System-generated
-- events (no actor_profile_id) stay visible to anyone who can read the
-- application, since they aren't "someone else's" activity to hide.
drop policy application_events_select on application_events;
create policy application_events_select on application_events
  for select using (
    can_read_application(application_id)
    and (
      current_role_name() in ('admin', 'admin_ta', 'hr')
      or actor_profile_id = auth.uid()
      or actor_profile_id is null
    )
  );
