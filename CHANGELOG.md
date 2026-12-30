# Changelog

## [0.7.1](https://github.com/d-kilc/jeopardy/compare/v0.7.0...v0.7.1) (2026-12-30)


### Bug Fixes

* keep members signed in when they come back after a while ([#72](https://github.com/d-kilc/jeopardy/issues/72)) ([b8a4dc1](https://github.com/d-kilc/jeopardy/commit/b8a4dc152d55801ff2731b4d0e051a6792dce69c))
* stop CloudFront replacing API 403s with a cacheable app shell ([#70](https://github.com/d-kilc/jeopardy/issues/70)) ([bc96c41](https://github.com/d-kilc/jeopardy/commit/bc96c415f4baab9829c8c85ce3978ef0a8fa4ca9))

## [0.7.0](https://github.com/d-kilc/jeopardy/compare/v0.6.0...v0.7.0) (2026-09-17)


### Features

* "Close enough" — let the player overrule a wrong judgment ([#60](https://github.com/d-kilc/jeopardy/issues/60)) ([dbc940b](https://github.com/d-kilc/jeopardy/commit/dbc940bdd3ac6bcde3240f73b0fe92241a8822f8))


### Bug Fixes

* gate routes on membership, not merely on being signed in ([#58](https://github.com/d-kilc/jeopardy/issues/58)) ([e83deae](https://github.com/d-kilc/jeopardy/commit/e83deaed0245e3fcc126984cf255f72014211fe7))

## [0.6.0](https://github.com/d-kilc/jeopardy/compare/v0.5.0...v0.6.0) (2026-08-31)


### Features

* **api:** token verification and account endpoints ([#47](https://github.com/d-kilc/jeopardy/issues/47)) ([01216f2](https://github.com/d-kilc/jeopardy/commit/01216f26b8ce120fcd348549bff37c61c03f1fcb))
* **api:** user-data store — accounts, invites, and game history ([#43](https://github.com/d-kilc/jeopardy/issues/43)) ([16a120d](https://github.com/d-kilc/jeopardy/commit/16a120d9c5e3e11bfaa7a4585d67a0d3c40ade91))
* **infra:** Cognito user pool and the user-data secret ([#45](https://github.com/d-kilc/jeopardy/issues/45)) ([9cd2e66](https://github.com/d-kilc/jeopardy/commit/9cd2e66ba209c49c099050d7a2d48fe637c1b118))
* **infra:** federate Google into the Cognito user pool ([#46](https://github.com/d-kilc/jeopardy/issues/46)) ([f2c31dc](https://github.com/d-kilc/jeopardy/commit/f2c31dce86268b0a4660a3b94101d6b37ccfab7a))
* make the app private — no anonymous play ([#50](https://github.com/d-kilc/jeopardy/issues/50)) ([6cc4daa](https://github.com/d-kilc/jeopardy/commit/6cc4daa1da0416c9c922917aca6f7234c779a481))
* server-backed history, invite tooling, and the v0.6.0 docs sweep ([#51](https://github.com/d-kilc/jeopardy/issues/51)) ([97feed6](https://github.com/d-kilc/jeopardy/commit/97feed68390cdd0dd53c78017e88ffae2c77bf4a))
* **web:** Google sign-in and invite redemption ([#48](https://github.com/d-kilc/jeopardy/issues/48)) ([b16b35f](https://github.com/d-kilc/jeopardy/commit/b16b35f659110fbc656d128ae78cf603e458aa76))


### Bug Fixes

* **infra:** sync the Google client secret into Cognito on every deploy ([#49](https://github.com/d-kilc/jeopardy/issues/49)) ([63ae08d](https://github.com/d-kilc/jeopardy/commit/63ae08d0d9614b7eec1c7030f5a7ec001ca2d1d3))

## [0.5.0](https://github.com/d-kilc/jeopardy/compare/v0.4.0...v0.5.0) (2026-08-30)


### Features

* cost hardening and release-triggered deploys ([#35](https://github.com/d-kilc/jeopardy/issues/35)) ([de15dde](https://github.com/d-kilc/jeopardy/commit/de15dde9d5e8a9b9d3ec01b343c0f21f4633e359))


### Bug Fixes

* match GitHub's immutable-id OIDC subject format ([#38](https://github.com/d-kilc/jeopardy/issues/38)) ([ebe06c7](https://github.com/d-kilc/jeopardy/commit/ebe06c7b2b3a18ee20d6140ee69456e407f55a51))
* OIDC trust for environment-based subject; autoscaling cap of 2 ([#37](https://github.com/d-kilc/jeopardy/issues/37)) ([10d8153](https://github.com/d-kilc/jeopardy/commit/10d8153a969cfc121a2b5db3982be5c7b543383b))

## [0.4.0](https://github.com/d-kilc/jeopardy/compare/v0.3.0...v0.4.0) (2026-08-30)


### Features

* CDK infrastructure — web, API, CD role, and guardrails ([#34](https://github.com/d-kilc/jeopardy/issues/34)) ([c2e262c](https://github.com/d-kilc/jeopardy/commit/c2e262c9e48cbae0ebfe01dd100b40f9e8c8cd9b))
* deployment ADR and self-contained API container image ([#31](https://github.com/d-kilc/jeopardy/issues/31)) ([d846c56](https://github.com/d-kilc/jeopardy/commit/d846c56febb2a120f6889368bfb88c4d3f04b68e))

## [0.3.0](https://github.com/d-kilc/jeopardy/compare/v0.2.0...v0.3.0) (2026-08-29)


### Features

* episode play, picker, game history, and stats reset ([#28](https://github.com/d-kilc/jeopardy/issues/28)) ([a625831](https://github.com/d-kilc/jeopardy/commit/a625831c07abd6df705fd1f034a2d50a4b48f262))
* mobile web polish — phone-first board and keyboard-safe dialogs ([#24](https://github.com/d-kilc/jeopardy/issues/24)) ([aeb01b4](https://github.com/d-kilc/jeopardy/commit/aeb01b427f02d8066a7383a91a5f36d85d11319d))
* number-aware judging, initialisms, and the golden test set ([#22](https://github.com/d-kilc/jeopardy/issues/22)) ([9e8956e](https://github.com/d-kilc/jeopardy/commit/9e8956e0bf27486c0db16583627820b1367d890b))
* season metadata and episode endpoints ([#27](https://github.com/d-kilc/jeopardy/issues/27)) ([df4b943](https://github.com/d-kilc/jeopardy/commit/df4b943b82131a663bcd69c9a55741e0d8de57a2))
* transposed board layout on phones ([#25](https://github.com/d-kilc/jeopardy/issues/25)) ([e2addb5](https://github.com/d-kilc/jeopardy/commit/e2addb5c98d99468c141ea645bd72b2b54cff0d2))

## [0.2.0](https://github.com/d-kilc/jeopardy/compare/v0.1.0...v0.2.0) (2026-08-29)


### Features

* app shell — React Router, landing page, settings ([#12](https://github.com/d-kilc/jeopardy/issues/12)) ([79f4c8f](https://github.com/d-kilc/jeopardy/commit/79f4c8ffcc5e58d764d67b0be90c0df8635abac9))
* clean clue text at ingest ([#9](https://github.com/d-kilc/jeopardy/issues/9)) ([419ee0a](https://github.com/d-kilc/jeopardy/commit/419ee0a782b7effa705041a31283818572a8e83b))
* configurable answer timer ([#14](https://github.com/d-kilc/jeopardy/issues/14)) ([b940ec2](https://github.com/d-kilc/jeopardy/commit/b940ec22f811ce4bdc97412f466407d7657eefd2))
* era filter and seeded shareable boards ([#13](https://github.com/d-kilc/jeopardy/issues/13)) ([b013037](https://github.com/d-kilc/jeopardy/commit/b013037dcba1f9fb8d9a64da252735ba175258a4))
* full game flow — rounds, Daily Doubles, Final Jeopardy ([#10](https://github.com/d-kilc/jeopardy/issues/10)) ([28f468e](https://github.com/d-kilc/jeopardy/commit/28f468ea6a2a51f738cb1edf26edefac71e066e8))
* game-feel polish — animations, reduced motion, a11y, mobile board ([#16](https://github.com/d-kilc/jeopardy/issues/16)) ([2d82196](https://github.com/d-kilc/jeopardy/commit/2d821966591e00812b50bcaf4a7bbb22d73b7cba))
* local stats with Coryat score and category strengths ([#15](https://github.com/d-kilc/jeopardy/issues/15)) ([4e17f38](https://github.com/d-kilc/jeopardy/commit/4e17f3822f4eae15f920b38935c68f4af84afa5e))
* sound effects and accessibility polish — Phase 2 complete ([#17](https://github.com/d-kilc/jeopardy/issues/17)) ([5538619](https://github.com/d-kilc/jeopardy/commit/55386190293a1ead404c43341f99f6c1310d1259))


### Bug Fixes

* exclude release-please changelog from prettier check ([#5](https://github.com/d-kilc/jeopardy/issues/5)) ([57bfe1f](https://github.com/d-kilc/jeopardy/commit/57bfe1f014cc7b79f597f66a98cd8cbdf380e77a))

## 0.1.0 (2026-08-29)


### Features

* core single-player gameplay loop ([#2](https://github.com/d-kilc/jeopardy/issues/2)) ([e14cd3d](https://github.com/d-kilc/jeopardy/commit/e14cd3d1c21dddde95b772f18447aa09f80e4f9f))


### Miscellaneous Chores

* set initial release version ([#4](https://github.com/d-kilc/jeopardy/issues/4)) ([3dba2c0](https://github.com/d-kilc/jeopardy/commit/3dba2c09bfcc41634f78d8be6c36d55139bd7f54))
