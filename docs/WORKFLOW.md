# Workflow

## Branches

Never commit to `main` directly. Branch from `main` using conventional prefixes:

```
feat/board-screen      fix/judging-threshold      chore/bump-deps
ci/release-please      docs/roadmap-update        refactor/game-state
```

Open a PR (`gh pr create`), let CI pass, then **squash-merge** with a conventional title —
squashing keeps `main` history one conventional commit per PR, which is what drives releases.

## Conventional commits

Commit messages (and PR titles) follow [Conventional Commits](https://www.conventionalcommits.org):

| Prefix                                     | Use for                       | Release effect                   |
| ------------------------------------------ | ----------------------------- | -------------------------------- |
| `feat:`                                    | New user-facing functionality | Minor version bump               |
| `fix:`                                     | Bug fixes                     | Patch version bump               |
| `feat!:` / `BREAKING CHANGE:`              | Breaking changes              | Major version bump               |
| `chore:` `ci:` `docs:` `refactor:` `test:` | Everything else               | No bump, excluded from changelog |

## Before you open the PR

- `pnpm check` is green, with `TEST_DATABASE_URL` set so the user-data tests actually run (see
  the [README](../README.md#tests-and-checks)).
- Behavior changes come with tests, and you have watched each new test fail.
- UI changes have been looked at in a real browser.
- The docs that describe what you changed are updated in the same PR.

[CLAUDE.md](../CLAUDE.md) has the full standards.

## Releases

Releases are automated by [release-please](https://github.com/googleapis/release-please)
(`.github/workflows/release-please.yml`):

1. Every merge to `main` updates (or opens) a **release PR** that accumulates changelog
   entries and the next version, computed from commit prefixes.
2. **Merging that PR is the release, and the release is the deploy.** release-please tags
   `vX.Y.Z`, publishes the GitHub Release, bumps `package.json`, and starts the deploy
   workflow. Merge it whenever you want to ship; it accumulates until then.
3. The deploy takes several minutes and ends by smoke-testing the live site. Watch it with
   `gh run watch`. What it does, and what to do if it fails, is in
   [DEPLOYMENT.md](DEPLOYMENT.md#how-deploys-work).

Good to know:

- **The release PR gets no CI.** GitHub does not run workflows on PRs opened by the Actions
  bot. It only touches the changelog and version, so merge it on sight, and never add real
  changes to it.
- **A breaking change bumps the major version even before 1.0**, so a stray `feat!:` would
  release v1.0.0. That version is meant to be a deliberate milestone.
- `docs:`, `chore:` and the other no-release prefixes ship with the next release that has a
  `feat:` or `fix:` in it. To deploy `main` without one, run the Deploy workflow by hand.
- `CHANGELOG.md` is generated and excluded from Prettier. Never edit it.
- To force a version, merge a commit whose body has a `Release-As: x.y.z` footer.
