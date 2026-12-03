-- Keep the ledger if an old browser tab writes a workspace without the finance field.
create function public.nestivity_keep_finance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.payload ? 'finance' and not (new.payload ? 'finance') then
    new.payload := new.payload || jsonb_build_object('finance', old.payload->'finance');
  end if;
  return new;
end;
$$;

revoke all on function public.nestivity_keep_finance() from public, anon, authenticated;
create trigger nestivity_keep_finance
before update of payload on public.nestivity_workspaces
for each row execute function public.nestivity_keep_finance();
