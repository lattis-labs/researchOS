# Deploy ResearchOS from protected branches

GitHub Actions checks both Python suites, catalog consistency, JavaScript syntax and ZIP packaging on pull requests to `qa` and `main` and on pushes to both branches. The deploy job only runs for protected branch pushes in the original repository after tests pass. It uses the tested ZIP from that run and skips superseded commits. Pull requests receive no AWS credentials.

## QA preview

1. Confirm the existing researchos app has a shared preview environment in us-west-2 and the Basic plan has capacity. Check who can view preview data.
2. Create a separate CloudFormation stack named `researchos-qa-deploy` in us-west-2 using [the QA template](researchos-qa-iam.json). It reuses the existing GitHub provider. Keep the production stack unchanged.
3. Set the Actions repository variable `AMPLIFY_QA_ROLE_ARN` to the stack output `QaDeployRoleArn`. Then set `AMPLIFY_QA_ENABLED` to `true`. QA uses the same AMPLIFY_REGION as production. Missing or disabled QA settings leave tests available. To release after enabling, rerun all jobs on the latest qa push.
4. Open feature PRs against qa. Merging replaces the shared preview when enabled. Verify the preview, then open a qa → main PR for independent approval. Use merge commits for promotions and sync main back into qa through a PR when needed to keep branches current. Direct PRs to main remain possible under the existing review rules.

## Production configuration

1. In [Amplify](https://console.aws.amazon.com/amplify/), confirm the existing static Gen 3 app is named `researchos` and uses the [free Basic plan](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html). Check the production access settings and keep the included domain. Disable any direct Git auto-deployments to prevent an independent release before CI passes. Leave Actions deployment disabled if charges are possible. The workflow cannot check the billing plan.
2. Set up an [AWS IAM role for GitHub OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) with provider `token.actions.githubusercontent.com` and action `sts:AssumeRoleWithWebIdentity`. Use these exact trust conditions for this repository's default immutable subject. If the organization customizes subjects, verify the actual claim before enabling the role. Never wildcard the branch.

   ```json
   {
     "StringEquals": {
       "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
       "token.actions.githubusercontent.com:sub": "repo:lattis-labs@191549055/researchOS@1497247894:ref:refs/heads/main"
     }
   }
   ```

3. Follow the [Amplify permissions reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_amplifygen3.html). Grant amplifygen3 GetApp and ListEnvironments on researchos, GetEnvironment and CreateDeployment on production, and GetDeployment on its deployments. CreateSourceUpload and GetSourceUpload require resource *. Limit access to the app region. Exclude app creation, IAM, billing and access-control changes.
4. In [Actions variables](https://github.com/lattis-labs/researchOS/settings/variables/actions), add `AMPLIFY_REGION` and `AMPLIFY_DEPLOY_ROLE_ARN`. Set `AMPLIFY_DEPLOY_ENABLED` to `true` last. No long-lived AWS keys are needed.
5. After the first successful PR check, add **Test ResearchOS** as a required status check in the [main ruleset](https://github.com/lattis-labs/researchOS/rules/29556671) to block merges on test failures. The deployment gate works independently of that setting.

## Verify and recover

After an approved merge, inspect the [workflow run](https://github.com/lattis-labs/researchOS/actions/workflows/deploy-amplify.yml) and open the production site. The workflow uses the [official AWS CLI container](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-docker.html) and checks for [amplifygen3 deploy](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/deploy.html). The job waits for the deployment result. To retry after setup or artifact expiry, rerun all jobs on the latest main push.

To pause releases, set `AMPLIFY_DEPLOY_ENABLED` to `false` and check any deployment already in progress in Amplify. To roll back, revert the affected change through a reviewed pull request.

## Production link

Bookmark the **Open ResearchOS in production** link in the GitHub Actions summary. The job reads the production environment URL from Amplify after deploying. Individual release URLs stay pinned to one build. Keep automatic promotion enabled in Amplify so the stable URL follows successful releases. See [Amplify traffic routing](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-your-app-serving-traffic.html).

## Shared QA link

After a qa push, open the GitHub Actions run summary and bookmark **Open ResearchOS in preview**. The shared preview address follows the active preview deployment. Individual build and PR links point to different deployments. To retrieve the current environment URL directly in AWS CloudShell, run `aws amplifygen3 env get --app researchos --env preview --region us-west-2` and read the URL field.
