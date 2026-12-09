-- Anatomica PT 3.7 PILOTA. Eseguire una volta in SQL Editor.
-- Non usa né modifica le tabelle esistenti del gestionale amministrativo.
-- Solo dati fittizi: stato condiviso e autorizzazioni per campo da completare.
create schema if not exists pt37_private;
revoke all on schema pt37_private from public, anon, authenticated;
create table if not exists pt37_private.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 trainer text not null unique check (trainer in ('Stefano','Andrea','Lorenzo','Francesco','Sara','Michele','Celeste','Cecilia','Claudia','Tiziano'))
);
create table if not exists pt37_private.team_state (
 id integer primary key check (id=1), revision integer not null default 0,
 state jsonb not null
);
insert into pt37_private.team_state(id,state) values(1,
 '{"items":[],"requests":[],"leaves":{},"nextId":1,"nextRequestId":1,"clients":{},"colors":{"Stefano":"#70c58a","Andrea":"#65b5f6","Lorenzo":"#ffa653","Francesco":"#b69af4","Sara":"#f48fb1","Michele":"#42cfc4","Celeste":"#f4d34f","Cecilia":"#c6a18a","Claudia":"#b9d968","Tiziano":"#b6bec9"}}'::jsonb) on conflict (id) do nothing;
alter table pt37_private.members enable row level security;
alter table pt37_private.team_state enable row level security;
revoke all on all tables in schema pt37_private from public, anon, authenticated;
create or replace function public.pt37_read() returns jsonb
 language plpgsql security definer set search_path = '' as $$
declare n text; r pt37_private.team_state%rowtype;
begin
 select trainer into n from pt37_private.members where user_id=auth.uid();
 if n is null then raise exception 'Account non autorizzato' using errcode='42501'; end if;
 select * into strict r from pt37_private.team_state where id=1;
 return jsonb_build_object('trainer',n,'revision',r.revision,'state',r.state);
end; $$;
create or replace function public.pt37_save(expected_revision integer,new_state jsonb) returns jsonb
 language plpgsql security definer set search_path = '' as $$
declare n text; r pt37_private.team_state%rowtype; new_revision integer; k text; a jsonb; b jsonb;
begin
 select trainer into n from pt37_private.members where user_id=auth.uid();
 if n is null then raise exception 'Account non autorizzato' using errcode='42501'; end if;
 select * into strict r from pt37_private.team_state where id=1 for update;
 if r.revision<>expected_revision then return jsonb_build_object('ok',false,'revision',r.revision); end if;
 if new_state is null or jsonb_typeof(new_state) is distinct from 'object' or
 jsonb_typeof(new_state->'items') is distinct from 'array' or jsonb_typeof(new_state->'requests') is distinct from 'array' or
 jsonb_typeof(new_state->'clients') is distinct from 'object' or jsonb_typeof(new_state->'colors') is distinct from 'object' or
 jsonb_typeof(new_state->'leaves') is distinct from 'object' or jsonb_typeof(new_state->'nextId') is distinct from 'number' or
 jsonb_typeof(new_state->'nextRequestId') is distinct from 'number' or octet_length(new_state::text)>5000000 then
 raise exception 'Stato non valido'; end if;
 -- I profili clienti, le ferie e i colori altrui non possono essere modificati.
 if (new_state->'leaves'-n) is distinct from (r.state->'leaves'-n) or
 (new_state->'colors'-n) is distinct from (r.state->'colors'-n) then raise exception 'Modifica profilo altrui non autorizzata' using errcode='42501'; end if;
 for k in select jsonb_object_keys((r.state->'clients')||(new_state->'clients')) loop
  if k<>n and coalesce(new_state->'clients'->k,'[]'::jsonb) is distinct from coalesce(r.state->'clients'->k,'[]'::jsonb) then raise exception 'Cliente di un collega: modifica non autorizzata' using errcode='42501'; end if;
 end loop;
 -- Appuntamenti: inserimento per sé; modifica/eliminazione delle proprie sedute;
 -- trasferimenti tra colleghi conservano i dati della seduta. La conferma delle
 -- richieste e il controllo fine delle sostituzioni richiedono un secondo audit.
 for a in select value from jsonb_array_elements(r.state->'items') loop
  select value into b from jsonb_array_elements(new_state->'items') where value->'id'=a->'id' limit 1;
  if b is null then if a->>'t'<>n then raise exception 'Non puoi eliminare sedute altrui' using errcode='42501'; end if;
  elsif a is distinct from b and a->>'t'<>n then
   if b->>'t' is distinct from n or (a-'t'-'owner') is distinct from (b-'t'-'owner') then raise exception 'Modifica seduta altrui non autorizzata' using errcode='42501'; end if;
  end if;
 end loop;
 for b in select value from jsonb_array_elements(new_state->'items') loop
  if not exists(select 1 from jsonb_array_elements(r.state->'items') x where x->'id'=b->'id') and b->>'t' is distinct from n then raise exception 'Nuova seduta altrui non autorizzata' using errcode='42501'; end if;
 end loop;
 update pt37_private.team_state set state=new_state,revision=revision+1 where id=1 returning revision into new_revision;
 return jsonb_build_object('ok',true,'revision',new_revision);
end; $$;
revoke all on function public.pt37_read() from public,anon,authenticated;
revoke all on function public.pt37_save(integer,jsonb) from public,anon,authenticated;
grant execute on function public.pt37_read() to authenticated;
grant execute on function public.pt37_save(integer,jsonb) to authenticated;
-- DOPO aver creato i due utenti in Authentication > Users, associare gli UUID:
-- insert into pt37_private.members(user_id,trainer) values ('UUID-REALE','Stefano'),('UUID-REALE-2','Andrea');
