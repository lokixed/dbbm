# Contributing

Read [docs/DESIGN.md](docs/DESIGN.md) first: it is the source of truth. If a change deviates from
it, update the design in the same pull request and say why.

## Set up

Python 3.12, Node 22 with Corepack, Docker. See "Development" in the [README](README.md).

```bash
make install-backend
corepack enable && cd frontend && yarn install
```

Use **yarn only** for the frontend (Yarn 4 via Corepack); never npm or pnpm. Commit `yarn.lock`.

## Before you open a pull request

```bash
cd backend && ruff check . && ruff format --check . && mypy && pytest -m "not integration"
cd frontend && yarn lint && yarn typecheck && yarn build
```

- Add tests with every feature (pytest for the backend).
- Type hints everywhere; keep functions small.
- Never build shell commands from strings. Use argument lists, never `shell=True`.
- Never log or return secrets. Redact them.
- Timestamps are UTC and primary keys are UUIDs.
- Ask before adding a dependency that is not in DESIGN.md.
- Update the docs in the same change as the behavior they describe.

## What CI runs

Work on a branch (for example `dev`) and open a pull request into `main`. Two workflows check
and publish it, and a third updates the maintainer's server:

| Workflow | Runs on | Jobs |
|---|---|---|
| `.github/workflows/ci.yml` ("CI") | pull requests | changes -> security -> backend + frontend |
| `.github/workflows/deploy.yml` ("Build and deploy") | a merge (push) to `main` | changes -> docker -> release -> pages + hub |
| `.github/workflows/update-server.yml` ("Update server") | a successful "Build and deploy" on `main` | update |

The checks run when the pull request is opened and again on every commit pushed to it. They do not
run again on the merge, so do not push straight to `main`: that skips them. The image is built,
tested and scanned only after the merge; if that fails, nothing is published.

In the first two, the `changes` job lists the changed files. The checks and the image build run only
when their files changed and are skipped otherwise. Release, pages and hub run on every push to
`main`, whatever changed. A failure stops every stage after it.

| Changed files | CI, on the pull request | Build and deploy, after the merge |
|---|---|---|
| `backend/`, `scripts/` | security checks, backend tests | image build and tests, then publish |
| `frontend/` | security checks, frontend checks | image build and tests, then publish |
| `Dockerfile`, `.dockerignore` | security checks | image build and tests, then publish |
| `.github/workflows/ci.yml` | all checks | publish only |
| `.github/workflows/deploy.yml` | security checks | image build and tests, then publish |
| anything else (`site/`, `docs/`, `README.md`, ...) | nothing | publish only |

"Publish" is release (image tags and, when the commits call for it, a new version), the GitHub Pages
deploy and the Docker Hub description. A failed GitHub Pages deploy or Docker Hub description update
fails the run.

"CI" and "Build and deploy" can be started by hand from the Actions tab and then skip nothing. A manual "Build and deploy"
publishes only on `main`, and does not run the CI checks first.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org): `feat: ...`, `fix: ...`, `docs: ...`,
`chore: ...`. The release version is calculated from them, so the type matters:

| Commit | Next version |
|---|---|
| `feat!: ...`, `fix(api)!: ...`, or a `BREAKING CHANGE:` line in the body | major |
| `feat: ...` / `feat(scope): ...` | minor |
| anything else (`fix`, `docs`, `chore`, ...) | patch |

## Releases

Releases are automatic and nobody types a version number. When the image build and tests pass on `main`, the
`release` job in `.github/workflows/deploy.yml` publishes the image to Docker Hub and GHCR.

- Every green push to `main` updates the `latest`, `edge` and `sha-<commit>` tags.
- It then calculates the next version with `scripts/release.py`: the latest stable `vX.Y.Z` tag plus
  the bump the commits since that tag call for. If nothing qualifies (no new commits), only the
  `latest`, `edge` and `sha` tags change.
- A release writes the version into `backend/app/version.py`, `backend/pyproject.toml` and
  `frontend/package.json`, moves the notes under `## [Unreleased]` in `CHANGELOG.md` to a dated
  section (or writes them from the commit subjects if that section is empty), builds and smoke-tests
  the image, pushes the image tags (`X.Y.Z` and `X.Y`, on top of `latest`, `edge` and `sha-<commit>`), commits `chore(release): vX.Y.Z`,
  tags it and creates the GitHub release.
- The job refuses instead of guessing: a malformed version, a tag that already exists, or a version
  that is not greater than the latest one stops the run with an error.
- To choose the version yourself, run the "Build and deploy" workflow from the Actions tab on `main` with
  `version` set (for example `2.0.0`), or force a `bump` (major, minor or patch) instead of reading the
  commit log. A repository with no stable tag, such as a fork, needs `version` for its first release.
- The release commit is pushed to `main` by the workflow, so bring it into your branch before you go on:
  `git pull --rebase origin main`. If main moved while a run was in progress, that run skips the release and the newer run
  publishes it.
- Write release notes by hand under `## [Unreleased]` in `CHANGELOG.md` when the commit subjects are
  not enough.
- The landing page is the static `site/index.html`, deployed to GitHub Pages by the `pages` job of the
  same workflow. Keep its tags and compose example in step with `docs/DOCKERHUB.md`.
- Do not create version tags by hand. The Docker Hub page shows `docs/DOCKERHUB.md`; it is updated
  on every release job.

## Updating the maintainer's server

`.github/workflows/update-server.yml` is for the maintainer's own server and is not part of building or
releasing DBBM. After "Build and deploy" has released a version, it asks
[DockRadar](https://github.com/ankityadavpurson/dockradar) to pull the new image and recreate the container.

- A run that released no version leaves the server alone. To update it anyway, start "Update server" from
  the Actions tab.
- The update restarts DBBM, so a backup running at that moment is marked `interrupted`. Do not merge while
  backups are running.
- A failure does not affect the release, which is already published. Fix the cause and re-run the job.
- A warning that the request timed out means the update was still running. Check the result in DockRadar.
- It is off unless the `DOCKRADAR_URL` variable is set, so forks skip it. The variable and secrets it needs
  are listed at the top of the file.
