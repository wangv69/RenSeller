import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])).href)
const db = new PGlite()

async function run(file) {
  await db.exec(await readFile(new URL(file, import.meta.url), 'utf8'))
}

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, raw_app_meta_data jsonb);
    create function auth.jwt() returns jsonb language sql stable as
      $$ select current_setting('request.jwt.claims', true)::jsonb $$;
    create function auth.uid() returns uuid language sql stable as
      $$ select (auth.jwt()->>'sub')::uuid $$;
    create publication supabase_realtime;
    create table public.messaging_members (id uuid primary key);
    create table public.profiles (id uuid primary key, display_name text);
    create table public.listings (
      id bigint primary key, seller_id uuid not null, price numeric(10,2) not null, name text not null
    );
  `)
  await run('../migrations/202610160002_direct_messages.sql')
  await run('../migrations/202611130002_purchases.sql')
  await run('../migrations/202611180001_fake_wallet_transactions.sql')
  await db.exec(`
    insert into auth.users values
      ('00000000-0000-0000-0000-000000000001', '{"group":"user","role":"admin"}'),
      ('00000000-0000-0000-0000-000000000002', '{"group":"admin"}'),
      ('00000000-0000-0000-0000-000000000003', '{"group":"user"}');
    insert into public.listings
      select i, '00000000-0000-0000-0000-000000000002', 10, 'Listing ' || i
      from generate_series(1, 5) as i;
    update public.listings set price = 1000 where id = 5;
    set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
    select public.start_purchase(1);
    select public.start_purchase(2);
  `)
  await run('../migrations/202611290001_fake_money_setting.sql')
  await run('../migrations/202611300001_fake_money_account_group.sql')
  await run('./fake_money_setting.sql')
  console.log('Fake money settings integration tests passed.')
} catch (error) {
  console.error(error.message, error.where ?? '')
  process.exitCode = 1
} finally {
  await db.close()
}

