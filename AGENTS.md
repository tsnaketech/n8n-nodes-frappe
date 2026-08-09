# AGENTS.md

Guide pour les agents IA travaillant sur ce dépôt.

## Contexte du projet

Package de nœuds communautaires n8n, écrit en TypeScript, publié sous le nom
`n8n-nodes-frappe`. Il expose **un seul nœud**, `Frappe`, qui est le nœud **générique** de
la famille : il pilote n'importe quel doctype d'un site Frappe ou ERPNext, choisi à
l'exécution.

C'est le septième package d'une suite. Les six autres — `n8n-nodes-frappe-crm`,
`-helpdesk`, `-hrms`, `-insights`, `-lending`, `-learning` — couvrent chacun les doctypes
d'une application, avec des champs choisis à la main. Celui-ci couvre tout le reste : sur le
site de référence, 766 doctypes non-table dont l'immense majorité n'aura jamais de nœud
dédié.

Le nœud **ERPNext livré avec n8n** (`n8n-nodes-base`) occupe partiellement ce terrain — c'est
en réalité un nœud Frappe générique mal nommé. Le README documente les écarts, tous constatés
dans son code livré : CRUD seulement, `body` et `qs` hoistés hors de la boucle d'items,
pagination qui duplique un enregistrement par frontière de page, `// TODO: filters not
working`, tout 403 réécrit en `DocType unavailable.`, pas de `continueOnFail`, credential
`erpNextApi` distinct. À son crédit : `usableAsTool` et un `pairedItem` correct.

Le dépôt est sous git, `origin` pointant sur
`github.com/tsnaketech/n8n-nodes-frappe`. La CI et la publication npm se déclenchent
depuis GitHub — voir `.github/workflows/`.

## Règle n°0 — le credential et le transport se copient

`credentials/FrappeApi.credentials.ts` et `nodes/Frappe/GenericFunctions.ts` sont **des
copies**, jamais des réécritures. Source de vérité : `n8n-nodes-frappe-learning`, la version
la plus récente de la famille.

Le bug à ne jamais réintroduire est dans `test.request.baseURL` du credential :

```ts
// ✅ correct — rejoue normalizeSiteUrl() sous forme d'expression, chemin de SPA compris
baseURL: SITE_URL_EXPRESSION,

// ❌ version périmée — ne retire que le slash final
baseURL: '={{$credentials.siteUrl.replace(new RegExp("/+$"), "")}}',
```

Sans le retrait du chemin de SPA, un `siteUrl` du type `https://site/lms` envoie le test sur
`/lms/api/method/frappe.auth.get_logged_user` : le routeur de la SPA peut répondre sa propre
page HTML en **200**, aucune règle ne se déclenche, et **le test passe au vert avec des clés
fausses**. La duplication de la logique entre le credential et `GenericFunctions.ts` est
délibérée — un credential est chargé sans le nœud et ne peut pas importer le transport. Les
deux listes de chemins de SPA doivent rester alignées, **dans les sept packages**.

Garder aussi le commentaire sur la règle `responseSuccessBody` / `Guest` : en **Frappe 15** un
appel non authentifié répond `200 {"message":"Guest"}` ; en **Frappe 16** il lève une
`PermissionError` → `403` et la règle devient inatteignable, mais elle reste nécessaire pour
les sites en v15. Des clés fausses donnent `401` dans les deux versions.

`GenericFunctions.ts` est le fichier commun **plus** deux ajouts propres à ce package,
appendus en fin de fichier pour que la partie partagée reste une copie mot pour mot :
`frappeMethodCall` (verbe HTTP au choix) et `frappeRunDocMethod` (repris tel quel du package
Helpdesk, donc sur la route `/api/resource/…`). La base commune est identique dans les sept
packages — voir le tableau de `docs/CREDENTIALS.md` avant de reporter un correctif.

## Structure

```
nodes/Frappe/
  Frappe.node.ts                  description du nœud + boucle execute
  GenericFunctions.ts             transport partagé (voir règle n°0)
  types.ts                        fieldtype Frappe → FieldType n8n, fieldtypes de layout
  methods/
    listSearch.ts                 searchDoctypes, searchDocuments
    resourceMapping.ts            getFieldsForCreate, getFieldsForUpdate, loadDoctypeMeta
                                  (+ fusion des Custom Fields, voir plus bas)
  descriptions/
    CommonDescription.ts          docType, documentId, options de Get Many
    DocumentDescription.ts        opérations et champs de la ressource Document
    MethodDescription.ts          opérations et champs de la ressource Method
credentials/FrappeApi.credentials.ts
icons/frappe.svg, frappe.dark.svg
docs/CREDENTIALS.md               architecture du credential partagé, sept packages
.github/workflows/ci.yml          lint + build sur PR et push sur main
.github/workflows/publish.yml     publication npm avec provenance sur tag *.*.*
```

`tsconfig.json` compile `credentials/**` et `nodes/**` vers `dist/`. Les chemins déclarés
dans `package.json` → `n8n.nodes` / `n8n.credentials` pointent vers `dist/`, pas vers les
sources : **toute création ou renommage de nœud doit être répercuté dans ces deux tableaux**,
sinon n8n ne charge rien et il n'y a aucune erreur explicite.

## Commandes

```bash
npm install
npm run build        # n8n-node build → dist/ (JS compilé + icônes copiées)
npm run build:watch  # tsc --watch
npm run dev          # n8n-node dev (boucle de dev avec n8n)
npm run lint         # n8n-node lint — même commande que la CI
npm run lint:fix
npm run release      # release interactive : lint, build, bump, tag, push → déclenche publish.yml
```

La CI n'exécute que `npm ci`, `npm run lint`, `npm run build`. Il n'y a **aucun test** dans le
dépôt et aucun runner de test configuré ; **ne pas inventer `npm test`**.

## Vérification

Sans runner, la vérification passe par le nœud **compilé** et un `IExecuteFunctions`
bouchonné, écrit **hors du dépôt** (scratchpad). Le harnais `require()` le nœud depuis
`dist/`, fournit `getInputData`, `getNodeParameter`, `getTimezone`, `continueOnFail`,
`getNode`, `getCredentials` et un `helpers.httpRequestWithAuthentication` implémenté sur
`fetch` avec l'en-tête `token`.

Site de référence : `FRAPPE_URL`, `FRAPPE_API_KEY`, `FRAPPE_API_SECRET` (variables
d'environnement), Frappe Framework **16.29.0**, apps `frappe, erpnext, hrms, lending, lms,
insights, crm, helpdesk, wiki, blog, draw, payments, telephony`.

Mettre `siteUrl` à `${FRAPPE_URL}/lms` dans le harnais : c'est ce qui exerce
`normalizeSiteUrl()`.

Ce qui a été couvert lors de la mise en place, et qu'un changement de fond doit re-couvrir :

- CRUD sur `ToDo` (non submittable, un seul champ `reqd`) ;
- Submit / Cancel sur `Training Event` (submittable, champs `reqd` autonomes) — confirme au
  passage que `frappe.client.submit` et `frappe.client.cancel` sont whitelistés ;
- Rename sur un doctype à `autoname` libre (`Blog Category`) ;
- Get Many avec `filters`, `order_by`, `limit`, puis `returnAll` sur un doctype de plus de
  100 lignes (`Country`, 250) en comparant à `frappe.client.get_count` : **aucun doublon** en
  frontière de page ;
- multi-items : deux items aux champs différents, vérifier qu'aucun champ de l'item 1
  n'apparaît dans l'item 2 ;
- erreurs : le message Frappe doit remonter tel quel ;
- `getFieldsForCreate` sur `ToDo`, `Training Event` et `Sales Invoice` : ni Section Break ni
  Column Break, et les `Select` portent leurs options ;
- test du credential dans l'interface n8n avec `siteUrl` en `.../lms` **et** des clés fausses :
  il doit passer au **rouge**.

## Conventions de code

- **Langue** : code, commentaires et libellés d'interface en **anglais**. Ce fichier reste en
  **français**, comme dans les six autres packages.
- Prettier (`prettier.config.js`) : **tabulations**, largeur 100, guillemets simples,
  points-virgules, virgules finales partout, fins de ligne LF.
- ESLint : config `@n8n/node-cli/eslint`, non personnalisée. Elle impose les règles n8n sur le
  nommage des paramètres, `displayName`, l'ordre alphabétique des options, etc. — ce sont de
  vraies contraintes de la plateforme, ne pas les désactiver par commentaire sans raison.
- **Point final des `description`** : la règle n'est pas « jamais de point », elle dépend du
  nombre de phrases (`node-param-description-{excess,missing}-final-period`, comptage sur
  `split('. ')`).

  | Description                             | Point final    |
  | --------------------------------------- | -------------- |
  | 1 phrase                                | **interdit**   |
  | 2 phrases                               | **obligatoire** |
  | 3 phrases et plus                       | non contraint  |
  | se terminant par `</code>` ou `---`     | exempté        |
  | contenant deux blancs consécutifs       | règle inactive |

  Les deux règles sont `fixable` : **lancer `npm run lint:fix` avant de lire les erreurs**.
- TypeScript en `strict`, avec `noUnusedLocals` et `noImplicitReturns` : du code mort ou une
  branche sans `return` casse le build.
- Importer les types depuis `n8n-workflow` en `import type`, et les valeurs
  (`NodeConnectionTypes`, `NodeOperationError`) en import normal.

## Patterns n8n à respecter

- Requêtes HTTP : passer par les helpers de `GenericFunctions.ts`, jamais par `fetch`/`axios`.
- **Construire le corps de requête à l'intérieur de la boucle d'items.** C'est précisément le
  bug du nœud ERPNext intégré : un `body` hoisté conserve les champs de l'item précédent.
- Boucle sur les items : itérer `this.getInputData()`, renseigner `pairedItem: { item: i }` sur
  chaque sortie, et honorer `this.continueOnFail()` avant de relancer l'erreur.
- Erreurs : `frappeApiRequest` lève déjà un `NodeApiError` portant le message Frappe. Le
  `catch` de la boucle ne doit envelopper que les erreurs **inattendues**.
- Le nœud expose `usableAsTool: true` — garder les `description` et `action` des opérations
  lisibles, elles servent de documentation à l'agent.
- Dates : `normalizeDates()` est piloté par le **fieldtype** lu dans la meta, jamais par une
  liste de noms de champs — le nœud écrit n'importe quel doctype. Si la meta est illisible
  (permission manquante sur `DocType`), `assertNormalizableWithoutMeta()` refuse les valeurs
  portant un fuseau explicite plutôt que de les envoyer telles quelles : une valeur naïve est
  déjà dans la forme attendue, une valeur zonée ne l'est pas et serait décalée en silence.
- **`docType` et `documentId` sont des `resourceLocator`** (modes recherche et saisie libre,
  alimentés par `searchDoctypes` / `searchDocuments`). Les lire **toujours** avec
  `{ extractValue: true }` : sans ça, `getNodeParameter` rend l'objet `{ __rl, mode, value }`
  et l'URL reçoit `[object Object]`. Même règle dans les six packages applicatifs.
- Rien de spécifique à un doctype dans `GenericFunctions.ts`. La meta du doctype est lue à
  l'exécution (`loadDoctypeMeta`) et mise en cache par exécution, jamais codée en dur : c'est
  ce qui remplace les listes `DATE_FIELDS` / `TIME_FIELDS` des nœuds applicatifs.

## Meta du doctype : les Custom Fields ne sont pas dans `DocType.fields`

`loadDoctypeMeta()` lit `/api/resource/DocType/<nom>` **puis** les documents `Custom Field` du
doctype, et les fusionne en respectant leur ancre `insert_after` — l'ordre du formulaire Desk,
qui compte sur un doctype à plus de cent champs.

Ce n'est pas un raffinement. Frappe garde les champs ajoutés après coup dans un doctype
distinct et ne les assemble qu'en mémoire : la lecture REST renvoie donc un schéma
**incomplet**. Sur une instance Frappe HR standard, `Employee.grade`, `employment_type` et
`default_shift` sont des Custom Fields. Deux conséquences, mesurées :

- le resource mapper n'offrait aucun moyen d'écrire ces champs ;
- `normalizeDates()` ne voyait pas un champ Date personnalisé, dont la valeur partait en
  ISO 8601 avec décalage au lieu de la forme naïve que Frappe stocke — c'est le cas de
  `value_date` sur `Sales Invoice`, `GL Entry` et `Journal Entry`.

La lecture des `Custom Field` **dégrade au lieu d'échouer** : ce doctype a sa propre
permission, et perdre les personnalisations vaut mieux que perdre le doctype. Ne pas
transformer ce `catch` en erreur.

Corollaire pour les autres packages : pour savoir si un champ est un `Link` et vers quoi, il
faut interroger les deux sources, pas seulement `DocType.fields`.

## Documentation

Quatre READMEs traduits (`README.md`, `.fr.md`, `.es.md`, `.de.md`). Un changement visible par
l'utilisateur (nouvelle opération, nouveau credential, prérequis) doit être répercuté dans
**les quatre**, sinon les traductions divergent silencieusement.

`docs/CREDENTIALS.md` décrit l'architecture du credential partagé pour les **sept** packages ;
une modification du credential ou du transport s'y documente.

## GitHub Actions

Les workflows GitHub Actions doivent toujours utiliser des versions existantes et stables
des actions officielles. **Ne jamais inventer ou supposer une version majeure.**

- Vérifier la dernière version disponible avant de modifier un workflow.
- Préférer un tag de version (`@v4`, `@v5`, etc.) ou, idéalement, un commit SHA lorsque la
  reproductibilité ou la sécurité est importante.
- Si la version n'est pas certaine, consulter le dépôt officiel de l'action plutôt que de
  la deviner.

## Publication

`publish.yml` se déclenche sur un tag `*.*.*` et publie sur npm avec provenance (exigence n8n
depuis mai 2026). Nécessite `@n8n/node-cli` ≥ 0.23.0. Ne pas publier manuellement
(`npm publish`) : cela produit un package sans attestation de provenance, que n8n refusera.
