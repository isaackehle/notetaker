-- Notetaker schema. Apply out-of-band: `supabase db push` or SQL migration.
-- Multitenancy: every table carries tenant_id; parentId references notes
-- within the same tenant.

create table if not exists tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  parent_id uuid references notes (id),
  title text not null check (char_length(title) between 1 and 200),
  content text not null check (content <> ''),
  tags text[] not null default '{}',
  author text not null, -- normalized team member name (demo identity)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Parent must be in the same tenant (design doc: enforced at storage).
-- CHECK constraints cannot contain subqueries in Postgres, so enforce with a trigger.
create or replace function notes_enforce_same_tenant_parent()
returns trigger
language plpgsql
as $$
begin
  if new.parent_id is not null then
    if not exists (
      select 1 from notes p
      where p.id = new.parent_id and p.tenant_id = new.tenant_id
    ) then
      raise exception 'parentId must reference an existing note in the same tenant';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists notes_same_tenant_parent on notes;
create trigger notes_same_tenant_parent
  before insert or update of parent_id, tenant_id on notes
  for each row
  execute function notes_enforce_same_tenant_parent();

create index if not exists notes_tenant_created_idx on notes (tenant_id, created_at desc);
create index if not exists notes_tenant_author_idx on notes (tenant_id, author);
create index if not exists notes_tenant_parent_idx on notes (tenant_id, parent_id);
create index if not exists notes_tags_idx on notes using gin (tags);

-- Team members: every distinct author seen in a tenant (demo model).
-- Materialized as a view so names stay unique per tenant by construction.
create or replace view team_members as
  select
    author as name,
    tenant_id
  from notes
  group by author, tenant_id;