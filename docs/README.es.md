# 🛰️ OrbitWatch — Rastreador orbital de código abierto

[Português](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Русский](README.ru.md)

**OrbitWatch** es una aplicación web autoalojable que muestra satélites en un globo terrestre 3D interactivo. Permite estudiar sus posiciones, órbitas, trayectorias sobre la superficie (*ground tracks*) y próximas pasadas sobre un observador. El código original tiene licencia **MIT**.

> **Precisión:** las posiciones son **predicciones SGP4/SDP4 basadas en elementos orbitales**, no telemetría ni mediciones de radar en tiempo real. Los elementos antiguos pierden precisión. La altitud se comprime visualmente en 3D; los valores numéricos y la API usan kilómetros reales.

## Funciones

- Globo 3D Three.js con rotación, zoom, selección de satélites, órbita y proyección de su trayectoria terrestre.
- Propagación orbital en el navegador mediante `satellite.js` y en el servidor mediante `Skyfield`.
- Búsqueda por nombre o identificador NORAD, filtros por grupo/categoría y operador inferido.
- Tiempo actual UTC y simulación desde −24 hasta +24 horas.
- Ubicación manual o geolocalización autorizada, azimut, elevación, distancia y predicción de pasadas durante 48 horas.
- CelesTrak GP/OMM JSON, compatible con identificadores de más de cinco dígitos, e importación de TLE clásicos 2LE/3LE con Alpha-5.
- Caché JSON persistente, actualización periódica, modo claro/oscuro, interfaz adaptable y API REST documentada.
- Docker, variables de entorno y token opcional de administrador para las operaciones de escritura.

## Instalación con Docker

Instala Docker Engine y Docker Compose v2. Desde la carpeta del proyecto:

```bash
docker compose up --build -d
```

Abre **http://localhost:8000** para la interfaz y **http://localhost:8000/docs** para la documentación interactiva de la API. Consulta los registros con `docker compose logs -f orbitwatch` y detén el servicio con `docker compose down`. La caché se conserva en el volumen `orbitwatch_data`. En la primera ejecución se necesita conexión a internet; es posible que el catálogo aparezca vacío hasta completar la consulta inicial al CelesTrak.

### Datos iniciales de demostración

Se descargan automáticamente los grupos `stations`, `visual`, `gps-ops` y `weather`. Normalmente incluyen la **EEI/ISS (NORAD 25544)**, **Hubble (20580)**, **NOAA-19 (33591)** y satélites GPS, según la disponibilidad actual. Hay una [lista de demostración de identificadores](../examples/watchlist.json). El grupo grande **Starlink** se puede cargar desde el selector correspondiente. El [TLE histórico de la ISS de 2019](../examples/sample-historical-iss.tle) es únicamente una muestra de importación; **no** sirve para rastreo actual.

## Configuración

Copia `.env.example` a `.env` y modifica las variables necesarias:

| Variable | Valor inicial | Función |
|---|---|---|
| `PORT` | `8000` | Puerto HTTP |
| `BIND_ADDRESS` | `127.0.0.1` | Escucha solo en el equipo local |
| `DEFAULT_GROUPS` | `stations,visual,gps-ops,weather` | Grupos importados al arrancar |
| `TLE_REFRESH_HOURS` | `6` | Intervalo de actualización; mínimo 2 horas |
| `MAX_OBJECTS_PER_GROUP` | `15000` | Límite por grupo |
| `ADMIN_TOKEN` | vacío | Protege importación/actualización; **configúralo si expones el sitio** |
| `DATA_DIR` | `/data` en Docker | Directorio persistente |

Cuando falla la fuente, se mantiene la última caché válida. Las actualizaciones manuales también respetan el intervalo para evitar solicitudes excesivas. Los datos de CelesTrak están sujetos a sus [normas de uso](https://celestrak.org/usage-policy.php), separadas de la licencia MIT del código.

## Manual de uso

1. Espera la carga del catálogo y busca un nombre o NORAD, o elige un grupo.
2. Selecciona un objeto en la lista o en el globo. Consulta altitud, velocidad inercial, inclinación, período, coordenadas y antigüedad de los elementos.
3. Escribe latitud y longitud o permite la geolocalización (necesita `localhost` o HTTPS).
4. Observa azimut, elevación y distancia; consulta pasadas en las próximas 48 horas con elevación mínima de 10°.
5. Utiliza el control temporal para estudiar pasado/futuro y **Ahora** para volver al momento actual.
6. Pega archivos TLE de dos o tres líneas o selecciona un archivo `.tle`/`.txt`; se guardarán en el volumen local.

El operador se **deduce del nombre** y no es una identificación oficial. La vista 3D limita la representación a 1200 satélites para mejorar el rendimiento; el catálogo puede contener más.

## API REST

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/health` | Estado del servicio |
| `GET` | `/api/groups` | Grupos y caché |
| `GET` | `/api/satellites?q=ISS&limit=50` | Búsqueda, filtros y paginación |
| `GET` | `/api/satellites/25544` | Elementos del satélite |
| `GET` | `/api/position/25544?lat=40&lon=-74` | Posición y ángulos del observador |
| `GET` | `/api/positions?ids=25544,20580` | Posiciones en lote (hasta 50) |
| `GET` | `/api/passes/25544?lat=40&lon=-74&hours=48` | Pasadas previstas |
| `POST` | `/api/groups/starlink/refresh` | Importar/verificar un grupo permitido |
| `POST` | `/api/import/tle` | JSON `{"text":"..."}` |

```bash
curl 'http://localhost:8000/api/position/25544?lat=40.7&lon=-74.0'
curl 'http://localhost:8000/api/passes/25544?lat=40.7&lon=-74.0&hours=48'
```

Si defines `ADMIN_TOKEN`, agrega la cabecera `Authorization: Bearer TU_TOKEN` a las solicitudes POST.

## Desarrollo sin Docker

Requisitos: Python 3.12+ y Node.js 22+.

```bash
python -m venv .venv
source .venv/bin/activate             # Windows: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
export DATA_DIR=./data                # PowerShell: $env:DATA_DIR='./data'
cd backend && uvicorn app.main:app --reload --port 8000
```

En una segunda terminal:

```bash
cd frontend
npm install
npm run dev
```

Abre **http://localhost:5173**. Vite redirige `/api` al backend. Pruebas: `PYTHONPATH=backend pytest -q tests` (instala pytest); en `frontend`: `npm run check && npm run build`. La integración continua está en GitHub Actions.

## Arquitectura, seguridad, contribuciones y licencia

FastAPI almacena elementos CelesTrak GP/OMM en una caché JSON persistente con escritura atómica y lista de grupos permitidos. Skyfield calcula posiciones y pasadas; Three.js y satellite.js actualizan la visualización entre consultas. Consulta [ARCHITECTURE.md](ARCHITECTURE.md). Tras la compilación los archivos de la interfaz se sirven **localmente, sin CDN**. La caché funciona desconectada, aunque pierde vigencia con el tiempo.

La configuración predeterminada escucha en `127.0.0.1`. Para exposición pública, establece `ADMIN_TOKEN`, HTTPS, un proxy con autenticación/rate limiting y controles apropiados; véase [SECURITY.md](../SECURITY.md). La ubicación del observador se guarda en el localStorage del navegador y solo se envía a tu propio backend para calcular pasadas, nunca a CelesTrak.

Para contribuir: abre un issue, crea un fork/rama, añade pruebas y envía un pull request. Lee [CONTRIBUTING.md](../CONTRIBUTING.md). Licencia del código: [MIT](../LICENSE); atribuciones de imagen, datos y dependencias: [ATTRIBUTION.md](../ATTRIBUTION.md).

### Publicar en GitHub

Crea un repositorio público vacío y ejecuta:

```bash
git init && git add . && git commit -m "Versión inicial de OrbitWatch"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/orbitwatch.git
git push -u origin main
```

GitHub Pages no puede alojar la API Python: utiliza Docker u otro servidor para el backend.

**Powered by Pantheon Team © 2026** · OrbitWatch 1.0.0 · MIT
