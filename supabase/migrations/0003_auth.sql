-- Auth tables for simple user registration and team association
-- Migration 0003: teams and team_members tables

-- Teams table: stores team information
create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- Team members table: associates users with teams
-- Drop the 0001 team_members view (distinct note authors) if it still exists;
-- conditional on relkind so re-applying over the table is a no-op.
do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'team_members' and c.relkind = 'v'
  ) then
    drop view team_members;
  end if;
end
$$;

create table if not exists team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams (id),
  name text not null,
  created_at timestamptz not null default now(),
  constraint team_members_unique_team_name unique (team_id, name)
);

-- Indexes for team lookups
create index if not exists team_members_team_id_idx on team_members (team_id);
create index if not exists team_members_name_idx on team_members (name);

-- Team member view: returns team members with team information
create or replace view team_member_info as
  select
    tm.id,
    tm.team_id,
    tm.name,
    t.name as team_name,
    tm.created_at
  from team_members tm
  join teams t on tm.team_id = t.id;