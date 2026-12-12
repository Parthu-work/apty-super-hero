# Fake 4.x Apty Client, Extension mode

A minimal MV3 extension that behaves like the 4.x Client (player3.0) as far
as the Agent's page probe can see: on `http://localhost/*` pages it injects
`chrome-extension://<id>/window.var.js`, and it serves a web-accessible
`config.json`. The test writes `config.json` into a temporary copy at run
time (the content host's port is not known before), with the four keys the
probe keeps (`contentURL`, `tenantKey`, `regExpUrlFlag`, `isSelfHosted`)
and one it must not read.

Used by `tooling/e2e/replay-4x.e2e.test.mjs`.
