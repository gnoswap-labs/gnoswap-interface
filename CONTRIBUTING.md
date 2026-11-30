## Contributing
Thank you for considering contributing to the Gnoswap Interface! We value and appreciate your input. Before submitting a pull request, please check the guidelines below.

### How to Contribute	

**Steps**
1. Check existing issues or pull requests before submitting a new one to avoid duplicate submissions.
2. Fork the Gnoswap Interface repository.
3. Create a new branch from the latest `develop` branch for your changes.
4. Make changes and commit them with a concise and descriptive message using the [Conventional Commits](https://www.conventionalcommits.org/) format. Please check spelling, grammar, and remove any trailing whitespace.
5. Push your branch to your forked repository.
6. Submit a pull request with `develop` as the base branch.

**Branch Policy**
- `develop` is the default branch and deploys to the dev environment.
- `staging` is a deployment-only branch. The release workflow can replace its history; do not commit work to it or open promotion pull requests from it.
- `main` receives release pull requests from `develop` and does not deploy on push.

**Release**
- To deploy staging, run **Actions → release**, select the source branch (normally `main`), and choose `staging` as the target. Leave the version blank and `redeploy` unchecked. The workflow replaces `staging` with the selected commit and Vercel builds it separately. Check Vercel for the deployment result. If `staging` already points to that commit, use Vercel's **Redeploy** to rebuild it.
- testnet and mainnet are deployed only by the `release` workflow, run from `main` by maintainers. It creates a `testnet-vX.Y.Z` or `mainnet-vX.Y.Z` tag, publishes release notes since the previous tag with the same prefix, and deploys that commit to Vercel. To redeploy an existing release, run the workflow from that tag (Use workflow from: Tags → `testnet-vX.Y.Z` or `mainnet-vX.Y.Z`) with `redeploy` enabled.
- Add the `skip-changelog` label to pull requests that should not appear in release notes.

**Pull Request Title**
Your pull request title must follow the conventional commits format and start with one of the following types:
- **feat:** A new feature.
   - Use this type when you introduce a new feature to the codebase or enhance existing functionality.
   - Example: **feat: Add user authentication**
- **chore:** Routine tasks or maintenance.
   - Use this type when you perform tasks that don't directly change the codebase, such as updating dependencies, configuration changes, or setting up build processes.
   - Example: **chore: Update dependencies**
- **fix:** A bug fix.
   - Use this type when you fix a bug or an issue in the existing codebase.
   - Example: **fix: Resolve memory leak issue**
- **test:** Adding missing tests or correcting existing tests.
   - Use this type when you add new tests to improve code coverage or fix existing tests that were incorrect or failing.
   - Example: **test: Add unit tests for user registration**
- **style:** Changes that do not affect the meaning of the code.
   - Use this type when you make changes that only affect the code's appearance, such as whitespace, indentation, or formatting adjustments.
   - Example: **style: Apply gofmt to the codebase**
- **refactor:** Refactoring code that neither fixes a bug nor adds a feature.
   - Use this type when you restructure existing code to improve its readability, performance, or maintainability without changing its functionality.
   - Example: **refactor: Optimize database query logic**

This will help maintain a clean and consistent commit history and make it easier for other developers to understand the changes made in each commit.

### Update web translations

Use Node.js 22.18.0 or later to run the translation command. Run `node --version` to check your version.

1. Copy the `LOBE_*` settings from [`packages/web/.env.example`](packages/web/.env.example) into `packages/web/.env.local`. Set `LOBE_API_KEY` to your OpenAI API key. Do not commit the key.
2. Add your English strings to the matching namespace under `packages/web/public/locales/en`. For a new plural key, include `_few` and `_many` if the target languages need them. Use the English `_other` value for those forms.

   Lobe removes target keys that are absent from the English source. The English aliases preserve forms used by French and Russian. Lobe also fills those aliases in other locales, even when i18next does not select them at runtime.

3. If you changed an existing English string, remove only the corresponding target values you want to regenerate, including any affected plural forms. Lobe fills missing keys but does not retranslate existing values.
4. Run Lobe from the repository root:

   ```bash
   cd packages/web
   yarn i18n:translate
   git diff -- public/locales
   ```

5. Review the generated translations, including interpolation variables such as `{{count}}` and any plural forms. Include the relevant locale changes in your pull request.