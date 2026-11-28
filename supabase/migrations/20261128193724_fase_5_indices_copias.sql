-- Cubrir las dos referencias nuevas y la consulta de copias activas por clínica.
create index fase5_copias_clinica_perfil on clinica_privada.respaldo_sesiones(clinica_id,perfil_id);
create index fase5_copias_perfil on clinica_privada.respaldo_sesiones(perfil_id);
