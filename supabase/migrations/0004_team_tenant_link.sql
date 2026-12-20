-- Migration 0004: link teams to tenants for tenant-scoped member rosters
--
-- Adds a tenant_id FK to teams so GET /members can return only the
-- requesting tenant's members.

-- Conditional add so re-applying over the column is a no-op.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_name = 'teams' and column_name = 'tenant_id'
  ) then
    alter table teams add column tenant_id uuid references tenants (id);
  end if;
end
$$;

-- Existing teams (from registration before this migration) have no tenant
-- association; that's fine — they simply won't appear in any tenant-scoped
-- /members call until explicitly linked.

create index if not exists teams_tenant_id_idx on teams (tenant_id);
