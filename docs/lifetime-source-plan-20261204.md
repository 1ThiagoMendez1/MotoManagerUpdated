# Plan Vitalicio: código fuente y montaje

El producto Vitalicio cuesta **$10.000.000 COP en un pago único**. Incluye el
código fuente completo, los módulos del producto y el montaje desde cero de
una instalación independiente para la operación del comprador.

La tarjeta está en la sección de planes, con estilos para la landing regular y
la navideña. El precio permanece fijo al cambiar mensual/semestral/anual.
Las preguntas frecuentes explican esta modalidad. No se añade al catálogo de
suscripciones alojadas ni se modifica el plan de ningún taller existente.

## Compra y confirmación

- `GET /compra-vitalicio`: resumen y formulario público de nombre, correo,
  teléfono y empresa opcional; consentimiento para gestionar compra/montaje.
- `POST /api/lifetime/checkout`: origen canónico, JSON limitado a 4 KiB,
  validación estricta, referencia aleatoria y cotización privada inmutable.
  Importe fijado por el servidor: **1.000.000.000 centavos**, guardado como
  `bigint` y sin conversiones de 32 bits. El cliente no puede enviar un precio.
- Checkout web de Wompi con firma de integridad, moneda COP, correo de la compra
  y retorno a `/compra-vitalicio?reference=...`. Wompi añade la transacción.
- El retorno y `/api/wompi/webhook` consultan la API de Wompi desde el servidor.
  El evento exige firma y ambiente correctos. La aplicación verifica referencia,
  importe, moneda, correo y transacción antes de registrar la aprobación.
- Un recibo público exige un secreto aleatorio en cookie HttpOnly/Secure/Lax;
  conocer la referencia o la transacción no permite consultar datos de otro
  comprador. El servidor guarda únicamente el hash del secreto. La página y
  API se mantienen públicas incluso para sesiones con prueba pausada/expirada.
  La entrada desde `www` se centraliza para conservar la cookie de compra.
- Se reutilizan las cotizaciones recientes del mismo comprador y navegador.
  Compras pendientes/aprobadas no ofrecen un nuevo cobro en ese navegador.
  Los intentos y las consultas al proveedor están limitados en PostgreSQL.
- La aprobación es idempotente: un evento repetido no duplica la compra ni
  cambia su fecha de pago; un evento pendiente tardío no revierte un aprobado.

La confirmación muestra **montaje por coordinar**. No publica el repositorio ni
entrega código, credenciales, bases de datos o acceso de otros talleres de forma
automática. El equipo coordina la entrega de la copia del código y el montaje.

## Administración y despliegue

Administración → Pagos incluye Vitalicio/pago único, valor, estado, referencia,
transacción y contacto del comprador; un aprobado señala montaje pendiente.
El registro canónico está en `motomanager_private.lifetime_source_checkouts`.
RLS habilitado; la tabla y `lifetime_source_checkout(text,jsonb)` permiten
acceso solo a `service_role`. El navegador utiliza la API limitada de compra.

Aplicar `20261204190021_lifetime_source_checkout.sql` antes de publicar el
código. Es aditiva y transaccional, sin cambios a los talleres, pruebas,
suscripciones o pagos anteriores. Usa las claves Wompi existentes, incluida
la clave de eventos; no requiere credenciales nuevas ni cambios de webhook.

Verificación: pruebas con la migración real en PostgreSQL desechable, API y
webhook con HTTP interceptado, recibos de dos navegadores, firmas/importes
incorrectos, aprobación/reintentos y serialización del importe en el checkout.
Esas pruebas no generan pagos ni mensajes reales.

Cambio de precio: aplicar `20261204194749_lifetime_source_price_10m.sql`. Las nuevas cotizaciones usan $10.000.000 COP; las anteriores conservan su valor y su confirmación de pago. No se reutiliza una cotización de $25.000.000 para una compra nueva.
