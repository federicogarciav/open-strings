# open-strings

App for learning guitar music theory

## Deploy

Every push to `main` runs `.github/workflows/ci-deploy.yml` and publishes to GitHub Pages only if all checks pass.

One-time repository setting: **Settings > Pages > Build and deployment > Source = GitHub Actions**. The deploy job fails without it.

Mutation tests run weekly, or on demand from the Actions tab (`.github/workflows/mutation.yml`).
