# 🛰️ OrbitWatch — Suivi orbital open source

[Português](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Русский](README.ru.md)

**OrbitWatch** est une application web auto-hébergeable permettant de visualiser des satellites sur un globe terrestre 3D interactif. Elle affiche les positions prédites, les orbites, les traces au sol (*ground tracks*) et les prochains passages au-dessus d'un observateur. Le code original est distribué sous licence permissive **MIT**.

> **Précision :** les positions proviennent de prédictions **SGP4/SDP4** sur la base d'éléments orbitaux publics. Ce n'est **pas** de la télémétrie ni une mesure radar en temps réel. Les éléments anciens deviennent moins fiables. Les altitudes sont comprimées dans le rendu 3D uniquement ; les mesures numériques/API restent en kilomètres réels.

## Fonctionnalités

- Globe terrestre 3D Three.js : rotation, zoom, satellites sélectionnables, trajectoire orbitale et trace au sol.
- Propagation locale avec `satellite.js` et calcul côté serveur avec `Skyfield` (SGP4/SDP4).
- Recherche par nom ou identifiant NORAD ; filtres par groupe/catégorie et opérateur déduit du nom.
- Heure UTC, mode actuel et simulation de −24 à +24 heures.
- Position géographique saisie manuellement ou autorisation du navigateur ; azimut, élévation, distance et prévisions de passages sur 48 heures.
- Données CelesTrak GP/OMM JSON (y compris les identifiants dépassant cinq chiffres), importation TLE 2LE/3LE et Alpha-5.
- Cache JSON persistant, mises à jour périodiques, interface claire/sombre, conception responsive et API REST.
- Déploiement Docker et jeton administrateur facultatif pour les actions de modification.

## Installation rapide avec Docker

Installez Docker Engine et Docker Compose v2. Depuis le dossier du projet :

```bash
docker compose up --build -d
```

Ouvrez **http://localhost:8000** (application) ou **http://localhost:8000/docs** (documentation interactive de l'API). Pour les journaux : `docker compose logs -f orbitwatch`. Pour arrêter : `docker compose down`. Le cache persiste dans le volume `orbitwatch_data`. Une connexion Internet est nécessaire au premier lancement pour télécharger les dépendances et données. Le catalogue peut être temporairement vide pendant le premier téléchargement CelesTrak.

### Exemple préconfiguré

Au démarrage, les groupes `stations`, `visual`, `gps-ops` et `weather` sont téléchargés. Selon la disponibilité, ils contiennent notamment la **Station spatiale internationale (NORAD 25544)**, **Hubble (20580)**, **NOAA-19 (33591)** et des satellites GPS. Voir la [liste de démonstration](../examples/watchlist.json). Chargez **Starlink** à la demande avec le menu d'importation des groupes. Aucun TLE prétendument récent n'est codé en dur ; l'[exemple ISS de 2019](../examples/sample-historical-iss.tle) est réservé aux tests d'importation et **ne doit pas** servir au suivi actuel.

## Configuration

Copiez `.env.example` vers `.env`, puis adaptez les valeurs :

| Variable | Défaut | Description |
|---|---|---|
| `PORT` | `8000` | Port HTTP |
| `BIND_ADDRESS` | `127.0.0.1` | Accès local uniquement par défaut |
| `DEFAULT_GROUPS` | `stations,visual,gps-ops,weather` | Groupes téléchargés au démarrage |
| `TLE_REFRESH_HOURS` | `6` | Intervalle de mise à jour, minimum 2 h |
| `MAX_OBJECTS_PER_GROUP` | `15000` | Nombre maximal d'objets par groupe |
| `ADMIN_TOKEN` | vide | Protège les imports/actualisations ; **indispensable en public** |
| `DATA_DIR` | `/data` sous Docker | Dossier de cache persistant |

Si la source ne répond plus, la dernière version valide du cache est conservée. Une demande manuelle respecte également l'intervalle de mise à jour. Les données CelesTrak obéissent à leurs [propres conditions](https://celestrak.org/usage-policy.php), indépendantes de la licence MIT du programme.

## Guide d'utilisation

1. Attendez le chargement du catalogue ; cherchez un nom, un numéro NORAD ou sélectionnez un groupe.
2. Cliquez sur un objet dans la liste ou sur le globe pour voir son altitude, sa vitesse inertielle, son inclinaison, sa période, ses coordonnées et la date des éléments orbitaux.
3. Saisissez les coordonnées de l'observateur, ou autorisez la géolocalisation sur `localhost` / HTTPS.
4. Consultez l'azimut, l'élévation, la distance et les passages prévus dans les 48 h pour une élévation d'au moins 10°.
5. Déplacez le curseur temporel pour examiner les prédictions passées/futures ; **Maintenant** revient à l'heure actuelle.
6. Importez des TLE au format deux ou trois lignes par copier-coller ou fichier `.tle`/`.txt` : ils restent dans le stockage local.

L'opérateur est **déduit approximativement du nom** et n'est pas un registre officiel. L'interface affiche au maximum 1 200 satellites à la fois pour préserver les performances ; le catalogue peut être plus grand.

## API REST

| Méthode | Route | Utilisation |
|---|---|---|
| `GET` | `/api/health` | État du serveur |
| `GET` | `/api/groups` | Groupes et état du cache |
| `GET` | `/api/satellites?q=ISS&limit=50` | Recherche, filtres, pagination |
| `GET` | `/api/satellites/25544` | Éléments de l'objet |
| `GET` | `/api/position/25544?lat=48.8&lon=2.3` | Position et angles de visée |
| `GET` | `/api/positions?ids=25544,20580` | Positions en lot (50 maximum) |
| `GET` | `/api/passes/25544?lat=48.8&lon=2.3&hours=48` | Prochains passages |
| `POST` | `/api/groups/starlink/refresh` | Charger/vérifier un groupe autorisé |
| `POST` | `/api/import/tle` | JSON `{"text":"..."}` |

```bash
curl 'http://localhost:8000/api/position/25544?lat=48.8566&lon=2.3522'
curl 'http://localhost:8000/api/passes/25544?lat=48.8566&lon=2.3522&hours=48'
```

Avec `ADMIN_TOKEN`, ajoutez l'en-tête `Authorization: Bearer VOTRE_JETON` pour les requêtes POST.

## Développement local sans Docker

Il faut Python 3.12+ et Node.js 22+.

```bash
python -m venv .venv
source .venv/bin/activate              # Windows : .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
export DATA_DIR=./data                 # PowerShell : $env:DATA_DIR='./data'
cd backend && uvicorn app.main:app --reload --port 8000
```

Dans un autre terminal :

```bash
cd frontend
npm install
npm run dev
```

Ouvrez **http://localhost:5173** (proxy `/api` vers FastAPI). Tests : installez pytest puis exécutez `PYTHONPATH=backend pytest -q tests` ; dans `frontend`, `npm run check && npm run build`. GitHub Actions lance ces vérifications.

## Architecture, sécurité, contributions et licence

FastAPI interroge une liste limitée de groupes CelesTrak et enregistre les éléments GP/OMM dans un cache JSON atomique ; Skyfield calcule les positions et passages. Le frontend Three.js/satellite.js projette les satellites sur une texture terrestre NASA intégrée au projet. Voir [ARCHITECTURE.md](ARCHITECTURE.md). Après compilation, **aucun CDN n'est requis pour afficher l'interface**. Le cache fonctionne hors ligne, mais vieillit.

L'application n'écoute par défaut que sur `127.0.0.1`. Pour une publication publique, configurez HTTPS, un proxy sécurisé, une limitation du débit, une authentification et un `ADMIN_TOKEN` robuste ; consultez [SECURITY.md](../SECURITY.md). Les coordonnées de l'observateur sont stockées dans le localStorage du navigateur et envoyées seulement à **votre propre serveur** pour les calculs, jamais à CelesTrak.

Contribuez en ouvrant une issue, en créant une branche et en proposant une pull request avec tests : [CONTRIBUTING.md](../CONTRIBUTING.md). Licence du code : [MIT](../LICENSE). Attributions pour les données, images et bibliothèques : [ATTRIBUTION.md](../ATTRIBUTION.md).

### Publier sur GitHub

Créez un dépôt public vide puis exécutez :

```bash
git init && git add . && git commit -m "Première version OrbitWatch"
git branch -M main
git remote add origin https://github.com/VOTRE_COMPTE/orbitwatch.git
git push -u origin main
```

GitHub Pages ne peut pas héberger l'API Python : utilisez Docker ou un serveur backend distinct.

**Powered by Pantheon Team © 2026** · OrbitWatch 1.0.0 · MIT
