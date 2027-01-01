# [camptocamp.org](https://www.camptocamp.org)

[![GitHub license](https://img.shields.io/github/license/c2corg/c2c_ui.svg)](https://github.com/c2corg/c2c_ui/blob/master/LICENSE)
![Continuous integration](https://github.com/c2corg/c2c_ui/workflows/Continuous%20integration/badge.svg?branch=master)
![Github Code scanning](https://github.com/c2corg/c2c_ui/workflows/Github%20Code%20scanning/badge.svg?branch=master)
[![Codacy Badge](https://app.codacy.com/project/badge/Grade/659b18a55fcd4f638fa36c4aa2976de8)](https://www.codacy.com/gh/c2corg/c2c_ui/dashboard?utm_source=github.com&utm_medium=referral&utm_content=c2corg/c2c_ui&utm_campaign=Badge_Grade)

## Architecture

This is the Vue3-based responsive web frontend of camptocamp.

Click a diagram for its interactive version.

### Frontend (c2c_ui)

[![Frontend (c2c_ui)](docs/architecture/frontend.png)](https://c2corg.github.io/v6_api/architecture/frontend.html)

### Local development

[![Local development](docs/architecture/local-dev.png)](https://c2corg.github.io/v6_api/architecture/local-dev.html)

## Setup

On any OS, install [git](https://git-scm.com/) and [node.js](https://nodejs.org/en/) (the current LTS, as in CI; some
development dependencies need at least 22.22.2 or 24.15, e.g. `nvm install --lts`). Then :

```bash
# Download camptocamp.org source code :
git clone https://github.com/c2corg/c2c_ui
cd c2c_ui

# Install dependencies. It's quite long, but you have to do it once.
npm ci
```

And now, let's launch

```bash
npm run serve
```

:heart: [http://localhost:8080](http://localhost:8080) :heart:

⚠️ The dev server starts on the **production** backend. To use a local API ([v6_api](https://github.com/c2corg/v6_api),
on `http://localhost:6543`, whose dev configuration allows this origin): `C2C_BACKEND=localhost npm run serve`.

The backend (`prod`, `preprod`, `localhost`), by precedence:

1. `?backend=<name>` in the URL (also what the backend selector of the navigation bar does);
2. the one chosen earlier **in this tab** (session storage: other tabs keep theirs; GitHub Pages previews opened in the
   same tab share it, as they share one origin);
3. `C2C_BACKEND` when the dev server starts or the app is built, otherwise `prod`.

Other tasks: `npm run lint`, `npm test` (unit tests), `npm run e2e` (Playwright), `npm run type-check`,
`npm run build`. See also [the wiki](https://github.com/c2corg/c2c_ui/wiki/Development-environment).

## Backend urls

The backend (API, media, images...) is chosen when the app **starts**, not when it is built, so the same Docker image
can serve any backend. Variables that are not set keep the production urls.

| Variable                  | Meaning                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `C2C_BACKEND`             | A backend known to the build (`prod`, `preprod`, `localhost`)                          |
| `C2C_API_URL`             | API, e.g. `https://api.example.org`                                                    |
| `C2C_MEDIA_URL`           | Media (images) storage                                                                 |
| `C2C_IMAGE_BACKEND_URL`   | Image upload backend                                                                   |
| `C2C_TRACKING_URL`        | Tracking service                                                                       |
| `C2C_MINIATURES_URL`      | Tracking miniatures storage                                                            |
| `C2C_FORUM_URL`           | Forum                                                                                  |
| `C2C_CAMPTOPO_STYLE_URL`  | Style of the CampTopo map layer, else the published one                                |
| `C2C_CAMPTOPO_TILES_URL`  | Server of its vector tiles (a cache of those of cartes.app), else that of the style    |
| `C2C_TRANSPORT_TILES_URL` | Server of the tiles of the public transport lines and stops, not offered without       |
| `C2C_RECAPTCHA_KEY`       | Public reCAPTCHA key of the domain serving the app                                     |
| `C2C_ENV_LABEL`           | Non-production environment name (`preprod`): shows a banner and prefixes the tab title |
| `TRACKS_OVERLAY_ENABLED`  | `false`, `0`, `no` or `off`: the Outings and Routes map overlays are not offered       |

The API reads `TRACKS_OVERLAY_ENABLED` too (it answers 503 when it is off): set it on both to relieve the servers.

With Docker (`LISTEN_FLAGS=` because, by default, the container expects the PROXY protocol of the production load
balancer; `PORT` is the port nginx listens on):

```bash
docker run --rm -p 8081:80 -e LISTEN_FLAGS= -e C2C_API_URL=http://localhost:6543 c2corg/c2c_ui
```

`npm run serve` reads the same `C2C_*_URL` variables for its `localhost` backend only (e.g. an API on another port:
`C2C_BACKEND=localhost C2C_API_URL=http://localhost:6544 npm run serve`); `C2C_BACKEND` is only its default there.
The CampTopo variables are read for every backend: every build offers the published style by default.
How it works: `docker/runtime-config.sh` writes `/config.js` when the container starts, `src/js/runtime-config.ts`
applies it on top of the build configuration (`vite.config.ts`).

## Previews de PR

Chaque PR build le front et le publie sur `gh-pages`, à l'URL `https://c2corg.github.io/c2c_ui/<nom-de-branche>/`
(`pr-<numéro>` pour une PR venant d'un fork), et poste (puis met à jour) un commentaire sur la PR avec son URL. Rien
ne tourne sur une PR en draft : la preview arrive quand elle passe "Ready for review".
La liste des previews : <https://c2corg.github.io/c2c_ui/> (`index.html` de la branche `gh-pages`).

- PR d'une branche du repo : `.github/workflows/ci.yml`, job `github-pages`, environnement `pr-preview`.
- PR d'un fork : son run `pull_request` n'a qu'un token en lecture seule, il ne peut que builder.
  `.github/workflows/gh-pages-fork-preview.yml` (`workflow_run`, toujours la version de `master`) publie ensuite ce
  build sans exécuter le code du fork, une fois l'environnement `fork-preview` approuvé par un mainteneur : les scripts
  de la preview tournent sur `c2corg.github.io`, à côté des autres previews (et de leur `localStorage`). Relire le code
  avant d'approuver.

**Configuration à faire une seule fois** (repo Settings, accès admin requis) : Settings → Environments →
`fork-preview` → "Required reviewers" → les mainteneurs. Sans cette règle, GitHub crée l'environnement sans protection
au premier run et la preview d'un fork part sans approbation. `pr-preview` (branches du repo, dont les auteurs ont déjà
le droit d'écrire sur `gh-pages`) et `github-pages-deploy` (`master`) restent sans règle.

Les tags (releases) ne sont pas publiés : rien ne supprimait leur dossier, et
un par release a fait dépasser au site la limite de 1 Go de GitHub Pages, ce
qui faisait échouer ses déploiements. Les previews d'une PR sont supprimées à
sa fermeture, celles d'un fork au passage quotidien
(`.github/workflows/gh-pages-cleanup.yml`).
