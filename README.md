# 🛰️ OrbitWatch — Monitoramento orbital open-source

[Português](README.md) · [English](docs/README.en.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md) · [Русский](docs/README.ru.md)

**OrbitWatch** é um aplicativo web auto-hospedável para visualizar satélites ao redor da Terra em um globo 3D interativo, acompanhar suas órbitas e trilhas no solo (*ground tracks*) e prever passagens sobre uma estação de observação. O código original é disponibilizado sob a **licença MIT**.

> **Importante:** a posição é uma **previsão SGP4/SDP4 baseada nos elementos orbitais mais recentes disponíveis**, não telemetria ou rastreamento por radar em tempo real. Elementos antigos reduzem a precisão. A altitude dos pontos no globo é comprimida visualmente, mas os valores numéricos/API usam quilômetros reais.

## Principais recursos

- 🌎 Globo terrestre 3D em Three.js, com órbita do objeto selecionado, *ground track*, zoom, rotação e seleção por clique.
- 🛰️ Propagação orbital dinâmica no navegador (`satellite.js`) e API em Python (`Skyfield`, SGP4/SDP4).
- 🔎 Filtros por nome, **NORAD ID**, grupo/categoria e operador inferido. Os grupos podem incluir ISS/estações, satélites visíveis, GPS, meteorológicos, Starlink, OneWeb, Galileo e outros.
- 📍 Coordenadas manuais ou geolocalização autorizada pelo navegador, com azimute, elevação, distância e próximos passes.
- ⏱️ Relógio UTC, modo atual e simulação de −24 a +24 horas.
- 🗃️ Cache em JSON persistente, importação de TLE 2LE/3LE (inclusive Alpha-5), suporte ao formato moderno CelesTrak OMM/JSON e atualização periódica.
- 📱 Layout responsivo, modo claro/escuro e documentação REST em `/docs`.
- 🔒 Implantação local segura por padrão, opção de token de administrador, configuração por variáveis de ambiente e testes automatizados.

## Comece em um comando

Requisitos: **Docker Engine + Docker Compose v2**, com acesso à internet na primeira inicialização para baixar dependências e elementos orbitais.

```bash
docker compose up --build -d
```

Acesse **http://localhost:8000**. A API interativa está em **http://localhost:8000/docs**. Para acompanhar logs ou parar:

```bash
docker compose logs -f orbitwatch
docker compose down
```

O primeiro carregamento pode mostrar um catálogo vazio até a primeira consulta ao CelesTrak terminar. O navegador verifica o cache periodicamente. Em reinicializações posteriores, os dados persistem no volume `orbitwatch_data`.

### Grupos pré-configurados e demonstração

Por padrão o servidor importa os grupos públicos `stations`, `visual`, `gps-ops` e `weather`. Assim é possível procurar exemplos como a **Estação Espacial Internacional (NORAD 25544)**, **Hubble (20580)**, **NOAA-19 (33591)** e satélites GPS, conforme disponibilidade atual no CelesTrak. Também existe [uma watchlist de demonstração com IDs](examples/watchlist.json). Os TLEs não são fixados no código para evitar posições desatualizadas. Para incluir Starlink, selecione `Starlink` em “Importar grupo do CelesTrak” e clique em **Carregar**.

O arquivo [sample-historical-iss.tle](examples/sample-historical-iss.tle) serve **somente** para testar a importação de TLE; os dados são de 2019 e **não representam a posição atual**.

## Configuração

Copie `.env.example` para `.env` e ajuste, se necessário:

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `8000` | Porta externa do host |
| `BIND_ADDRESS` | `127.0.0.1` | Interface local; não exponha sem proteção |
| `DEFAULT_GROUPS` | `stations,visual,gps-ops,weather` | Grupos carregados automaticamente |
| `TLE_REFRESH_HOURS` | `6` | Intervalo de atualização (mínimo 2h) |
| `MAX_OBJECTS_PER_GROUP` | `15000` | Limite de objetos por conjunto |
| `ADMIN_TOKEN` | vazio | Token para importação e atualização manual; **obrigatório para uso público** |
| `DATA_DIR` | `/data` no contêiner | Local do cache persistente |

A atualização manual respeita o intervalo mínimo configurado para reduzir carga e respeitar o serviço upstream. **Os dados de CelesTrak estão sujeitos à política da própria fonte, não à licença MIT deste repositório.** Consulte [a política do CelesTrak](https://celestrak.org/usage-policy.php).

## Como usar

1. Aguarde o carregamento dos conjuntos orbitais. Filtre por grupo, nome ou NORAD.
2. Clique em um satélite na lista ou no globo: altitude, velocidade, inclinação, período e época dos elementos aparecem à direita.
3. Configure latitude e longitude manualmente ou clique em **Minha localização** (requer HTTPS ou `localhost` e consentimento do navegador).
4. Consulte as passagens previstas para as próximas 48 horas, com elevação mínima de 10 graus, e os ângulos de observação.
5. Arraste o controle temporal para simular outros horários. Use **Agora** para retornar ao horário atual.
6. Cole um conjunto TLE em **Importar TLE manual** ou escolha um arquivo `.tle`/`.txt`.

O campo *operador* é inferido a partir do nome do satélite e não deve ser tratado como um registro oficial. O navegador desenha até 1.200 satélites para preservar desempenho; o catálogo e a API podem conter mais.

## API REST

| Método | Rota | Uso |
|---|---|---|
| `GET` | `/api/health` | Status da API |
| `GET` | `/api/groups` | Grupos, horário da última atualização e erros |
| `GET` | `/api/satellites?q=ISS&group=stations&limit=50` | Busca/filtros/paginação |
| `GET` | `/api/satellites/25544` | Elementos do objeto |
| `GET` | `/api/position/25544?lat=-22.9&lon=-43.2` | Estado orbital + ângulos do observador |
| `GET` | `/api/positions?ids=25544,20580` | Estados de até 50 objetos |
| `GET` | `/api/passes/25544?lat=-22.9&lon=-43.2&hours=48` | Previsão de passagens |
| `POST` | `/api/groups/starlink/refresh` | Carrega/verifica um grupo autorizado |
| `POST` | `/api/import/tle` | Importa TLE em JSON `{"text":"..."}` |

Exemplo:

```bash
curl 'http://localhost:8000/api/position/25544?lat=-22.9068&lon=-43.1729'
curl 'http://localhost:8000/api/passes/25544?lat=-22.9068&lon=-43.1729&hours=48'
```

Se definir `ADMIN_TOKEN`, envie `Authorization: Bearer SEU_TOKEN` nos endpoints `POST`.

## Desenvolvimento sem Docker

Use Python 3.12+ e Node.js 22+:

```bash
python -m venv .venv
source .venv/bin/activate              # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
export DATA_DIR=./data                 # PowerShell: $env:DATA_DIR='./data'
cd backend && uvicorn app.main:app --reload --port 8000
```

Em outro terminal, na pasta `frontend`:

```bash
npm install
npm run dev
```

Abra **http://localhost:5173** (Vite usa proxy para `/api`). Para validar:

```bash
PYTHONPATH=backend pytest -q tests  # instale pytest
cd frontend && npm run check && npm run build
```

## Arquitetura

```
CelesTrak GP/OMM JSON ──HTTPS──> FastAPI/Cache JSON persistente
                                        ├─ Skyfield: posição/passes
TLE 2LE/3LE importado ────────────────> ┘
Frontend Vite + Three.js + satellite.js ──> Globo 3D / órbitas / ground tracks
```

Detalhamento da arquitetura: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Ativos da interface são servidos localmente; após a construção da imagem Docker, **não há dependência de CDN para a interface**. O servidor precisa de rede apenas para novos dados orbitais. O cache já disponível continua utilizável offline, sujeito à perda de precisão com o tempo.

## Segurança, contribuição e licença

Por padrão, a aplicação vincula-se apenas a `127.0.0.1`; para publicar na internet configure TLS, autenticação/proxy, limites de requisição e um `ADMIN_TOKEN` forte. Consulte [SECURITY.md](SECURITY.md). O local salvo pelo usuário fica no *localStorage* daquele navegador e é enviado somente à API da sua própria instalação para calcular passagens.

Contribuições, issues e pull requests são bem-vindos: leia [CONTRIBUTING.md](CONTRIBUTING.md), acrescente testes, evite commits de credenciais/TLEs pessoais e siga as convenções existentes. A licença do **código** está em [LICENSE](LICENSE) (MIT); créditos de imagens, bibliotecas e dados constam de [ATTRIBUTION.md](ATTRIBUTION.md).

### Publicar no GitHub

Crie um repositório público vazio chamado `orbitwatch` e execute na pasta extraída:

```bash
git init
git add .
git commit -m "Initial open-source OrbitWatch release"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/orbitwatch.git
git push -u origin main
```

Não use GitHub Pages para o backend (Pages hospeda apenas arquivos estáticos); utilize Docker em uma máquina/servidor e, opcionalmente, publique somente o frontend separadamente após configurar uma API alcançável.

---

**Powered by Pantheon Team © 2026** · OrbitWatch 1.0.0 · MIT
