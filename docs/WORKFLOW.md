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

## Releases

Releases are automated by [release-please](https://github.com/googleapis/release-please):

1. Every merge to `main` updates (or opens) a **release PR** that accumulates changelog
   entries and the next semver bump computed from commit prefixes.
2. When you want to cut a release, merge that PR. release-please then tags `vX.Y.Z`,
   creates the GitHub Release with the changelog, and bumps `package.json`.

Nothing to remember: keep commit prefixes honest and merge the release PR when ready.

**Caveat:** the release PR is created by the Actions bot, so CI does not run on it
automatically (GitHub prevents `GITHUB_TOKEN`-created PRs from triggering workflows). It only
touches the changelog and version, so this is fine — but don't add real changes to it.
