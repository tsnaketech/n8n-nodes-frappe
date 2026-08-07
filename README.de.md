# n8n-nodes-frappe

n8n-Community-Node-Paket für [Frappe Framework](https://frappe.io/framework) und [ERPNext](https://frappe.io/erpnext). Dies ist der **generische** Node: statt die Doctypes einer einzelnen Anwendung abzudecken, steuert er *jeden* Doctype der Site — der Doctype wird zur Laufzeit gewählt, und das Formular passt sich ihm an.

[n8n](https://n8n.io/) ist eine Workflow-Automatisierungsplattform unter [Fair-Code-Lizenz](https://docs.n8n.io/reference/license/).

Weitere Sprachen: [English](README.md) · [Français](README.fr.md) · [Español](README.es.md)

[Installation](#installation)
[Zugangsdaten](#zugangsdaten)
[Operationen](#operationen)
[Verwendung](#verwendung)
[Kompatibilität](#kompatibilität)
[Ressourcen](#ressourcen)
[Versionsverlauf](#versionsverlauf)
[Entwicklung](#entwicklung)

## Installation

Folgen Sie der [Installationsanleitung](https://docs.n8n.io/integrations/community-nodes/installation/) in der n8n-Dokumentation zu Community-Nodes, mit `n8n-nodes-frappe` als Paketnamen.

**Selbst gehostet, über die n8n-Oberfläche** — gehen Sie zu **Settings > Community nodes > Install**, geben Sie `n8n-nodes-frappe` ein und bestätigen Sie.

**Selbst gehostet, manuell:**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe
```

Starten Sie n8n neu und suchen Sie im Node-Panel nach „Frappe".

### Unterschiede zum mitgelieferten ERPNext-Node

n8n liefert in `n8n-nodes-base` einen **ERPNext**-Node mit. Dem Namen zum Trotz ist er ein generischer Frappe-Node: er ruft `/api/resource/{doctype}` auf und liest die Doctype-Metadaten, genau wie dieser hier. Wenn er das leistet, was Sie brauchen, bringt Ihnen dieses Paket nichts.

Was sich unterscheidet, jeweils in seinem ausgelieferten Code nachgeprüft:

| | Mitgelieferter ERPNext-Node | Dieser Node |
| --- | --- | --- |
| Operationen | Create, Delete, Get, Get Many, Update | dieselben fünf, dazu **Submit**, **Cancel**, **Rename**, **Count**, **Get Value**, **Call**, **Call On Document** |
| Doctype-Auswahl | eine flache Dropdown-Liste aller Doctypes | Resource Locator mit serverseitiger Suche — eine übliche Site hat über 750 |
| Feldeingabe | eine feste Liste von Name/Wert-Paaren | Resource Mapper: die echten Felder des Doctypes, mit Typen, `Select`-Optionen und Pflichtfeldern |
| Zustand zwischen Items | `body` und `qs` werden **außerhalb** der Item-Schleife deklariert und nie zurückgesetzt: Felder aus Item *n* landen in Item *n+1* | beide werden innerhalb der Schleife aufgebaut |
| Automatische Paginierung | erhöht `limit_start` um `limit_page_length - 1`, was pro Seitengrenze einen Datensatz doppelt liefert | erhöht um die Seitengröße |
| Filter | `// TODO: filters not working` | `filters`, `or_filters`, `order_by`, `parent` |
| Fehlermeldungen | jeder 403 wird zu `DocType unavailable.` | die Meldung von Frappe selbst, aus `_server_messages` ausgepackt |
| `continueOnFail` | wird nicht beachtet | wird beachtet |
| Zugangsdaten | eigenes `erpNextApi`, Cloud-Domain fest auf `erpnext.com` / `frappe.cloud` | das gemeinsame `frappeApi`, beliebige Site-URL |

Zwei Dinge macht er richtig und das sei ihm angerechnet: er ist `usableAsTool` und setzt `pairedItem` korrekt. Dieser Node tut beides ebenfalls.

## Zugangsdaten

Dieses Paket verwendet einen einzigen Zugangsdaten-Typ, **Frappe API** (`frappeApi`) — denselben wie die Nodes Frappe CRM, Frappe Helpdesk, Frappe HR, Frappe Insights, Frappe Learning und Frappe Lending. Wenn er bereits eingerichtet ist, kann dieser Node ihn direkt auswählen.

### API-Schlüssel in Frappe erzeugen

1. Öffnen Sie auf Ihrer Frappe-Site den Benutzer, in dessen Namen n8n handeln soll (`/app/user`, in v16 `/desk/user`).
2. Scrollen Sie zu **Settings > API Access** und klicken Sie auf **Generate Keys**.
3. Kopieren Sie das **API Secret** — es wird nur einmal angezeigt — und den **API Key** aus dem Benutzerdokument.

Der Node handelt als dieser Benutzer und erbt dessen Rollen und Berechtigungen. Schlägt ein Aufruf mit einem Berechtigungsfehler fehl, prüfen Sie die Rollen auf dem Doctype, bevor Sie die Zugangsdaten verdächtigen.

### Zugangsdaten ausfüllen

| Feld       | Beispiel                         | Hinweise                                                          |
| ---------- | -------------------------------- | ------------------------------------------------------------------ |
| Site URL   | `https://meine-site.frappe.cloud` | Site-Wurzel. Ein Anwendungspfad oder ein abschließendes `/` entfällt |
| API Key    | `a1b2c3d4e5f6g7h`                |                                                                    |
| API Secret | `s1e2c3r4e5t6`                   | Von n8n verschlüsselt gespeichert                                  |

Anfragen werden über den Header `Authorization: token {apiKey}:{apiSecret}` authentifiziert. Mit **Test** prüfen Sie die Verbindung: der Test ruft `/api/method/frappe.auth.get_logged_user` an der Site-Wurzel auf und scheitert bei `401`, `403` oder einer `Guest`-Antwort.

Die im Browser angezeigte URL einzufügen funktioniert ebenfalls: `https://meine-site.frappe.cloud/desk/hrms` oder sogar `https://meine-site.frappe.cloud/desk/employee/HR-EMP-00001` wird auf die Site-Wurzel gekürzt. Das geschieht im Node **und** im Zugangsdaten-Test — und gerade Letzteres zählt, denn der Router einer Single-Page-App liefert für alles unterhalb seines Präfixes seine eigene HTML-Seite mit `200` aus. Ein Test auf `/lms/api/method/...` könnte also grün melden, ganz gleich wie gut die Schlüssel sind.

### Benötigte Berechtigungen

Zusätzlich zu den Berechtigungen des Doctypes, mit dem Sie arbeiten:

- **Lesen auf `DocType`** — die Doctype-Auswahl, der Feld-Mapper, die Datumsnormalisierung und die Submit/Cancel-Prüfung lesen alle die Doctype-Definition. Ohne diese Berechtigung funktioniert der Node weiterhin, aber Doctype- und Feldnamen müssen von Hand eingetragen werden — und da dann nichts mehr angibt, welche Felder ein Datum tragen, wird ein Wert mit Zeitzone (was die Datumsauswahl von n8n erzeugt) **mit einer klaren Meldung abgelehnt**, statt unverändert gesendet und still verschoben zu werden. Werte ohne Zeitzone gehen unverändert durch;
- **submit** und **cancel** sind eigenständige Berechtigungen, getrennt von `write`;
- **rename** ist ebenfalls eine eigene Berechtigung, und der Doctype muss `allow_rename` gesetzt haben;
- `Method > Call` erreicht nur Funktionen mit dem Dekorator `@frappe.whitelist()`. Alles andere antwortet mit 403, unabhängig von den Rollen.

### Eine Zugangsdatenkarte für alle Frappe-Nodes

`frappeApi` ist bewusst **nicht** anwendungsspezifisch. Frappe authentifiziert einen *Benutzer auf einer Site*, keine Anwendung: derselbe API-Schlüssel gilt für diesen Node und für die sechs anwendungsspezifischen Nodes, die auf derselben Site liegen und denselben `/api`-Endpunkt teilen.

Legen Sie eine Zugangsdatenkarte pro *Site* an („Frappe – prod", „Frappe – Test"), nicht pro Anwendung. Siehe [docs/CREDENTIALS.md](docs/CREDENTIALS.md) für die vollständige Architektur und die Liste der nutzenden Nodes.

## Operationen

### Document

| Operation | Ruft auf                                |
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

| Operation        | Ruft auf                                                     |
| ---------------- | ------------------------------------------------------------ |
| Call             | `/api/method/{punkt.pfad}`, mit dem HTTP-Verb Ihrer Wahl     |
| Call On Document | `POST /api/resource/{doctype}/{name}` mit `run_method`       |

### Den Doctype wählen

Das Feld **DocType** ist ein Resource Locator mit drei Modi:

- **From List** — durchsucht die Doctypes der Site während der Eingabe. Es fragt `DocType` mit einem `name like`-Filter ab, 50 auf einmal, und blättert beim Scrollen nach. Kindtabellen (`istable = 1`) sind ausgeschlossen: sie existieren nur innerhalb ihres Elterndokuments, und `/api/resource` liefert sie nicht einzeln aus.
- **By Name** — tragen Sie den Doctype so ein, wie Frappe ihn schreibt, mit Groß- und Kleinschreibung und Leerzeichen: `Sales Invoice`, nicht `sales_invoice`. So erreichen Sie auch eine Kindtabelle, zusammen mit der Option **Parent** von Get Many.
- **Expression** — ein Ausdruck; damit lässt sich der Node in einer Schleife über Doctype-Namen einsetzen.

Das Feld **Document** der Operationen auf ein einzelnes Dokument funktioniert genauso und durchsucht die Datensätze des gewählten Doctypes nach ihrem `name`, zuletzt geänderte zuerst.

### Felder ausfüllen

**Create** und **Update** verwenden den Resource Mapper von n8n. Wählen Sie einen Doctype, und das Formular füllt sich aus dessen Definition: echte Beschriftungen, das passende Eingabefeld je Feldtyp, `Select`-Optionen als Dropdown und Pflichtfelder als solche markiert.

- Layout-Einträge — Section Break, Column Break, Tab Break, HTML, Heading, Fold, Button, Image — bleiben außen vor, ebenso schreibgeschützte, versteckte und virtuelle Felder. Keines davon lässt sich schreiben.
- `Link`- und `Dynamic Link`-Felder sind Freitext statt Dropdown: der Zieldoctype kann Millionen Zeilen enthalten, und der Mapper hat keine serverseitige Suche. Lösen Sie den Link mit einem **Get Value**-Schritt auf, wenn Sie nur eine lesbare Bezeichnung haben.
- Steht die Namensregel des Doctypes auf **Prompt**, wird oben ein Pflichtfeld **Name (ID)** ergänzt: dieser Doctype erwartet den Primärschlüssel von Ihnen.
- **Update** markiert nichts als Pflichtfeld. Es ist eine partielle Aktualisierung; senden Sie nur die Felder, die Sie ändern.
- **Custom Fields sind enthalten.** Frappe hält nachträglich ergänzte Felder in einem eigenen Doctype `Custom Field` und setzt sie erst im Speicher zusammen — eine Doctype-Definition über REST liefert daher ein unvollständiges Schema. Der Node liest beide Quellen und führt sie in der Reihenfolge des Formulars zusammen. Darf der API-Benutzer `Custom Field` nicht lesen, fällt das Formular auf die Standardfelder zurück, statt zu scheitern.
- Stellt man den Mapper auf **Map Automatically**, wird das JSON des eingehenden Items unverändert als Dokumentinhalt gesendet.

### Optionen von Get Many

| Option             | Entspricht             | Hinweise                                                    |
| ------------------ | ---------------------- | ------------------------------------------------------------ |
| Return All         | blättert `limit_start` | 100 Datensätze pro Anfrage bis zur letzten Seite             |
| Limit              | `limit_page_length`    | Wird verwendet, wenn Return All aus ist                      |
| Offset             | `limit_start`          | Wird ignoriert, wenn Return All an ist                       |
| Fields             | `fields`               | Kommagetrennt oder JSON-Array. Standard `["*"]`              |
| Filters (JSON)     | `filters`              | Frappe-Filtersyntax                                          |
| Or Filters (JSON)  | `or_filters`           | Gleiche Syntax, mit ODER verknüpft                           |
| Parent             | `parent`               | Eltern-Doctype, nötig zum Lesen einer Kindtabelle            |
| Sort Field / Order | `order_by`             | z. B. `modified desc`                                        |

Ohne Angabe von `fields` liefert Frappe nur die Spalte `name`, deshalb fragt der Node standardmäßig `["*"]` ab und gibt Ihnen das vollständige Dokument.

Filter akzeptieren beide Frappe-Formen — ein Objekt für einfache Gleichheit oder ein Array aus Tripeln für Operatoren:

```json
{ "status": "Open" }
```

```json
[["creation", ">=", "2026-01-01"], ["status", "!=", "Cancelled"]]
```

### Submit, Cancel und Rename

Ein **submittable** Doctype — Sales Invoice, Payment Entry, Stock Entry, Training Event… — hat einen `docstatus`, der von 0 (Entwurf) über 1 (gebucht) auf 2 (storniert) wechselt. Diese Spalte lässt sich über die REST-Ressourcenroute nicht schreiben, deshalb laufen **Submit** und **Cancel** über `frappe.client.submit` und `frappe.client.cancel`. Submit liest das Dokument zuerst und sendet es vollständig zurück — genau das lässt den Server die komplette Validierung ausführen.

Der Node prüft vorher `is_submittable` am Doctype und sagt Ihnen klar, wenn der Doctype das nicht ist, statt Frappes undurchsichtige Antwort weiterzureichen.

**Rename** ändert den Primärschlüssel eines Dokuments, was Frappe als echte Operation behandelt: sämtliche Verweise darauf werden umgehängt. Mit aktiviertem **Merge** führt das Umbenennen auf einen bereits vergebenen Namen die beiden Dokumente zusammen — das Quelldokument wird gelöscht und seine Verweise umgehängt. Das lässt sich nicht rückgängig machen.

### Methoden aufrufen

**Call** erreicht jede mit `@frappe.whitelist()` dekorierte Funktion, angegeben über ihren Punktpfad (`frappe.client.get_list`, `erpnext.stock.get_item_details.get_item_details`, …). Argumente werden als JSON-Objekt übergeben und als Schlüsselwortargumente ausgebreitet; ein unerwarteter Schlüssel lässt den Aufruf mit 417 scheitern. Wählen Sie das HTTP-Verb: ein einfaches `@frappe.whitelist()` akzeptiert alle vier, `methods=["GET"]` weist alles andere ab.

**Call On Document** führt eine *Controller*-Methode auf einem bestehenden Dokument aus — eine Methode der Dokumentklasse, die mit diesem Dokument als `self` läuft. Sie muss auf der Klasse freigegeben sein.

### Datum und Uhrzeit

Frappe speichert **naive** Werte, ohne Zeitzone. Der Node rechnet Werte mit Zeitzone — wie sie der n8n-Datumswähler erzeugt, etwa `2026-01-12T09:00:00+01:00` oder `...Z` — in die **Zeitzone des n8n-Workflows** um und reicht bereits naive Werte unverändert weiter.

Welche Umwandlung greift, wird aus der Doctype-Definition gelesen und nicht aus dem Feldnamen erraten: `Date`-Felder gehen als `YYYY-MM-DD` raus, `Datetime` als `YYYY-MM-DD HH:mm:ss`, `Time` als `HH:mm:ss` (ein bloßes `9:00` wird zu `09:00:00` aufgefüllt).

Praktisch heißt das: halten Sie die Zeitzone des n8n-Workflows und die der Frappe-Site gleich.

### Fehlerbehandlung

Frappe meldet Fehler in einem Feld `_server_messages`, das JSON *innerhalb* von JSON enthält, oft mit HTML-Auszeichnung. Der Node packt das aus und zeigt die eigentliche Meldung — Sie bekommen `Customer is mandatory` statt `Request failed with status code 417`. Ersatzweise greift er auf das Feld `exception` zurück, dann auf den HTTP-Status.

Antworten mit `401` und `403` tragen einen zusätzlichen Hinweis, der auf die Frappe-Rolle statt auf die Zugangsdaten zeigt, weil das nahezu immer die Ursache ist.

## Verwendung

Jedes Beispiel unten ist ein Node, den Sie in einen n8n-Workflow einfügen können. Ersetzen Sie den `credentials`-Block durch Ihren eigenen.

### Ein Dokument anlegen

```json
{
	"parameters": {
		"resource": "document",
		"operation": "create",
		"docType": { "__rl": true, "mode": "list", "value": "ToDo" },
		"fields": {
			"mappingMode": "defineBelow",
			"value": {
				"description": "Kunden zurückrufen",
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

### Gefiltert auflisten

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

### Ein Dokument buchen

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

### Einen Wert nachschlagen

Günstiger als Get Many, wenn Sie nur ein oder zwei Felder des ersten passenden Dokuments brauchen:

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

### Eine freigegebene Methode aufrufen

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

## Kompatibilität

Getestet mit n8n 2.x und Frappe Framework v15 und v16, auf einer Site mit `frappe`, `erpnext`, `hrms`, `lending`, `lms`, `insights`, `crm` und `helpdesk`.

Frappe v16 ändert nichts, worauf sich der Node stützt: `/api/resource` (die REST-API v1) antwortet weiterhin neben `/api/v2/document` (das es auch auf 15 gibt), `limit_start` / `limit_page_length` / `filters` / `or_filters` / `order_by` verhalten sich wie zuvor, und Fehler tragen weiterhin `exception`, `exc_type` und `_server_messages`. Ein Unterschied ist bei fehlschlagenden Zugangsdaten wissenswert: ein nicht authentifizierter Aufruf von `frappe.auth.get_logged_user` lieferte in v15 `200 {"message":"Guest"}`, während v16 eine `PermissionError` auslöst und **403** antwortet — falsche Schlüssel ergeben in beiden Fällen **401**.

Über `/api/resource` hinaus ruft der Node fünf Framework-Methoden auf: `frappe.client.submit`, `frappe.client.cancel`, `frappe.client.rename_doc`, `frappe.client.get_count` und `frappe.client.get_value`. Alle fünf gehören zu Frappe Framework selbst, in beiden Hauptversionen.

## Ressourcen

- [n8n-Dokumentation zu Community-Nodes](https://docs.n8n.io/integrations/#community-nodes)
- [Dokumentation der Frappe-REST-API](https://docs.frappe.io/framework/user/en/api/rest)
- [Quellcode von Frappe Framework](https://github.com/frappe/frappe)
- [Architektur der gemeinsamen Zugangsdaten](docs/CREDENTIALS.md)

## Versionsverlauf

### 0.1.0

Erstveröffentlichung. Generischer Frappe-Node mit der Ressource Document (Create, Get, Get Many, Update, Delete, Submit, Cancel, Rename, Count, Get Value) und der Ressource Method (Call, Call On Document), serverseitiger Suche nach Doctypes und Dokumenten, einem von der Doctype-Definition gesteuerten Resource Mapper, schemagesteuerter Datumsnormalisierung und den gemeinsamen `frappeApi`-Zugangsdaten.

## Entwicklung

```bash
npm install
npm run build     # kompiliert nach dist/ und kopiert die Icons
npm run dev       # Entwicklungsschleife gegen ein lokales n8n
npm run lint      # derselbe Befehl wie in der CI
npm run lint:fix
```

Dieses Repository hat keinen Test-Runner. Prüfen Sie Änderungen mit `npm run build` und anschließendem echten Laden in n8n.

Siehe [AGENTS.md](AGENTS.md) für den vollständigen Beitragsleitfaden.
