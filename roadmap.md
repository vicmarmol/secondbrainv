# Second Brain

## Google Calendar (plan de siete pasos, uno por petición)
- [x] Paso 1: conexión independiente de Drive (tarjeta en Disponibles, aviso previo, cuenta conectada, reautorizar, desconectar; permisos de lista de calendarios, eventos y email; acceso offline). Visto en la vista previa hasta la ventana de Google; falta que el titular complete el consentimiento.
- [x] Paso 2: selector de calendarios (nombre, color, «Solo lectura», festivos y cumpleaños sin marcar; mismo guardado que las carpetas de Drive; «N calendarios seleccionados» y «Editar» en la tarjeta). Visto con la cuenta real del titular sin guardar; falta que guarde su selección y ver un calendario de festivos real.
- [x] Paso 3: sincronización de eventos y tipo «Evento» (ventana 12 meses atrás / 6 adelante, repeticiones sueltas, todo el día como fecha, rechazados sin indexar, borrados y calendarios quitados fuera del índice, ficha del evento, «N eventos →» y vista propia en la Biblioteca). Sincronizado con la cuenta real del titular: 310 eventos de 2 calendarios. Sin ver en real: un evento rechazado, quitar un calendario, desconectar y una revocación de Google (cubiertos por pruebas automáticas).
- [x] Paso 4: preguntas de agenda en el chat (fechas en lenguaje natural, última/próxima reunión con alguien, refresco previo, consulta directa a Google fuera del periodo indexado, sin duplicados, días sin eventos, sugerencia «¿Qué tengo mañana?», «Empezar a preguntar» tras la primera sincronización). Probado en la vista previa con la cuenta real del titular. Sin ver en real: la primera sincronización con «Empezar a preguntar», un mismo evento en dos calendarios y una respuesta con el calendario sin poder actualizarse.
- [x] Paso 5: huecos libres en el chat (calculados por la app, franjas del día, 8:00–22:00 por defecto, duración mínima, los de todo el día nunca bloquean y se mencionan como contexto, citas de los eventos que delimitan cada hueco). Probado en la vista previa con la cuenta real del titular. Sin ver en real: una fecha fuera del periodo indexado.
- [x] Paso 6: crear eventos desde el chat con borrador (Guardar / Editar / Descartar), fecha y horas leídas con las reglas de agenda, lugar literal, invitados solo con correo confirmado, aviso y botón «Crear y enviar invitaciones», aviso de coincidencias, calendario de destino solo entre los seleccionados con escritura, guardado inmediato en la Biblioteca. Borradores de los cinco ejemplos vistos en la vista previa con la cuenta real del titular.
- [x] Crear desde el chat (eventos y notas) dentro de la conversación: la petición es un mensaje, el borrador es la respuesta, y ese mensaje pasa a confirmación, «Borrador descartado» o error; queda en el historial y sin tarjeta suelta. Visto en la vista previa con la cuenta real del titular: borrador, recarga con borrador pendiente, descartar, seguir conversando, borrador de Notion y un fallo provocado. La confirmación tras guardar solo está cubierta por pruebas automáticas.
- [ ] Paso 6, por comprobar: crear un evento real (con y sin invitación) — lo hace el titular, porque crea eventos en su calendario que la app no puede borrar.
- [x] Paso 7: Google Calendar en la bienvenida (tarjeta, aviso previo, selector de calendarios e indexación), en la franja de fuentes y el ejemplo de la página pública, y en la Política de Privacidad; en Conexiones solo aparece en «Disponibles». Visto en la vista previa; conectar Calendar desde la bienvenida con una cuenta nueva queda sin ver en real.

## Garmin Connect (por pasos, uno por petición)
- [x] Conexión con clave API personal: tarjeta en Disponibles, formulario (solo la clave), validación con Garmin antes de guardar, clave cifrada y solo visible por sus últimos 4 caracteres, token de 24 h renovado solo, «Reemplazar clave», estado «Caducada» solo cuando Garmin rechaza la clave (sin fecha de caducidad guardada: Garmin no la devuelve), sin borrar datos y desconexión que borra clave y tokens. Visto en la vista previa con la cuenta de pruebas y claves inventadas (rechazo, aviso, Caducada, reemplazo fallido, desconectar).
- [x] Lectura del listado de actividades: histórico al conectar, diaria desde las 04:00, «Sincronizar ahora» una vez por hora, zona del punto de inicio (OpenStreetMap con caché), límites de Garmin, preguntas en el chat y opción de conservar las actividades al desconectar. Primera sincronización real hecha el 9 dic 2026.
- [ ] Pendiente de decisión del titular: mencionar Garmin y OpenStreetMap en la página de privacidad, la bienvenida y la página pública.
- [ ] Por comprobar con una clave real (lo hace el titular): conectar, reemplazar y que el token se renueve tras 24 horas.

## Google Drive
- [x] Paso 1: conexión (autorizar, reautorizar, desconectar con confirmación), solo admin; permisos drive.readonly + drive.file + identidad.
- [x] Credenciales de Google enlazadas; el titular confirma que la conexión funciona.
- [x] Paso 2: selector de carpetas (Mi unidad, Compartido conmigo, Unidades compartidas; por niveles, buscador, guardado por conexión). Sin probar contra Drive real: espera a que el titular lo pruebe como admin.
- [x] Paso 3: sincronización de Docs, Slides y PDF de las carpetas elegidas en el motor compartido (inmediata al guardar, horaria, «Sincronizar ahora»), Biblioteca y citas. Probado con un Drive simulado; falta la primera sincronización real del titular como admin para conocer sus recuentos.
- [x] Tarjeta y recorrido de conexión comunes para Notion y Drive (misma estructura, historial agrupado, selector automático tras autorizar, progreso de indexación, patrón documentado en connectors/README.md). Visto con datos simulados; falta verlo con las cuentas reales del titular (páginas compartidas de Notion y lista de no compatibles tras la próxima sincronización).
- [x] Transcripciones .vtt de Zoom en la sincronización de Drive (limpieza, quién habla, marcas cada 5 min, título y fecha de la sesión, tipo Transcripción). Sincronizado con el Drive real: 2 transcripciones. Sin ver con un archivo real que lleve nombres de participantes (los dos reales no los llevan).
- [x] Presentaciones .html/.htm en la sincronización de Drive (diapositivas «Slide N», texto en JavaScript, agrupación de archivos numerados, título, fecha del nombre, tipo Presentación HTML, estado Revisar; auxiliares ignorados). Sincronizado con el Drive real: 3 HTML indexados, incluidas dos presentaciones de 146 y 128 diapositivas.
- [x] Límite HTML de 25 MB, imágenes base64 descartadas antes de procesar y descargas grandes por bloques; los tres HTML de «Prueba Second Brain» quedaron indexados sin errores.
- [ ] Cloudflare con Worker como proxy inverso: después del sábado 12 de diciembre de 2026.

## Páginas legales públicas
- [x] Crear /privacidad y /condiciones con información del titular y servicios usados.
- [x] Enlazar desde el login; acceso sin sesión y navegación verificados en escritorio/móvil, 133 pruebas pasan.
- [x] Publicar incluyendo los cambios anteriores autorizados; /privacidad y /condiciones responden 200 sin sesión en secondbrainv.lovable.app y ambos enlaces del login funcionan.

## Cuenta de prueba de bienvenida
- [x] Cuenta demo permanente, aprobada y sin fuentes ni documentos, con credenciales para el titular; verificar que abre /bienvenida.

## Bienvenida sin fuentes
- [x] Añadir /bienvenida sin barra lateral, Notion y fuentes futuras; acciones y estados de carga/error.
- [x] Redirigir entrada al chat con cero conexiones activas y cero documentos, incluyendo ejemplos; conservar autorización y Ver como.
- [x] Verificar con cuenta temporal aprobada: 20 ejemplos is_sample sin alterar conexiones, redirección con una conexión o documentos, cancelación real de Notion, cierre de sesión, móvil/claro/oscuro y preview vacío simulado. Consentimiento completo de Notion requiere la cuenta del titular; no se modificaron fuentes reales.

## Registro con invitación
- [x] Pantalla /registro y enlaces de la landing; conservar login.
- [x] Código temporal de una hora y canje único autenticado antes de comprobar aprobación; aviso sin editar la espera.
- [x] Caducidad, redirecciones y canjes reales inválido/limitado/válido verificados con cuenta temporal; prueba de siete días leída y sin paso por espera. Confirmación de correo y llamada Google verificadas con respuestas simuladas, no consentimiento externo.

## Invitaciones
- [x] Crear código único activo e historial privados para admin.
- [x] Añadir gestión de invitaciones junto a solicitudes en Ajustes sin cambiar Ver como.
- [x] Canje atómico con aprobación y prueba compartidas; límite propio confirmado: cinco fallos por usuario por hora.
- [x] Verificar permisos y reglas con cuenta temporal; gestión, copia e historial en Ajustes, canjes concurrentes y prueba exacta de siete días. Pantalla pendiente intacta.

## Página pública
- [x] Ajustar solo «Cómo funciona» a tres columnas sin tarjetas ni flechas, líneas superiores y números pequeños; conservar el ancla y comprobar escritorio/móvil.
- [x] Unificar todos los títulos de sección de la portada (34 px, negrita; 28 px en móvil) y actualizar las tarjetas de «Lo que sabes» (Ahorra tiempo con reloj, textos nuevos, descripción en gris terciario).
- [x] Añadir entre Integraciones y Beneficios las tres preguntas que cruzan fuentes, con etiquetas, fondo gris claro y disposición en fila/escalonada según la referencia.
- [x] Sustituir la franja de fuentes por integraciones con cuatro tarjetas, logos grandes y distribución de cuatro/dos/una columnas, sin cambiar las demás secciones.
- [x] Actualizar solo cabecera y hero con navegación fija, anuncio de Calendar/Garmin y maqueta estática de entrenos con citas y acción visual.
- [x] Simplificar landing a hero, franja de fuentes, beneficios, pasos y cierre compacto; cabecera, chat y pie intactos; verificado en 926/1440/390/360 px, claro/oscuro, sin cortes y acceso correcto (1618 px de alto en el escritorio actual).
- [x] Crear landing con maqueta HTML de chat, beneficios, pasos, fuentes y privacidad.
- [x] Mostrarla sin sesión en /, conservar entrada a la app con sesión y trasladar login a /login.
- [x] Comprobar navegación, sesión real, escritorio y móvil sin cambiar datos ni funciones de la app.
- [x] Rediseñar «Cómo funciona» como tres tarjetas en fila (apiladas en móvil) con número, icono, título y descripción, flechas sutiles en escritorio, menos hueco vertical y sin la etiqueta «Así de sencillo»; verificado en claro/oscuro.

## Aprobación de cuentas
- [x] Estado pendiente/aprobado/rechazado y prueba desde aprobación, protección de datos y sincronización.
- [x] Pantalla de espera/rechazo y solicitudes en Ajustes con contador para admin; conservar Ver como.
- [x] Verificar aprobación y rechazo mediante Ajustes con dos cuentas temporales, bloqueo RLS y prueba exacta de siete días; cuentas retiradas. Sin dominio de correo configurado, solo indicador en la app.

- [x] Estructura de datos tipados y servicios simulados.
- [x] Navegación adaptable y selector claro/oscuro.
- [x] Chat con respuestas progresivas, citas, desacuerdos y comparación ciclista.
- [x] Verificar preguntas, conversaciones y vista previa en escritorio y móvil.

## Datos reales
- [x] Biblioteca conectada al índice (etiquetas, excluir/reincluir, abrir original).
- [x] Conexiones: conectar, desconectar y sincronizar (last_synced_at).
- [x] Chat: conversaciones y mensajes guardados, renombrar y borrar.

## Cuentas
- [x] Inicio de sesión, registro con confirmación y Google; páginas protegidas y cerrar sesión.
- [x] Datos por usuario con seguridad por filas; datos de ejemplo bajo demanda en Ajustes.

## Notion
- [x] Marcar documentos sin acceso solo al completar un recorrido sin errores; filtro en Biblioteca, exclusión del chat y resumen, sin borrar documentos. Verificado con 42 documentos conservados, 30 sin acceso, ambas búsquedas sin filtraciones y 40 pruebas.
- [x] Sustituir acceso global por conexión Notion individual y credenciales cifradas.
- [x] Limpiar importaciones y sincronizaciones de Notion de Laura.
- [x] Verificar claves aisladas, permisos y apertura de autorización; explicar pruebas con dos usuarios.
- [ ] Completar consentimiento real y sincronización con dos cuentas de Notion: requiere autorización de sus titulares.
- [x] Usar el conector oficial de Notion (sustituye la petición de API directa).
- [x] Sincronización real paginada, huellas, exclusiones e historial por usuario.
- [x] Verificar reglas y sincronización desde la cuenta con sesión.

## Chat con documentos reales
- [x] Diagnosticar términos actuales, ampliar OR con palabras (títulos ya ponderados), añadir segundo intento y verificar las cinco preguntas: formato y fecha detectan contradicciones, coste 5 €/mes, Product Builder encontrado, coche 2030 sin respuesta; 28 pruebas y lectura tras recarga correctas.
- [x] Entender seguimientos con los últimos cuatro mensajes; «¿y qué más dice ese documento?» recupera Product Builder, conserva la pregunta original y la respuesta tras recarga; 22 pruebas pasan.
- [x] Documentos cortos completos y pasajes relevantes de documentos largos, límites de 6000/documento y 15000 totales; Product Builder envía sus 2460 caracteres con funcionalidades y roadmap, y el contexto persiste tras recargar.
- [x] Consultas recientes por fecha, tema opcional y periodos de Madrid; fechas en cada cita, cinco preguntas verificadas con documentos reales y respuesta persistida en móvil/escritorio claro/oscuro.
- [x] Fragmentos de 1.500–2.000 caracteres por documento (generados para lo ya indexado), búsqueda por fragmentos agrupada por documento y documento completo hasta 40.000 caracteres; la pregunta del Módulo 1 del 9 de octubre cubre todas las secciones. Sin probar aún con un documento de más de 40.000 caracteres (no hay ninguno).
- [x] Búsqueda española ponderada y fragmentos de 3000 caracteres.
- [x] Extraer 3–6 temas con sinónimos, buscar con OR y ts_rank_cd, hasta ocho resultados; pregunta sobre Second Brain recupera Product Builder y persiste tras recarga.
- [x] Respuestas de Lovable AI, citas, contradicciones y guardado por usuario.
- [x] Verificar preguntas reales, errores y documentos enviados al modelo.

## Pagos
- [x] Roles protegidos admin/user, prueba desde registro y acceso gratuito para admin; pruebas vencidas verificadas en ambas cuentas y cambios de roles rechazados desde la app.
- [x] Habilitar Stripe con confirmación del propietario.
- [x] Configurar precio y suscripción; prueba gratuita de 7 días y bloqueo al terminar sin pago.
- [x] Verificar reglas de acceso, aislamiento del modo de prueba y formulario en escritorio/móvil.
- [ ] Completar compra de prueba y comprobar confirmación: envío automatizado no finalizado; requiere prueba manual.

- [x] Explicar cómo probar un pago sin dinero real.

## Sincronización automática
- [x] Interfaz común de conector, Notion adaptado, tarea horaria genérica, sin solapes, errores con "Requiere atención" y "hace X (automática/manual)"; ejecución real verificada.
- [x] Avisos: comprobaciones automáticas dentro de la tarea horaria (reglas activas con fecha pasada, un reintento en la vuelta siguiente, punto azul en el menú, huecos sin pisar borradores pendientes). Visto en la vista previa con la cuenta del titular lanzando una vuelta a mano; un fallo real y su reintento solo están cubiertos por pruebas automáticas. Necesita publicar para funcionar en la app publicada.

## Crear notas desde el chat
- [x] Capacidad opcional «crear» en conectores (solo Notion), borrador Guardar/Editar/Descartar, guardado en Biblioteca con mismo id y huella, y deshacer si falla.
- [ ] Probar un guardado real en Notion: requiere activar «Insertar contenido» en la integración.

## Garmin: datos de salud diarios
- [x] Prueba real de los cinco endpoints antes de guardar: sueño, pasos, pulsaciones/estrés/intensidad y VO2 máx traen datos; HRV responde 204; puntuación de sueño, SpO2 y Body Battery no llegan.
- [x] Un registro por usuario y día, histórico de 30 en 30 días (7 si Garmin responde 400) hasta la actividad más antigua guardada (como mínimo 3 años), y últimos 3 días en cada sincronización.
- [x] Tarjeta, desconexión con borrado, textos de privacidad y respuestas del chat (texto, barras, líneas y cruce con actividades).
- [x] HRV quitada (el reloj del titular no la mide): sin llamada a Garmin, sin guardado ni menciones; el chat responde «No hay datos de HRV».

## Objetivos
- [x] Sección «Objetivos» con «Entreno semanal»: ajustes guardados, «¿Cómo voy?» (progreso, comparación, gráfico y huecos) y ejecuciones guardadas.
- [x] «Entreno semanal»: máximo 2 entrenos al día, Calendar actualizado al pulsar, cabecera de progreso, gráfico acumulado, huecos con casilla y ajustes plegados.
- [x] «Entreno semanal»: 2 horas entre entrenos del mismo día, ejecución automática en los días de aviso, conversación semanal en el grupo «Objetivos» con punto azul y respuesta desde el chat.
- [x] «Objetivos» pasa a «Avisos» con Recibidos y Reglas: reglas en lenguaje natural con borrador (entrenos y pasos), «Entreno semanal» convertido en regla, avisos visuales (cabecera, gráfico, tira de la semana, mensaje, huecos) y punto azul; comprobado con la cuenta del titular en escritorio, móvil, claro y oscuro.

## Base visual
- [x] Evitar estados sin fuentes durante la carga del chat, reservar los espacios y verificar Biblioteca y Conexiones; comprobado con fuentes reales y lecturas retrasadas, sin mover el cuadro de texto.
- [x] Sustituir solo las sugerencias del chat vacío por píldoras según fuentes conectadas, limpiar títulos y rellenar sin enviar; comprobar en portátil y móvil.
- [x] Ajustar solo Nueva conversación: saludo personal, subtítulo según fuentes, cuadro central y pie conectado; conservar sugerencias y barra lateral.
- [x] Unificar DM Sans, colores, botones en píldora, tarjetas de 16 px y cuadro del chat de 24 px sin cambiar estructura ni textos.
- [x] Aplicar el degradado únicamente a la portada pública y al chat vacío; comprobar las demás vistas con fondo liso.
- [x] Crear SourceLogo con SVG oficiales, tres tamaños, nombre opcional y símbolo neutro; usarlo en Nueva conversación, citas, Conexiones y Biblioteca.

## Avisos como conversaciones
- [x] Recibidos como lista de conversaciones (una por regla) con la vista del chat, texto redactado por IA con cifras de código, gráfico de tres líneas, respuestas (añadir al calendario con borrador, cambiar huecos, objetivo solo de esta semana) y sin grupo «Objetivos».
- [x] Comprobado con la cuenta del titular: «Comprobar ahora» en las dos reglas, «el viernes no puedo», «sí, añádelos» hasta los borradores (sin confirmar), escritorio/móvil y claro/oscuro.
- [x] Chat: en preguntas sobre entrenos o pasos de la semana, línea final con enlace al aviso o a Reglas; comprobado con una pregunta real.
- [ ] No probado en la app: cambiar el objetivo solo para esta semana (cubierto por pruebas de reglas) y confirmar un borrador (lo hará el titular).
- [ ] No pedido todavía: comprobaciones automáticas de las reglas.

## Pulir Avisos
- [x] Un solo borrador para varios eventos ([Crear N eventos] [Editar] [Descartar]), títulos «Entreno · Second Brain» y «Paseo · Second Brain»; el borrador de un evento del chat no cambia.
- [x] Recibidos como filas compactas; «Comprobar ahora» abre la conversación con el mensaje nuevo visible; ayuda bajo el cuadro según el tipo de regla.
- [x] Garmin sincronizado antes de cada comprobación; paseo de 45 min en pasos cuando va por detrás.
- [x] Comprobado con la cuenta del titular (dos reglas, «sí, añádelos», «sí», escritorio/móvil, claro/oscuro) sin confirmar borradores; conversaciones vaciadas antes y después.
- [ ] No probado en la app: el pie cuando falla la sincronización de Garmin (cubierto por prueba de reglas) y confirmar un borrador (lo hará el titular).
- [x] Horas del paseo confirmadas por el titular: las mismas que los entrenos.

## Avisos como agentes
- [x] Bandeja única sin pestañas, crear un aviso conversando, cabecera con «Comprobar ahora» y menú ⋯, comprobación en un solo mensaje (titular, frase, gráfico con marca de hoy, borrador preparado), semanas plegadas y un solo borrador activo (Sustituido / Creado ✓ / Caducado).
- [x] Comprobado con la cuenta del titular: crear y eliminar «3 salidas en bici por semana», «Comprobar ahora» en los dos avisos, «el domingo a las 11 no puedo», escritorio/móvil y claro/oscuro; sin confirmar borradores y conversaciones vaciadas.
- [ ] No visto en la app: semanas anteriores plegadas, «Caducado» y «Creado ✓» (cubiertos por pruebas de reglas; confirmar un borrador lo hará el titular).
- [x] Estado «a ritmo» con los días contando hoy, peticiones libres de entrenos (número, días, hora), contexto del hilo y pregunta concreta en lugar de «Aquí solo puedo…»; comprobado con la cuenta del titular en «3 entrenos por semana» sin confirmar borradores.
