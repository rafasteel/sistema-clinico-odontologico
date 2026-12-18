-- Consolidar políticas permisivas de storage.objects para conservar una única política por acción.
drop policy if exists etapa1_logos_lectura on storage.objects;
drop policy if exists etapa1_logos_escritura on storage.objects;
drop policy if exists etapa1_logos_actualizacion on storage.objects;
drop policy if exists etapa1_logos_eliminacion on storage.objects;

alter policy fase5_select on storage.objects
    using (
        (
            bucket_id = 'documentos-pacientes'
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = any (array['ADMIN','DOCTOR','RECEPCION','CAJA'])
                )
            )
        )
        or (
            bucket_id = 'logos-clinicas'
            and (
                (select clinica_privada.es_super_admin())
                or (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
            )
        )
    );

alter policy fase5_insert on storage.objects
    with check (
        (
            bucket_id = 'documentos-pacientes'
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = any (array['ADMIN','DOCTOR','RECEPCION'])
                )
            )
        )
        or (
            bucket_id = 'logos-clinicas'
            and (select clinica_privada.acceso_permitido())
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = 'ADMIN'
                )
            )
        )
    );

alter policy fase5_update on storage.objects
    using (
        (
            bucket_id = 'documentos-pacientes'
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = any (array['ADMIN','DOCTOR','RECEPCION'])
                )
            )
        )
        or (
            bucket_id = 'logos-clinicas'
            and (select clinica_privada.acceso_permitido())
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = 'ADMIN'
                )
            )
        )
    )
    with check (
        (
            bucket_id = 'documentos-pacientes'
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = any (array['ADMIN','DOCTOR','RECEPCION'])
                )
            )
        )
        or (
            bucket_id = 'logos-clinicas'
            and (select clinica_privada.acceso_permitido())
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = 'ADMIN'
                )
            )
        )
    );

alter policy fase5_delete on storage.objects
    using (
        (
            bucket_id = 'documentos-pacientes'
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = any (array['ADMIN','DOCTOR','RECEPCION'])
                )
            )
        )
        or (
            bucket_id = 'logos-clinicas'
            and (select clinica_privada.acceso_permitido())
            and (
                (select clinica_privada.es_super_admin())
                or (
                    (storage.foldername(name))[1] = ((select clinica_privada.mi_clinica_id()))::text
                    and ((select clinica_privada.mi_rol()))::text = 'ADMIN'
                )
            )
        )
    );
