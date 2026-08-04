# Architecture du credential partagé `frappeApi`

Ce package fait partie d'une suite de nœuds n8n pour Frappe : six nœuds applicatifs
(CRM, Helpdesk, HRMS, Insights, Learning, Lending) et un nœud **générique** qui pilote
n'importe quel doctype. Tous s'authentifient **de la même façon**, contre le même site. Le
credential `frappeApi` est donc défini une seule fois et partagé, plutôt que dupliqué par
produit.

## Pourquoi un seul credential

Frappe Framework n'authentifie pas « une application », il authentifie **un utilisateur
sur un site**. Une paire API Key / API Secret est émise pour un utilisateur Frappe et
vaut pour toutes les applications installées sur ce site — le CRM, le Helpdesk, Frappe HR
et Frappe Learning partagent la même base, les mêmes utilisateurs et le même endpoint
`/api`.

Créer un `frappeCrmApi`, un `frappeHrmsApi` et un `frappeLearningApi` reviendrait donc à
demander trois fois la même chose à l'utilisateur, avec trois fois le risque de la saisir
différemment. Un seul credential veut dire :

- une seule saisie d'URL, de clé et de secret, même si l'utilisateur installe les sept nœuds ;
- une rotation de clé à faire à un seul endroit ;
- un test de connexion qui vaut pour tous les nœuds.

## Nœuds consommateurs

| Nœud | Package npm | Doctypes visés | État |
| --- | --- | --- | --- |
| **Frappe** (générique) | `n8n-nodes-frappe` | tout doctype du site, choisi à l'exécution par recherche serveur (`resourceLocator`) — plus l'appel de méthodes whitelistées | livré (ce dépôt) |
| **Frappe CRM** | `n8n-nodes-frappe-crm` | `CRM Lead`, `CRM Deal`, `Contact`, `CRM Organization`, `CRM Task`, `FCRM Note` | livré |
| **Frappe Helpdesk** | `n8n-nodes-frappe-helpdesk` | `HD Ticket`, `HD Customer`, `HD Team`, `HD Ticket Priority`, `HD Ticket Type` (+ `HD Ticket Status` et `HD Agent` en lecture) | livré |
| **Frappe HRMS** | `n8n-nodes-frappe-hrms` | `Employee`, `Leave Application`, `Attendance`, `Expense Claim`, `Salary Slip`, `Job Opening`, `Job Applicant`, `Job Offer` | livré |
| **Frappe Insights** | `n8n-nodes-frappe-insights` | `Insights Workbook`, `Insights Query v3`, `Insights Chart v3`, `Insights Dashboard v3`, `Insights Data Source v3`, `Insights Table v3`, `Insights Alert`, `Insights Team` | livré |
| **Frappe Learning** | `n8n-nodes-frappe-learning` | `LMS Course`, `Course Chapter`, `Course Lesson`, `LMS Batch`, `LMS Enrollment`, `LMS Batch Enrollment`, `LMS Quiz`, `LMS Assignment`, `LMS Assignment Submission`, `LMS Certificate` (+ `LMS Quiz Submission` et `LMS Course Progress` en lecture) | livré |
| **Frappe Lending** | `n8n-nodes-frappe-lending` | `Loan Product`, `Loan Application`, `Loan`, `Loan Disbursement`, `Loan Repayment`, `Loan Write Off`, `Loan Security` (+ `Loan Repayment Schedule`, `Loan Interest Accrual` et `Loan Demand` en lecture) | livré |

Le nœud générique **ne définit aucune variante** du credential : sa description déclare
`credentials: [{ name: 'frappeApi', required: true }]`, exactement comme les six autres.

> Note d'empaquetage : n8n charge les credentials par package npm. Chaque package embarque
> donc son propre fichier `credentials/FrappeApi.credentials.ts`, mais tous exposent le
> **même** `name = 'frappeApi'` et les mêmes noms de champs. Un utilisateur qui installe
> le nœud générique, Learning, CRM, Helpdesk, HRMS, Insights et Lending voit un seul type
> « Frappe API » et configure son site une fois. **Toute modification du fichier doit être
> répercutée à l'identique dans les autres packages** — il y en a sept à garder
> synchronisées — sinon des définitions divergentes se disputent le même nom interne.

## Ce que le credential contient

| Champ      | Nom interne | Rôle                                                           |
| ---------- | ----------- | -------------------------------------------------------------- |
| Site URL   | `siteUrl`   | Racine du site Frappe, par ex. `https://mon-site.frappe.cloud`   |
| API Key    | `apiKey`    | Clé publique de la paire                                        |
| API Secret | `apiSecret` | Secret de la paire, stocké chiffré                              |

L'authentification est un header appliqué à toutes les requêtes :

```
Authorization: token {apiKey}:{apiSecret}
```

Le test de connexion appelle `GET /api/method/frappe.auth.get_logged_user`. Cet endpoint
est fourni par Frappe Framework lui-même, pas par une application : il fonctionne à
l'identique sur un site CRM, Helpdesk, HR ou LMS. Une règle supplémentaire traite la
réponse `{"message": "Guest"}` comme un échec — en **Frappe 15**, le site répond `200 OK`
en tant qu'invité quand les clés ne sont pas reconnues, ce qui donnerait sinon un faux
positif. En **Frappe 16**, le même appel lève une `PermissionError` et répond `403` : la
règle devient inatteignable, mais elle reste nécessaire pour les sites en v15. Des clés
fausses donnent `401` dans les deux versions.

Le `baseURL` du test rejoue `normalizeSiteUrl()` sous forme d'expression n8n, chemin de SPA
compris — et ce n'est pas cosmétique. Les routeurs de SPA servent leur propre page HTML avec
un `200` pour tout ce qui passe sous leur préfixe : un test envoyé sur
`https://site/lms/api/method/frappe.auth.get_logged_user` reçoit du HTML en `200`, aucune
règle ne se déclenche, et le credential passe au vert avec des clés fausses. Toute entrée
ajoutée à `SPA_MOUNT_PATHS` dans `GenericFunctions.ts` doit l'être aussi dans cette
expression, dans les sept packages.

## Ce que le credential ne contient pas, volontairement

Aucune notion de doctype, de resource ni de chemin d'application. Le credential ne connaît
que la racine du site ; c'est chaque nœud qui construit ses propres URL
(`/api/resource/LMS Course`, `/api/resource/CRM Lead`, …). C'est cette absence de
couplage qui le rend réutilisable tel quel.

Note pratique : `normalizeSiteUrl()` tronque l'URL à partir du premier chemin de SPA
(`/desk`, `/app`, `/crm`, `/helpdesk`, `/hrms`, `/hr`, `/roster`, `/lms`, `/insights`,
`/builder`) ainsi que le slash final. Coller `http://site/desk/hrms` ou
`http://site/desk/employee/HR-EMP-00001`, les URL affichées par le navigateur, fonctionne
donc aussi bien que la racine du site — l'API vit toujours à la racine.

## Permissions côté Frappe

Le nœud agit **en tant que l'utilisateur** qui a généré les clés : il hérite de ses rôles.
Un nœud générique le rend plus visible que les nœuds applicatifs, parce qu'il touche à des
doctypes très divers :

- chaque doctype porte ses propres permissions de rôle ; un 403 sur `Sales Invoice` ne dit
  rien sur `ToDo` ;
- **lire `DocType`** est une permission à part. Le sélecteur de doctype, le mapper de champs,
  la normalisation des dates et le garde-fou Submit/Cancel en dépendent tous. Sans elle, le
  nœud continue de fonctionner en saisie manuelle (mode « By Name » + expressions), mais sans
  assistance ;
- `Submit` et `Cancel` demandent les permissions `submit` et `cancel` du doctype, distinctes
  de `write` ;
- `Rename` demande la permission `rename`, et le doctype doit avoir `allow_rename` coché ;
- `Method > Call` n'atteint qu'une fonction décorée `@frappe.whitelist()` ; tout le reste
  répond 403, quels que soient les rôles.

Une erreur 403 renvoyée par le nœud vient donc presque toujours des rôles, pas du
credential. Le message d'erreur Frappe est remonté tel quel pour permettre de trancher.

## Comment un futur nœud le réutilise

### 1. Déclarer le credential dans la description du nœud

Rien à créer : il suffit de le référencer par son nom interne.

```ts
export class FrappeDrive implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Frappe Drive',
		name: 'frappeDrive',
		// ...
		credentials: [
			{
				name: 'frappeApi', // exactement le même que les six autres nœuds Frappe
				required: true,
			},
		],
	};
}
```

### 2. Réutiliser la couche transport

`nodes/Frappe/GenericFunctions.ts` ne contient rien de spécifique à une application :
`frappeApiRequest`, `frappeApiRequestAllItems`, `frappeMethodRequest` et `parseFrappeError`
ne connaissent que le credential `frappeApi` et l'API générique de Frappe. Un nœud voisin
peut les importer directement :

```ts
import { frappeApiRequest } from '../Frappe/GenericFunctions';

const todos = await frappeApiRequest.call(this, 'GET', '/api/resource/ToDo');
```

Si un second nœud arrive dans **ce** package, il sera temps de déplacer ce fichier vers un
`nodes/shared/` commun. Tant qu'il n'y en a qu'un, l'import direct évite une indirection
prématurée — mais **le fichier ne doit rien apprendre d'un doctype** : cette logique a sa
place dans `Frappe.node.ts`, pas ici.

Un import ne franchit en revanche **pas** la frontière d'un package npm : les six autres
packages ont leur propre copie du fichier. État à ce jour, à garder en tête avant de
reporter un correctif d'un package à l'autre :

| Package | Contenu de `GenericFunctions.ts` |
| --- | --- |
| Générique | base commune + `frappeMethodRequest` + `frappeRunDocMethod` (route `/api/resource/…`) + `frappeMethodCall` |
| CRM | base commune, sans `frappeMethodRequest` |
| Helpdesk | base commune + `frappeMethodRequest` + `frappeRunDocMethod` (route `/api/resource/…`) |
| HRMS | base commune + `frappeMethodRequest` (enveloppe `{ "message": … }` de `/api/method/`) |
| Insights | base commune + `frappeMethodRequest` + `frappeRunDocMethod` (route `/api/method/frappe.handler.run_doc_method`) |
| Learning | base commune + `frappeMethodRequest` |
| Lending | base commune + `frappeMethodRequest` |

La base commune — `normalizeSiteUrl`, `parseFrappeError`, `serializeQuery`,
`frappeApiRequest`, `frappeApiRequestAllItems` — est **identique dans les sept packages**,
vérifiée par empreinte le 04/08/2026. Un correctif qui la touche concerne donc les sept ; un
ajout de helper ne concerne que le nœud qui en a besoin.

Attention : les deux `frappeRunDocMethod` **ne sont pas interchangeables**. Celui du
Helpdesk — dont le nœud générique reprend la copie — poste sur
`/api/resource/{doctype}/{name}` avec `run_method` dans le corps, ce qui exige la permission
`write` sur le document ; celui d'Insights poste sur
`/api/method/frappe.handler.run_doc_method`, qui ne demande que `read` et préserve le typage
JSON des arguments. Les deux routes existent bel et bien : `run_doc_method` n'a pas de
décorateur `@frappe.whitelist()`, mais `frappe/handler.py` l'exempte nommément
(`if method != run_doc_method:`), sur les branches `version-15`, `version-16` et `develop`.
Le nommer par son **chemin complet** : le nom court passe par un raccourci que
`frappe/handler.py` déprécie à chaque appel et supprime en v17.


### 3. Déclarer le nœud dans `package.json`

Le credential reste déclaré une seule fois, quel que soit le nombre de nœuds du package :

```json
{
	"n8n": {
		"credentials": ["dist/credentials/FrappeApi.credentials.js"],
		"nodes": [
			"dist/nodes/Frappe/Frappe.node.js",
			"dist/nodes/FrappeTrigger/FrappeTrigger.node.js"
		]
	}
}
```

## Côté utilisateur

Dans n8n, une instance de credential « Frappe API » configurée pour un site est
sélectionnable depuis n'importe quel nœud Frappe. Un utilisateur qui gère plusieurs sites
crée une instance par site (« Frappe – prod », « Frappe – recette »), pas une par
application.

## Compatibilité à préserver

Le nom interne `frappeApi` et les noms de champs `siteUrl`, `apiKey`, `apiSecret` font
partie du contrat public : les workflows enregistrés y font référence. Les renommer
casserait les credentials déjà configurés chez les utilisateurs. Un champ **ajouté**
(par exemple un token alternatif) doit donc être optionnel et laisser le comportement
actuel inchangé par défaut.
