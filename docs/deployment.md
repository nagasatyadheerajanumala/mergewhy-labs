# AWS and Clerk deployment

This repository starts with an AWS preview hostname. DNS cutover is a separate, reversible final step after live validation. Dheeraj's personal portfolio remains on its current host.

## Account setup

Create/choose the dedicated AWS account and Clerk application owned by the project owner. Confirm the account ID with `aws sts get-caller-identity --profile mergewhy`. Use temporary SSO/login credentials where possible. Never commit credentials or copy unrelated employer profiles. The previously configured local MergeWhy profile failed verification during initial setup and must be repaired by the owner.

Create a Clerk application for MergeWhy Labs, enable the owner's chosen sign-in methods, and register the frontend hostname. Development keys are for staging/local integration; configure a production Clerk instance for mergewhy.com before public launch. Account creation, email verification, password entry, and billing/legal confirmations may require the owner.

## Provision the preview stack

```sh
npm ci
npm test
npm run build
npx cdk --app 'node infra/app.mjs' bootstrap --profile mergewhy
npx cdk --app 'node infra/app.mjs' diff --profile mergewhy
npx cdk --app 'node infra/app.mjs' deploy --profile mergewhy --parameters BudgetEmail="$BUDGET_EMAIL" --outputs-file .local/aws-outputs.json
```

Set `BUDGET_EMAIL` to the owner’s cost-alert email in your local shell before deployment. It is a masked CloudFormation parameter, not committed configuration. Review the diff before deployment. The stack provisions CloudFront, private S3, two on-demand DynamoDB tables, two bounded Lambda functions, HTTP API Gateway, a Standard Step Functions workflow, and an encrypted runtime secret. It retains data resources on stack removal. It creates no EC2 instance, VPC/NAT gateway, or provisioned database.

Paid runs remain disabled by default. Fill the runtime secret privately using the AWS console; retrieve its ARN from the stack outputs. Populate `OPENAI_API_KEY`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`. Secret values are not CloudFormation parameters.

Build the frontend with the public Clerk key and API URL, upload `dist/` to the output `WebBucket`, and invalidate `/index.html` on the output CloudFront distribution. Use immutable caching for hashed assets and short/no-cache HTML.

## Activate and validate

1. Confirm Clerk sign-in/sign-out and backend token checks on the actual preview origin. Verify one user cannot access another user's runs.
2. Confirm the original Cloudflare paid endpoint is paused or both hosts share one ledger. Preserve its existing usage history. A migration-day allowance must subtract already used/reserved spend; resetting it creates an extra budget.
3. Run CDK diff/deploy with `-c live=true` only after the single-ledger condition is met. This enables a $5/day application allowance.
4. Run one bounded acceptance case through the deployed UI. Close/reopen the tab; confirm the background job, report, artifacts and ledger. Do not manually mark fixture results as live.
5. Run cancellation, quota and isolation checks without extra paid calls where possible.
6. Add ACM validation/custom-domain configuration and DNS only after preview acceptance. Verify HTTPS on mergewhy.com before updating portfolio links.

## Cost controls

Owner-authorized AWS budget: **up to $100/month**, separate from model usage. The stack creates account-level $100 monthly Budget alerts at 80% and 100% actual spend, sent to the owner’s account email. Review the estimate/diff before live deployment. Budget notifications are not a guaranteed hard cap; rate throttles, worker concurrency, retention and the application allowance reduce exposure. Charges depend on region, traffic and duration. Do not assume the free tier applies.

HTTP API defaults to five requests/second with burst ten. Default worker concurrency is four. Lambda timeouts are 110 seconds and provider calls are bounded. No automatic paid provider retry is configured. New production agents must fit these constraints or receive a separate reviewed resource policy.

## Automation

CI should run `npm ci`, `npm test`, `npm run build`, and `npm run infra:synth`. Production deployment should use a repository/environment-restricted GitHub OIDC role; configure it only after the destination AWS account is verified. Do not use long-lived AWS keys in workflows. A proposed workflow is in `docs/ci-workflow.yml`; it is not installed because the available GitHub owner token lacks workflow scope.
