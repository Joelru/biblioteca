-- Ejecuta este script una sola vez en el SQL Editor de tu proyecto en Supabase.
-- Crea la tabla "books" para almacenar los libros y sus páginas en formato JSONB.

create table if not exists public.books (
  id text primary key,
  title text not null,
  subtitle text not null default '',
  cover_color text not null default '#1e3a5f',
  cover_style text not null default 'cloth',
  paper_style text not null default 'lined',
  pages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.books enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.books to anon, authenticated;

drop policy if exists "Acceso publico a biblioteca" on public.books;
create policy "Acceso publico a biblioteca"
  on public.books
  for all
  to anon, authenticated
  using (true)
  with check (true);
