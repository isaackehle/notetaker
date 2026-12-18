-- Tenant API keys: the server-verified credential that yields the tenant.
-- Clients send the key in the `x-api-key` header; the server stores only its
-- sha-256 hash and resolves tenant_id from the matched row. Keys are issued
-- out-of-band (bun run provision), never auto-created from request input.
-- Idempotent — safe to re-apply on every bootstrap.

create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  key_hash text not null unique, -- sha-256 hex of the API key; plaintext is never stored
  label text not null default '', -- free-form note about what the key is for
  created_at timestamptz not null default now()
);

-- Postgres does not index foreign key columns automatically.
create index if not exists api_keys_tenant_idx on api_keys (tenant_id);
