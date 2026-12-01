-- A3: sesuaikan field agent task dengan sales supervisor (Supabase, tabel a3_tasks saja).
-- Aturan: Mariani -> Zefanya, Aurelia -> Satya, Yohanes -> Samuel.
-- Jalankan manual di Supabase SQL Editor bila data belum disesuaikan.
-- Tidak menyentuh tabel A1 maupun A2.

begin;

update public.a3_tasks set field_agent_id = '4f8d293b-4828-4213-9a26-802b239104af'::uuid, updated_at = now()
 where id = '2ab5cb1d-fbbb-42cf-b18f-3b2b9a8a1e70'::uuid;

update public.a3_tasks set field_agent_id = 'b15bc1d4-e0fe-4954-bd05-a0f576e87d52'::uuid, updated_at = now()
 where id = '2fadc327-dc4e-44e3-9c39-1434eb6dee67'::uuid;

update public.a3_tasks set field_agent_id = '4452e239-95ea-4337-8cf5-40bee81293e9'::uuid, updated_at = now()
 where id = 'f88e97f5-ec0f-4584-b15b-dd852e41ec84'::uuid;

update public.a3_tasks set field_agent_id = '4f8d293b-4828-4213-9a26-802b239104af'::uuid, updated_at = now()
 where id = '78e1ccb2-6b22-4379-a03b-784de3340a0d'::uuid;

update public.a3_tasks set field_agent_id = 'b15bc1d4-e0fe-4954-bd05-a0f576e87d52'::uuid, updated_at = now()
 where id = '50612ddb-3f57-40e1-af80-c1ac37a85c2e'::uuid;

update public.a3_tasks set field_agent_id = '4f8d293b-4828-4213-9a26-802b239104af'::uuid, updated_at = now()
 where id = 'e6bdb7a9-6017-46a7-bdf5-d314006ce68e'::uuid;

update public.a3_tasks set field_agent_id = '4452e239-95ea-4337-8cf5-40bee81293e9'::uuid, updated_at = now()
 where id = 'f7f64096-28aa-4f26-9ecd-01a1ae558dae'::uuid;

-- Task yang dulu dipegang Manager (Kentson) dan company-nya milik Zefanya/Samuel.
update public.a3_tasks set field_agent_id = '4452e239-95ea-4337-8cf5-40bee81293e9'::uuid, updated_at = now()
 where id = 'd9d8ad32-a539-4b93-bbba-f44e829c74b1'::uuid;

update public.a3_tasks set field_agent_id = '4f8d293b-4828-4213-9a26-802b239104af'::uuid, updated_at = now()
 where id = '229e5e77-0c06-4d23-b7e2-89f2899fdeff'::uuid;

update public.a3_tasks set field_agent_id = '4452e239-95ea-4337-8cf5-40bee81293e9'::uuid, updated_at = now()
 where id = '5f627831-2134-4e10-83ea-71588e3fdc2c'::uuid;

update public.a3_tasks set field_agent_id = '4f8d293b-4828-4213-9a26-802b239104af'::uuid, updated_at = now()
 where id = 'b4d56121-189f-4eeb-bb3c-6435f319b9b9'::uuid;

commit;
