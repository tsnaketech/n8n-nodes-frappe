# n8n-nodes-frappe

Paquete de nodos comunitarios de n8n para [Frappe Framework](https://frappe.io/framework) y [ERPNext](https://frappe.io/erpnext). Es el nodo **genérico**: en lugar de cubrir los doctypes de una aplicación concreta, maneja *cualquier* doctype del sitio — el doctype se elige en tiempo de ejecución y el formulario se adapta a él.

[n8n](https://n8n.io/) es una plataforma de automatización de workflows con [licencia fair-code](https://docs.n8n.io/reference/license/).

Otros idiomas: [English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

[Instalación](#instalación)
[Credenciales](#credenciales)
[Operaciones](#operaciones)
[Uso](#uso)
[Compatibilidad](#compatibilidad)
[Recursos](#recursos)
[Historial de versiones](#historial-de-versiones)
[Desarrollo](#desarrollo)

## Instalación

Siga la [guía de instalación](https://docs.n8n.io/integrations/community-nodes/installation/) de la documentación de nodos comunitarios de n8n, usando `n8n-nodes-frappe` como nombre del paquete.

**Autoalojado, desde la interfaz de n8n** — vaya a **Settings > Community nodes > Install**, escriba `n8n-nodes-frappe` y confirme.

**Autoalojado, manualmente:**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe
```

Reinicie n8n y busque «Frappe» en el panel de nodos.

### Diferencias con el nodo ERPNext incluido en n8n

n8n incluye un nodo **ERPNext** en `n8n-nodes-base`. Pese al nombre es un nodo Frappe genérico: llama a `/api/resource/{doctype}` y lee la metainformación del doctype, igual que este. Si hace lo que usted necesita, este paquete no le aporta nada.

Lo que cambia, verificado en su código publicado:

| | Nodo ERPNext incluido | Este nodo |
| --- | --- | --- |
| Operaciones | Create, Delete, Get, Get Many, Update | las mismas cinco, más **Submit**, **Cancel**, **Rename**, **Count**, **Get Value**, **Call**, **Call On Document** |
| Selección del doctype | una lista desplegable plana con todos los doctypes | resource locator con búsqueda en el servidor — un sitio habitual supera los 750 |
| Entrada de campos | una lista fija de pares nombre/valor | resource mapper: los campos reales del doctype, con sus tipos, las opciones de los `Select` y los campos obligatorios |
| Estado entre ítems | `body` y `qs` se declaran **fuera** del bucle de ítems y nunca se reinician: los campos del ítem *n* se filtran al ítem *n+1* | ambos se construyen dentro del bucle |
| Paginación automática | avanza `limit_start` en `limit_page_length - 1`, lo que duplica un registro por cada frontera de página | avanza el tamaño de página |
| Filtros | `// TODO: filters not working` | `filters`, `or_filters`, `order_by`, `parent` |
| Mensajes de error | cualquier 403 se convierte en `DocType unavailable.` | el mensaje propio de Frappe, extraído de `_server_messages` |
| `continueOnFail` | no se respeta | se respeta |
| Credencial | su propio `erpNextApi`, con el dominio cloud fijado a `erpnext.com` / `frappe.cloud` | el `frappeApi` compartido, cualquier URL de sitio |

Dos cosas hay que reconocerle: es `usableAsTool` y establece `pairedItem` correctamente. Este nodo también hace ambas.

## Credenciales

Este paquete usa un único tipo de credencial, **Frappe API** (`frappeApi`) — el *mismo* que los nodos Frappe CRM, Frappe Helpdesk, Frappe HR, Frappe Insights, Frappe Learning y Frappe Lending. Si ya la tiene configurada, este nodo puede seleccionarla directamente.

### Generar las claves de API en Frappe

1. En su sitio Frappe, abra el usuario en cuyo nombre debe actuar n8n (`/app/user`, o `/desk/user` en v16).
2. Baje hasta **Settings > API Access** y pulse **Generate Keys**.
3. Copie el **API Secret** — solo se muestra una vez — y la **API Key** que aparece en la ficha del usuario.

El nodo actúa como ese usuario, por lo que hereda sus roles y permisos. Si una llamada falla por permisos, revise los roles sobre el doctype antes de sospechar de la credencial.

### Rellenar la credencial

| Campo      | Ejemplo                         | Notas                                                            |
| ---------- | ------------------------------- | ---------------------------------------------------------------- |
| Site URL   | `https://mi-sitio.frappe.cloud` | Raíz del sitio. Se elimina la ruta de aplicación o la `/` final   |
| API Key    | `a1b2c3d4e5f6g7h`               |                                                                  |
| API Secret | `s1e2c3r4e5t6`                  | n8n lo almacena cifrado                                          |

Las peticiones se autentican con la cabecera `Authorization: token {apiKey}:{apiSecret}`. Use **Test** para validar la conexión: llama a `/api/method/frappe.auth.get_logged_user` en la raíz del sitio y falla ante un `401`, un `403` o una respuesta `Guest`.

Pegar la URL que muestra el navegador también funciona: `https://mi-sitio.frappe.cloud/desk/hrms`, o incluso `https://mi-sitio.frappe.cloud/desk/employee/HR-EMP-00001`, se recorta hasta la raíz del sitio. Esto ocurre en el nodo **y** en el test de la credencial — y esto último importa, porque el router de una SPA sirve su propia página HTML con un `200` para todo lo que cuelgue de su prefijo: un test dirigido a `/lms/api/method/...` podría salir en verde con claves incorrectas.

### Permisos necesarios

Además de los permisos del doctype con el que trabaje:

- **lectura sobre `DocType`** — el selector de doctype, el mapeador de campos, la normalización de fechas y la comprobación previa de Submit/Cancel leen la definición del doctype. Sin ese permiso el nodo sigue funcionando, pero hay que escribir los nombres de doctype y de campo a mano — y, como ya nada indica qué campos son fechas, un valor con zona horaria (lo que produce el selector de fechas de n8n) se **rechaza con un mensaje explícito** en vez de enviarse tal cual y desplazarse en silencio. Los valores que ya no llevan zona pasan sin cambios;
- **submit** y **cancel** son permisos propios, distintos de `write`;
- **rename** también es un permiso propio, y el doctype debe tener `allow_rename` marcado;
- `Method > Call` solo alcanza funciones decoradas con `@frappe.whitelist()`. El resto responde 403 con independencia de los roles.

### Una credencial para todos los nodos Frappe

`frappeApi` deliberadamente **no** depende de una aplicación. Frappe autentica a un *usuario en un sitio*, no a una aplicación: la misma clave de API sirve para este nodo y para los seis nodos por aplicación, que viven en el mismo sitio y comparten el mismo endpoint `/api`.

Cree una credencial por *sitio* («Frappe – prod», «Frappe – pruebas»), no una por aplicación. Véase [docs/CREDENTIALS.md](docs/CREDENTIALS.md) para la arquitectura completa y la lista de nodos consumidores.

## Operaciones

### Document

| Operación | Llama a                                 |
| --------- | --------------------------------------- |
| Create    | `POST /api/resource/{doctype}`          |
| Get       | `GET /api/resource/{doctype}/{name}`    |
| Get Many  | `GET /api/resource/{doctype}`           |
| Update    | `PUT /api/resource/{doctype}/{name}`    |
| Delete    | `DELETE /api/resource/{doctype}/{name}` |
| Submit    | `frappe.client.submit`                  |
| Cancel    | `frappe.client.cancel`                  |
| Rename    | `frappe.client.rename_doc`              |
| Count     | `frappe.client.get_count`               |
| Get Value | `frappe.client.get_value`               |

### Method

| Operación        | Llama a                                                     |
| ---------------- | ----------------------------------------------------------- |
| Call             | `/api/method/{ruta.con.puntos}`, con el verbo HTTP que elija |
| Call On Document | `POST /api/resource/{doctype}/{name}` con `run_method`      |

### Elegir el doctype

El campo **DocType** es un resource locator con tres modos:

- **From List** — busca los doctypes del sitio mientras escribe. Consulta `DocType` con un filtro `name like`, de 50 en 50, y pagina al desplazarse. Las tablas hijas (`istable = 1`) quedan excluidas: solo existen dentro de su documento padre y `/api/resource` se niega a servirlas por separado.
- **By Name** — escriba el doctype tal como lo escribe Frappe, con mayúsculas y espacios: `Sales Invoice`, no `sales_invoice`. Es también la vía para alcanzar una tabla hija, junto con la opción **Parent** de Get Many.
- **Expression** — una expresión, que es lo que permite usar el nodo en un bucle sobre nombres de doctype.

El campo **Document** de las operaciones sobre un único documento funciona igual: busca los registros del doctype seleccionado por su `name`, empezando por los modificados más recientemente.

### Rellenar los campos

**Create** y **Update** usan el resource mapper de n8n. Elija un doctype y el formulario se rellena a partir de su definición: las etiquetas reales, el widget adecuado según el tipo de campo, las opciones de los `Select` como desplegable y los campos obligatorios marcados como tales.

- Las entradas de maquetación — Section Break, Column Break, Tab Break, HTML, Heading, Fold, Button, Image — se descartan, igual que los campos de solo lectura, ocultos y virtuales. Ninguno es algo que se pueda escribir.
- Los campos `Link` y `Dynamic Link` son texto libre y no desplegables: el doctype de destino puede tener millones de filas y el mapeador no dispone de búsqueda en el servidor. Resuelva el enlace con un paso **Get Value** si solo tiene una etiqueta legible.
- Si la regla de nombrado del doctype es **Prompt**, se añade al principio un campo **Name (ID)** obligatorio: ese doctype espera que usted aporte la clave primaria.
- **Update** no marca nada como obligatorio. Es una actualización parcial; envíe solo los campos que cambia.
- **Los Custom Fields están incluidos.** Frappe guarda los campos añadidos después en un doctype `Custom Field` aparte y solo los ensambla en memoria, así que leer una definición de doctype por REST devuelve un esquema incompleto. El nodo lee ambas fuentes y las fusiona en el orden del formulario. Si el usuario de API no puede leer `Custom Field`, el formulario recurre a los campos estándar en lugar de fallar.
- Al pasar el mapeador a **Map Automatically**, el JSON del ítem entrante se envía tal cual como cuerpo del documento.

### Opciones de Get Many

| Opción             | Corresponde a        | Notas                                                        |
| ------------------ | -------------------- | ------------------------------------------------------------ |
| Return All         | pagina `limit_start` | 100 registros por petición hasta la última página             |
| Limit              | `limit_page_length`  | Se usa cuando Return All está desactivado                     |
| Offset             | `limit_start`        | Se ignora cuando Return All está activado                     |
| Fields             | `fields`             | Separados por comas o array JSON. Por defecto `["*"]`         |
| Filters (JSON)     | `filters`            | Sintaxis de filtros de Frappe                                 |
| Or Filters (JSON)  | `or_filters`         | Misma sintaxis, combinada con OR                              |
| Parent             | `parent`             | Doctype padre, obligatorio para leer una tabla hija           |
| Sort Field / Order | `order_by`           | por ejemplo `modified desc`                                   |

Frappe devuelve solo la columna `name` cuando no se indica `fields`, así que el nodo pide `["*"]` por defecto para devolverle el documento completo.

Los filtros aceptan ambas formas de Frappe — un objeto para igualdad simple, o un array de ternas para operadores:

```json
{ "status": "Open" }
```

```json
[["creation", ">=", "2026-01-01"], ["status", "!=", "Cancelled"]]
```

### Submit, Cancel y Rename

Un doctype **submittable** — Sales Invoice, Payment Entry, Stock Entry, Training Event… — tiene un `docstatus` que pasa de 0 (borrador) a 1 (enviado) y luego a 2 (cancelado). Esa columna no se escribe por la ruta REST de recursos, de modo que **Submit** y **Cancel** pasan por `frappe.client.submit` y `frappe.client.cancel`. Submit lee antes el documento y lo envía entero, que es lo que hace que el servidor ejecute toda la validación.

El nodo comprueba `is_submittable` en el doctype antes de cualquiera de las dos y se lo dice con claridad cuando el doctype no lo es, en lugar de trasladar la respuesta opaca de Frappe.

**Rename** cambia la clave primaria de un documento, algo que Frappe trata como una operación real: reapunta todos los enlaces que lo referencian. Con **Merge** activado, renombrar hacia un nombre ya existente fusiona los dos documentos — el origen se borra y sus enlaces se reapuntan. Es irreversible.

### Llamar a métodos

**Call** alcanza cualquier función decorada con `@frappe.whitelist()`, indicada por su ruta con puntos (`frappe.client.get_list`, `erpnext.stock.get_item_details.get_item_details`, …). Los argumentos se pasan como objeto JSON y se expanden como argumentos con nombre, así que una clave inesperada hace fallar la llamada con un 417. Elija el verbo HTTP: un `@frappe.whitelist()` simple acepta los cuatro, pero `methods=["GET"]` rechaza los demás.

**Call On Document** ejecuta un método de *controlador* sobre un documento existente — un método de la clase del documento, que se ejecuta con ese documento como `self`. Debe estar en la lista blanca de la clase.

### Fechas y horas

Frappe almacena valores **naïve**, sin zona horaria. El nodo convierte los valores que llevan una — lo que produce el selector de fecha de n8n, como `2026-01-12T09:00:00+01:00` o `...Z` — a la **zona horaria del workflow de n8n**, y deja pasar sin tocar los valores que ya son naïve.

Qué conversión se aplica se lee en la definición del doctype, no se adivina por el nombre del campo: los campos `Date` se envían como `YYYY-MM-DD`, los `Datetime` como `YYYY-MM-DD HH:mm:ss` y los `Time` como `HH:mm:ss` (un `9:00` escueto se completa a `09:00:00`).

En la práctica: mantenga la misma zona horaria en el workflow de n8n y en el sitio Frappe.

### Gestión de errores

Frappe informa de sus errores en un campo `_server_messages` que contiene JSON codificado *dentro* de JSON, a menudo con marcado HTML. El nodo lo desenvuelve y expone el mensaje real — obtiene `Customer is mandatory` en lugar de `Request failed with status code 417`. Si no lo encuentra, recurre al campo `exception` y después al código HTTP.

Las respuestas `401` y `403` llevan una indicación adicional que apunta al rol de Frappe y no a la credencial, porque casi siempre es esa la causa.

## Uso

Cada ejemplo siguiente es un nodo que puede pegar en un workflow de n8n. Sustituya el bloque `credentials` por el suyo.

### Crear un documento

```json
{
	"parameters": {
		"resource": "document",
		"operation": "create",
		"docType": { "__rl": true, "mode": "list", "value": "ToDo" },
		"fields": {
			"mappingMode": "defineBelow",
			"value": {
				"description": "Devolver la llamada al cliente",
				"priority": "High",
				"date": "2026-08-15"
			}
		}
	},
	"type": "n8n-nodes-frappe.frappe",
	"typeVersion": 1,
	"name": "Create ToDo",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

### Listar con filtros

```json
{
	"parameters": {
		"resource": "document",
		"operation": "getAll",
		"docType": { "__rl": true, "mode": "list", "value": "Sales Invoice" },
		"returnAll": true,
		"options": {
			"fields": "name,customer,grand_total,status",
			"filters": "[[\"status\",\"=\",\"Overdue\"],[\"posting_date\",\">=\",\"2026-01-01\"]]",
			"sortField": "posting_date",
			"sortOrder": "desc"
		}
	},
	"type": "n8n-nodes-frappe.frappe",
	"typeVersion": 1,
	"name": "Overdue Invoices",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

### Enviar un documento

```json
{
	"parameters": {
		"resource": "document",
		"operation": "submit",
		"docType": { "__rl": true, "mode": "list", "value": "Sales Invoice" },
		"documentId": { "__rl": true, "mode": "name", "value": "ACC-SINV-2026-00042" }
	},
	"type": "n8n-nodes-frappe.frappe",
	"typeVersion": 1,
	"name": "Submit Invoice",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

### Leer un valor

Más barato que Get Many cuando solo necesita uno o dos campos del primer documento coincidente:

```json
{
	"parameters": {
		"resource": "document",
		"operation": "getValue",
		"docType": { "__rl": true, "mode": "list", "value": "Customer" },
		"fieldNames": "name,customer_group,territory",
		"filters": "{\"customer_name\": \"Acme Inc\"}"
	},
	"type": "n8n-nodes-frappe.frappe",
	"typeVersion": 1,
	"name": "Resolve Customer",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

### Llamar a un método de la lista blanca

```json
{
	"parameters": {
		"resource": "method",
		"operation": "call",
		"method": "frappe.client.get_list",
		"httpMethod": "GET",
		"args": "{\"doctype\": \"Item\", \"filters\": {\"is_stock_item\": 1}, \"limit_page_length\": 20}"
	},
	"type": "n8n-nodes-frappe.frappe",
	"typeVersion": 1,
	"name": "List Stock Items",
	"position": [0, 0],
	"credentials": { "frappeApi": { "id": "1", "name": "Frappe account" } }
}
```

## Compatibilidad

Probado con n8n 2.x y Frappe Framework v15 y v16, en un sitio con `frappe`, `erpnext`, `hrms`, `lending`, `lms`, `insights`, `crm` y `helpdesk`.

Frappe v16 no cambia nada de lo que el nodo utiliza: `/api/resource` (la API REST v1) sigue respondiendo junto a `/api/v2/document` (presente también en la 15), `limit_start` / `limit_page_length` / `filters` / `or_filters` / `order_by` se comportan igual, y los errores siguen llevando `exception`, `exc_type` y `_server_messages`. Conviene conocer una diferencia cuando falla una credencial: una llamada no autenticada a `frappe.auth.get_logged_user` devolvía `200 {"message":"Guest"}` en v15, mientras que v16 lanza una `PermissionError` y responde **403** — con claves incorrectas ambas devuelven **401**.

Más allá de `/api/resource`, el nodo llama a cinco métodos del framework: `frappe.client.submit`, `frappe.client.cancel`, `frappe.client.rename_doc`, `frappe.client.get_count` y `frappe.client.get_value`. Los cinco vienen con el propio Frappe Framework, en ambas versiones mayores.

## Recursos

- [Documentación de nodos comunitarios de n8n](https://docs.n8n.io/integrations/#community-nodes)
- [Documentación de la API REST de Frappe](https://docs.frappe.io/framework/user/en/api/rest)
- [Código fuente de Frappe Framework](https://github.com/frappe/frappe)
- [Arquitectura de la credencial compartida](docs/CREDENTIALS.md)

## Historial de versiones

### 0.1.0

Versión inicial. Nodo Frappe genérico con el recurso Document (Create, Get, Get Many, Update, Delete, Submit, Cancel, Rename, Count, Get Value) y el recurso Method (Call, Call On Document), búsqueda de doctypes y documentos en el servidor, resource mapper dirigido por la definición del doctype, normalización de fechas dirigida por el esquema, y la credencial compartida `frappeApi`.

## Desarrollo

```bash
npm install
npm run build     # compila a dist/ y copia los iconos
npm run dev       # bucle de desarrollo con un n8n local
npm run lint      # el mismo comando que ejecuta la CI
npm run lint:fix
```

No hay ningún runner de tests en este repositorio. Verifique los cambios con `npm run build` y una carga real en n8n.

Véase [AGENTS.md](AGENTS.md) para la guía completa de contribución.
