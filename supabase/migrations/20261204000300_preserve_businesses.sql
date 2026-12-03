-- Preserve business profiles when an older browser tab saves a workspace without them.
create function public.nestivity_keep_businesses()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.payload ? 'businesses' and not (new.payload ? 'businesses') then
    new.payload := new.payload || jsonb_build_object('businesses', old.payload->'businesses');
  end if;
  return new;
end;
$$;

revoke all on function public.nestivity_keep_businesses() from public, anon, authenticated;
create trigger nestivity_keep_businesses
before update of payload on public.nestivity_workspaces
for each row execute function public.nestivity_keep_businesses();
