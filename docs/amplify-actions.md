# Deploy ResearchOS from protected branches

GitHub Actions checks both Python suites, catalog consistency, JavaScript syntax and ZIP packaging on pull requests to `qa` and `main` and on pushes to both branches. The deploy job only runs for protected branch pushes in the original repository after tests pass. It uses the tested ZIP from that run and skips superseded commits. Pull requests receive no AWS credentials.

## Dedicated QA app

Both apps use their own production environment, which provides the stable app hostname. The qa branch can deploy only to qa-researchos. The main branch continues to use researchos.

1. Verify Basic plan capacity and access requirements in us-west-2. The new static site may be publicly accessible. Use a clean directory in CloudShell and run `aws amplifygen3 app create --name qa-researchos --region us-west-2 --role-permissions-mode scoped`. Leave Git integration disconnected. AWS assigns the hostname on first deployment and may add a suffix.
2. Before merging the workflow change, update the existing researchos-qa-deploy CloudFormation stack in us-west-2 with [the QA template](researchos-qa-iam.json). Keep the PreviewRole logical ID so the role ARN stays the same. The policy replaces write access to the old preview environment with access to qa-researchos. Leave the production stack alone.
3. Verify AMPLIFY_QA_ROLE_ARN matches the QaDeployRoleArn output and AMPLIFY_QA_ENABLED is true. Merge into qa and check the Actions summary. A failed setup can be retried by rerunning all jobs on the latest qa push.
4. Verify the QA site before opening a qa to main PR. The original preview may still receive independent native Amplify Git builds. Disable those triggers in the original app if no longer needed.
5. To roll back, restore the prior QA stack template and revert the routing change through a QA PR. The prior preview environment is retained.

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

## QA link

Use the URL confirmed by the deployment summary. To check the assigned hostname and active deployment directly, run `aws amplifygen3 env get --app qa-researchos --env production --region us-west-2` in AWS CloudShell.
