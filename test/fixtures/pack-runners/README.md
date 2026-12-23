# Clean consumer smoke tests

On Ubuntu, with Node 22+ and Perl's core `Test::More` module:

```sh
npm ci --ignore-scripts
npm run build
npm run smoke -- --runner-matrix
```

CI and the release workflow run this against their own build. The smoke script
packs once and installs that archive offline into a separate temporary npm
project for each runner. The installed command imports `issue.md` without
GitHub, then checks actual JUnit from `node --test` or TAP from `Test::More`.
When both criteria have tests, the gate must exit 0. When the delivery tests are
omitted, both runners still exit 0 but the gate must exit 1 with that criterion
untested. The gate uses E1 because these reporters do not include assertion
counts. No credentials, external service, browser or additional dependency
install is needed by the matrix.
