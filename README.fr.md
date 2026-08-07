# n8n-nodes-frappe

Package de nœuds communautaires n8n pour [Frappe Framework](https://frappe.io/framework) et [ERPNext](https://frappe.io/erpnext). C'est le nœud **générique** : au lieu de couvrir les doctypes d'une application précise, il pilote *n'importe quel* doctype du site — le doctype est choisi à l'exécution, et le formulaire s'y adapte.

[n8n](https://n8n.io/) est une plateforme d'automatisation de workflows sous [licence fair-code](https://docs.n8n.io/reference/license/).

Autres langues : [English](README.md) · [Español](README.es.md) · [Deutsch](README.de.md)

[Installation](#installation)
[Credentials](#credentials)
[Opérations](#opérations)
[Utilisation](#utilisation)
[Compatibilité](#compatibilité)
[Ressources](#ressources)
[Historique des versions](#historique-des-versions)
[Développement](#développement)

## Installation

Suivez le [guide d'installation](https://docs.n8n.io/integrations/community-nodes/installation/) de la documentation n8n, avec `n8n-nodes-frappe` comme nom de package.

**Auto-hébergé, via l'interface n8n** — allez dans **Settings > Community nodes > Install**, saisissez `n8n-nodes-frappe` et validez.

**Auto-hébergé, manuellement :**

```bash
cd ~/.n8n/custom
npm install n8n-nodes-frappe
```

Redémarrez n8n, puis cherchez « Frappe » dans le panneau des nœuds.

### Différences avec le nœud ERPNext livré avec n8n

n8n embarque un nœud **ERPNext** dans `n8n-nodes-base`. Malgré son nom, c'est un nœud Frappe générique : il appelle `/api/resource/{doctype}` et lit la meta du doctype, exactement comme celui-ci. S'il fait ce dont vous avez besoin, ce package ne vous apporte rien.

Ce qui diffère, constaté dans son code livré :

| | Nœud ERPNext intégré | Ce nœud |
| --- | --- | --- |
| Opérations | Create, Delete, Get, Get Many, Update | les cinq mêmes, plus **Submit**, **Cancel**, **Rename**, **Count**, **Get Value**, **Call**, **Call On Document** |
| Choix du doctype | une liste déroulante plate de tous les doctypes | resource locator avec recherche côté serveur — un site courant en porte plus de 750 |
| Saisie des champs | une liste fixe de paires nom/valeur | resource mapper : les vrais champs du doctype, avec leurs types, les options des `Select` et les champs obligatoires |
| État entre items | `body` et `qs` sont déclarés **hors** de la boucle d'items et jamais réinitialisés : les champs de l'item *n* fuient dans l'item *n+1* | les deux sont construits dans la boucle |
| Pagination automatique | avance `limit_start` de `limit_page_length - 1`, d'où un doublon par frontière de page | avance de la taille de page |
| Filtres | `// TODO: filters not working` | `filters`, `or_filters`, `order_by`, `parent` |
| Messages d'erreur | tout 403 devient `DocType unavailable.` | le message de Frappe, extrait de `_server_messages` |
| `continueOnFail` | non honoré | honoré |
| Credential | son propre `erpNextApi`, avec le domaine cloud figé à `erpnext.com` / `frappe.cloud` | le `frappeApi` partagé, n'importe quelle URL de site |

Deux points à porter à son crédit : il est `usableAsTool` et il renseigne correctement `pairedItem`. Ce nœud fait les deux également.

## Credentials

Ce package utilise un seul type de credential, **Frappe API** (`frappeApi`) — le *même* que les nœuds Frappe CRM, Frappe Helpdesk, Frappe HR, Frappe Insights, Frappe Learning et Frappe Lending. S'il est déjà configuré, ce nœud peut le sélectionner directement.

### Générer les clés d'API dans Frappe

1. Sur votre site Frappe, ouvrez l'utilisateur au nom duquel n8n doit agir (`/app/user`, ou `/desk/user` en v16).
2. Descendez jusqu'à **Settings > API Access** et cliquez sur **Generate Keys**.
3. Copiez l'**API Secret** — il n'est affiché qu'une fois — et l'**API Key** affichée sur la fiche utilisateur.

Le nœud agit en tant que cet utilisateur : il hérite de ses rôles et de ses permissions. Si un appel échoue sur une erreur de permission, regardez les rôles sur le doctype avant de suspecter le credential.

### Remplir le credential

| Champ      | Exemple                         | Remarques                                                          |
| ---------- | ------------------------------- | ------------------------------------------------------------------ |
| Site URL   | `https://mon-site.frappe.cloud` | Racine du site. Un chemin d'application ou un `/` final est retiré  |
| API Key    | `a1b2c3d4e5f6g7h`               |                                                                    |
| API Secret | `s1e2c3r4e5t6`                  | Stocké chiffré par n8n                                             |

Les requêtes sont authentifiées par l'en-tête `Authorization: token {apiKey}:{apiSecret}`. Utilisez **Test** pour valider la connexion : il appelle `/api/method/frappe.auth.get_logged_user` à la racine du site et échoue sur un `401`, un `403` ou une réponse `Guest`.

Coller l'URL affichée par le navigateur fonctionne : `https://mon-site.frappe.cloud/desk/hrms`, ou même `https://mon-site.frappe.cloud/desk/employee/HR-EMP-00001`, est tronquée jusqu'à la racine du site. Cela vaut pour le nœud **et** pour le test du credential — ce second point compte, parce qu'un routeur de SPA sert sa propre page HTML avec un `200` pour tout ce qui passe sous son préfixe : un test envoyé sur `/lms/api/method/...` pourrait passer au vert quelles que soient les clés.

### Permissions nécessaires

Au-delà des permissions du doctype sur lequel vous travaillez :

- **lecture sur `DocType`** — le sélecteur de doctype, le mapper de champs, la normalisation des dates et le garde-fou Submit/Cancel lisent tous la définition du doctype. Sans elle, le nœud fonctionne encore, mais il faut saisir les noms de doctype et de champs soi-même — et, plus rien n'indiquant quels champs portent une date, une valeur avec fuseau (ce que produit le sélecteur de date de n8n) est **refusée avec un message explicite** au lieu d'être envoyée telle quelle et décalée en silence. Les valeurs déjà sans fuseau passent inchangées ;
- **submit** et **cancel** sont des permissions à part entière, distinctes de `write` ;
- **rename** est également une permission à part, et le doctype doit avoir `allow_rename` coché ;
- `Method > Call` n'atteint que les fonctions décorées `@frappe.whitelist()`. Tout le reste répond 403, quels que soient les rôles.

### Un seul credential pour tous les nœuds Frappe

`frappeApi` n'est délibérément **pas** lié à une application. Frappe authentifie un *utilisateur sur un site*, pas une application : la même clé d'API vaut pour ce nœud et pour les six nœuds applicatifs, qui vivent sur le même site et partagent le même endpoint `/api`.

Créez un credential par *site* (« Frappe – prod », « Frappe – recette »), pas un par application. Voir [docs/CREDENTIALS.md](docs/CREDENTIALS.md) pour l'architecture complète et la liste des nœuds consommateurs.

## Opérations

### Document

| Opération | Appelle                                 |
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

| Opération        | Appelle                                                          |
| ---------------- | ---------------------------------------------------------------- |
| Call             | `/api/method/{chemin.pointé}`, avec le verbe HTTP de votre choix  |
| Call On Document | `POST /api/resource/{doctype}/{name}` avec `run_method`           |

### Choisir le doctype

Le champ **DocType** est un resource locator à trois modes :

- **From List** — cherche les doctypes du site au fil de la frappe. Il interroge `DocType` avec un filtre `name like`, 50 à la fois, et pagine au défilement. Les tables enfants (`istable = 1`) sont exclues : elles n'existent qu'à l'intérieur de leur document parent et `/api/resource` refuse de les servir seules.
- **By Name** — saisissez le doctype tel que Frappe l'écrit, majuscules et espaces compris : `Sales Invoice`, pas `sales_invoice`. C'est aussi comme cela qu'on atteint une table enfant, avec l'option **Parent** de Get Many.
- **Expression** — une expression, ce qui rend le nœud utilisable dans une boucle sur des noms de doctype.

Le champ **Document** des opérations sur un document unique fonctionne pareil, en cherchant les enregistrements du doctype sélectionné par leur `name`, les plus récemment modifiés d'abord.

### Renseigner les champs

**Create** et **Update** utilisent le resource mapper de n8n. Choisissez un doctype et le formulaire se remplit à partir de sa définition : les vrais libellés, le bon widget par type de champ, les options des `Select` en liste déroulante, et les champs obligatoires marqués comme tels.

- Les entrées de mise en page — Section Break, Column Break, Tab Break, HTML, Heading, Fold, Button, Image — sont écartées, ainsi que les champs en lecture seule, masqués ou virtuels. Aucun d'eux n'est un champ qu'on écrit.
- Les champs `Link` et `Dynamic Link` sont du texte libre plutôt que des listes : le doctype cible peut porter des millions de lignes, et le mapper n'a pas de recherche serveur. Résolvez le lien avec une étape **Get Value** si vous ne disposez que d'un libellé lisible.
- Si la règle de nommage du doctype est **Prompt**, un champ **Name (ID)** obligatoire est ajouté en tête : ce doctype attend que vous fournissiez la clé primaire.
- **Update** ne marque rien comme obligatoire. C'est une mise à jour partielle ; n'envoyez que les champs que vous modifiez.
- **Les Custom Fields sont inclus.** Frappe garde les champs ajoutés après coup dans un doctype `Custom Field` distinct et ne les assemble qu'en mémoire : lire une définition de doctype en REST renvoie donc un schéma incomplet. Le nœud lit les deux sources et les fusionne dans l'ordre du formulaire. Si l'utilisateur d'API ne peut pas lire `Custom Field`, le formulaire se rabat sur les champs standards au lieu d'échouer.
- En basculant le mapper sur **Map Automatically**, le JSON de l'item entrant est envoyé tel quel comme corps du document.

### Options de Get Many

| Option             | Correspond à         | Remarques                                                    |
| ------------------ | -------------------- | ------------------------------------------------------------ |
| Return All         | pagine `limit_start` | 100 enregistrements par requête jusqu'à la dernière page      |
| Limit              | `limit_page_length`  | Utilisé quand Return All est désactivé                        |
| Offset             | `limit_start`        | Ignoré quand Return All est activé                            |
| Fields             | `fields`             | Séparés par des virgules ou tableau JSON. Par défaut `["*"]`  |
| Filters (JSON)     | `filters`            | Syntaxe de filtre Frappe                                      |
| Or Filters (JSON)  | `or_filters`         | Même syntaxe, combinée en OU                                  |
| Parent             | `parent`             | Doctype parent, obligatoire pour lire une table enfant        |
| Sort Field / Order | `order_by`           | par ex. `modified desc`                                       |

Frappe ne renvoie que la colonne `name` quand `fields` n'est pas précisé : le nœud demande donc `["*"]` par défaut, pour vous rendre le document complet.

Les filtres acceptent les deux formes Frappe — un objet pour l'égalité simple, ou un tableau de triplets pour les opérateurs :

```json
{ "status": "Open" }
```

```json
[["creation", ">=", "2026-01-01"], ["status", "!=", "Cancelled"]]
```

### Submit, Cancel et Rename

Un doctype **submittable** — Sales Invoice, Payment Entry, Stock Entry, Training Event… — porte un `docstatus` qui passe de 0 (brouillon) à 1 (soumis) puis 2 (annulé). Cette colonne ne s'écrit pas par la route REST des ressources : **Submit** et **Cancel** passent donc par `frappe.client.submit` et `frappe.client.cancel`. Submit relit d'abord le document et le renvoie en entier, ce qui fait tourner toute la validation côté serveur.

Le nœud vérifie `is_submittable` sur le doctype avant l'un comme l'autre et vous le dit clairement quand le doctype ne l'est pas, plutôt que de relayer la réponse opaque de Frappe.

**Rename** change la clé primaire d'un document, ce que Frappe traite comme une vraie opération : tous les liens qui pointent dessus sont repointés. Avec **Merge**, renommer vers un nom déjà pris fusionne les deux documents — le document source est supprimé et ses liens repointés. C'est irréversible.

### Appeler des méthodes

**Call** atteint n'importe quelle fonction décorée `@frappe.whitelist()`, désignée par son chemin pointé (`frappe.client.get_list`, `erpnext.stock.get_item_details.get_item_details`, …). Les arguments se donnent en objet JSON et sont étalés en arguments nommés : une clé inattendue fait échouer l'appel en 417. Choisissez le verbe HTTP : un `@frappe.whitelist()` simple accepte les quatre, mais `methods=["GET"]` refuse tout le reste.

**Call On Document** exécute une méthode de *contrôleur* sur un document existant — une méthode de la classe du document, qui s'exécute avec ce document comme `self`. Elle doit être whitelistée sur la classe.

### Dates et heures

Frappe stocke des valeurs **naïves**, sans fuseau horaire. Le nœud convertit les valeurs qui en portent un — ce que produit le sélecteur de date n8n, par exemple `2026-01-12T09:00:00+01:00` ou `...Z` — vers le **fuseau du workflow n8n**, et laisse passer telles quelles les valeurs déjà naïves.

La conversion à appliquer est lue dans la définition du doctype, pas devinée depuis le nom du champ : les champs `Date` sont envoyés en `YYYY-MM-DD`, les `Datetime` en `YYYY-MM-DD HH:mm:ss`, les `Time` en `HH:mm:ss` (un `9:00` nu est complété en `09:00:00`).

En pratique : gardez le même fuseau pour le workflow n8n et pour le site Frappe.

### Gestion des erreurs

Frappe rapporte ses erreurs dans un champ `_server_messages` qui contient du JSON encodé *dans* du JSON, souvent avec du HTML. Le nœud le déballe et remonte le message réel — vous obtenez `Customer is mandatory` plutôt que `Request failed with status code 417`. À défaut, il se rabat sur le champ `exception`, puis sur le code HTTP.

Les réponses `401` et `403` portent une indication supplémentaire qui pointe vers le rôle Frappe plutôt que vers le credential, parce que c'est presque toujours la cause.

## Utilisation

Chaque exemple ci-dessous est un nœud à coller dans un workflow n8n. Remplacez le bloc `credentials` par le vôtre.

### Créer un document

```json
{
	"parameters": {
		"resource": "document",
		"operation": "create",
		"docType": { "__rl": true, "mode": "list", "value": "ToDo" },
		"fields": {
			"mappingMode": "defineBelow",
			"value": {
				"description": "Rappeler le client",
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

### Lister avec des filtres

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

### Soumettre un document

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

### Lire une valeur

Moins coûteux que Get Many quand vous n'avez besoin que d'un ou deux champs du premier document correspondant :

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

### Appeler une méthode whitelistée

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

## Compatibilité

Testé avec n8n 2.x et Frappe Framework v15 et v16, sur un site portant `frappe`, `erpnext`, `hrms`, `lending`, `lms`, `insights`, `crm` et `helpdesk`.

Frappe v16 ne change rien de ce sur quoi le nœud s'appuie : `/api/resource` (l'API REST v1) répond toujours à côté de `/api/v2/document` (présent en 15 également), `limit_start` / `limit_page_length` / `filters` / `or_filters` / `order_by` se comportent comme avant, et les erreurs portent toujours `exception`, `exc_type` et `_server_messages`. Une différence mérite d'être connue quand un credential échoue : un appel non authentifié à `frappe.auth.get_logged_user` répondait `200 {"message":"Guest"}` en v15, alors que la v16 lève une `PermissionError` et répond **403** — des clés fausses donnent **401** dans les deux cas.

Au-delà de `/api/resource`, le nœud appelle cinq méthodes du framework : `frappe.client.submit`, `frappe.client.cancel`, `frappe.client.rename_doc`, `frappe.client.get_count` et `frappe.client.get_value`. Toutes les cinq sont livrées avec Frappe Framework lui-même, dans les deux versions majeures.

## Ressources

- [Documentation des nœuds communautaires n8n](https://docs.n8n.io/integrations/#community-nodes)
- [Documentation de l'API REST Frappe](https://docs.frappe.io/framework/user/en/api/rest)
- [Sources de Frappe Framework](https://github.com/frappe/frappe)
- [Architecture du credential partagé](docs/CREDENTIALS.md)

## Historique des versions

### 0.1.0

Version initiale. Nœud Frappe générique avec la ressource Document (Create, Get, Get Many, Update, Delete, Submit, Cancel, Rename, Count, Get Value) et la ressource Method (Call, Call On Document), recherche serveur des doctypes et des documents, resource mapper piloté par la définition du doctype, normalisation des dates pilotée par le schéma, et credential `frappeApi` partagé.

## Développement

```bash
npm install
npm run build     # compile vers dist/ et copie les icônes
npm run dev       # boucle de développement avec un n8n local
npm run lint      # la commande exécutée par la CI
npm run lint:fix
```

Il n'y a aucun runner de test dans ce dépôt. Vérifiez vos changements avec `npm run build` puis un chargement réel dans n8n.

Voir [AGENTS.md](AGENTS.md) pour le guide de contribution complet.
