# GitHub Pages

[日本語版](GITHUB_PAGES.ja.md)

The published app is [PDF Organizer on GitHub Pages](https://ttomohisa.github.io/html-pdf-organizer/).

## Deploy

1. In repository **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
2. Merging a PR into `main` triggers deployment. To redeploy the existing site, select `main` in **Actions → Deploy GitHub Pages → Run workflow**.
3. The Windows build runs `build-offline.ps1` with the dependencies pinned in `versions.json`, runs the Node regression tests, and compares the new build against the checked-in `pdf-organizer.html` before deployment. The deploy job publishes the contents of `dist` to the `github-pages` environment.
4. Open the site URL in the successful deployment job. A fork uses its own Pages URL.

## Update the app

1. On a branch, edit `src/index.template.html` or the relevant build inputs. For a release, choose an unused version in `app.config.json`, update the version shown in the template and add a matching entry to `CHANGELOG.md`.
2. Run `./build-offline.ps1` in PowerShell (or `build-offline.bat` on Windows). From the repository root, run `Copy-Item dist/index.html pdf-organizer.html -Force` and then `node --test` (CI uses Node.js 24).
3. Commit the regenerated root `pdf-organizer.html` with the changes and open a PR. The generated `dist/index.html` itself is not committed. **Build offline HTML** checks the PR. Same-repository PRs also get a Cloudflare preview if credentials are configured.
4. After the PR is merged into `main`, **Deploy GitHub Pages** publishes the site. Separately, **Release after merge** tests the merge commit and creates the unused `v<version>` tag at that commit, with `pdf-organizer.html` attached to the GitHub Release. It will not replace an existing tag. Running the Pages workflow manually does not create a tag or release.

## Troubleshooting

- **Site returns 404.** Check the Pages source, the latest deployment, and the URL shown in the deploy job.
- **Deployment permission error.** Check that Actions and Pages are enabled and that the repository or organization permits the workflow's `pages: write` and `id-token: write` permissions.
- **Retry a deployment.** If only the deploy job failed, use **Re-run failed jobs**. It reuses the tested build and uploads a separate Pages artifact for this attempt. If the build artifact has expired (retention: one day), use **Re-run all jobs** to build it again.
- **Dependency download or build failure.** Check the build log. If the dependency versions changed, verify the package names and embedded paths in `versions.json`. Retry a transient download failure.

GitHub Pages serves the initial HTML. Input files are processed in the browser. For offline use, open the downloaded release or the local `dist/index.html`.
