# AWS and Clerk deployment

The AWS deployment uses a CloudFront preview hostname and the lab hostname labs.mergewhy.com. Dheeraj's personal portfolio remains on its current host. The owner deployment is active; for a new deployment, keep paid execution disabled until authentication, runtime secrets, and the shared allowance migration are verified.

## Account setup

Use the dedicated project account and the `mergewhy-labs` AWS login profile, in `us-east-2`. Confirm identity with `aws sts get-caller-identity` before deployment. Temporary login credentials and their isolated configuration are kept under ignored `.local/aws/`; never commit them or copy unrelated employer profiles. The old `mergewhy` profile is not used.

The existing MergeWhy production Clerk application owns mergewhy.com. Reuse that application and preserve its users and configured sign-in methods. A separate Labs development application also exists, but is not the production identity store. Retrieve keys through the official Clerk CLI into ignored private files, then transfer them to Secrets Manager. Never include secret keys in a frontend build.

## Provision the preview stack

```sh
npm ci
npm test
npm run build
npx cdk --app 'node infra/app.mjs' bootstrap --profile mergewhy-labs
npx cdk --app 'node infra/app.mjs' diff --profile mergewhy-labs -c domain=mergewhy.com -c webDomains=labs.mergewhy.com -c certificateArn="$CERTIFICATE_ARN"
npx cdk --app 'node infra/app.mjs' deploy --profile mergewhy-labs -c domain=mergewhy.com -c webDomains=labs.mergewhy.com -c certificateArn="$CERTIFICATE_ARN" --parameters BudgetEmail="$BUDGET_EMAIL" --outputs-file .local/aws-outputs.json
```

Set `CERTIFICATE_ARN` to the issued nonexportable ACM certificate in us-east-1. Keep all custom-domain context values on every subsequent deployment. The CDK-managed Route 53 zone is retained on stack removal; existing Clerk and ACM validation records must remain. Set `BUDGET_EMAIL` to the owner’s cost-alert email in your local shell before deployment. It is a masked CloudFormation parameter, not committed configuration. Review the diff before deployment. The stack provisions CloudFront, private S3, two on-demand DynamoDB tables, two bounded Lambda functions, HTTP API Gateway, a Standard Step Functions workflow, and an encrypted runtime secret. It retains data resources on stack removal. It creates no EC2 instance, VPC/NAT gateway, or provisioned database.

Paid runs remain disabled by default. Populate the runtime secret through an authenticated secrets-management channel; retrieve its ARN from the stack outputs. Populate `OPENAI_API_KEY`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`. Secret values are not CloudFormation parameters.

Build the frontend with the public Clerk key and API URL, upload `dist/` to the output `WebBucket`, and invalidate `/index.html` on the output CloudFront distribution. Use immutable caching for hashed assets and short/no-cache HTML.

Production activation on November 27, 2026 preserved the Cloudflare ledger and imported $1.431175 of prior usage before enabling AWS. Cloudflare paid execution remains paused. Subsequent production deploys must retain all domain context values **and `-c live=true`**; omitting the latter intentionally pauses model usage.

## Activate and validate

1. Confirm Clerk sign-in/sign-out and backend token checks on the actual configured production origin. Verify one user cannot access another user's runs.
2. Confirm the original Cloudflare paid endpoint is paused or both hosts share one ledger. Preserve its existing usage history. A migration-day allowance must subtract already used/reserved spend; resetting it creates an extra budget.
3. Run CDK diff/deploy with `-c live=true` only after the single-ledger condition is met. This enables a $5/day application allowance.
4. Run one bounded acceptance case through the deployed UI. Close/reopen the tab; confirm the background job, report, artifacts and ledger. Do not manually mark fixture results as live.
5. Run cancellation, quota and isolation checks without extra paid calls where possible.
6. Verify HTTPS and Clerk on labs.mergewhy.com. The production Clerk application is configured on the parent mergewhy.com domain and supports its subdomains; perform final authenticated acceptance on the lab hostname while model usage remains gated. Update portfolio links only after the live research run passes.

## Cost controls

Owner-authorized AWS budget: **up to $100/month**, separate from model usage. The stack creates account-level $100 monthly Budget alerts at 80% and 100% actual spend, sent to the owner’s account email. Review the estimate/diff before live deployment. Budget notifications are not a guaranteed hard cap; rate throttles, account concurrency, retention and the application allowance reduce exposure. Charges depend on region, traffic and duration. Do not assume the free tier applies.

HTTP API defaults to five requests/second with burst ten. The starter account permits ten total concurrent Lambda executions. No reserved concurrency is configured because AWS requires ten executions to remain unreserved in this account. Lambda timeouts are 110 seconds and provider calls are bounded. No automatic paid provider retry is configured. New production agents must fit these constraints or receive a separate reviewed resource policy.

## Automation

CI should run `npm ci`, `npm test`, `npm run build`, and `npm run infra:synth`. Production deployment should use a repository/environment-restricted GitHub OIDC role; configure it only after the destination AWS account is verified. Do not use long-lived AWS keys in workflows. A proposed workflow is in `docs/ci-workflow.yml`; it is not installed because the available GitHub owner token lacks workflow scope.

## Original-product separation

The checked-in `cdk.json` preserves the owner's domain, certificate, original-product origin and active-usage context for routine deployments. Review `npx cdk diff` before applying it. Forks must replace this deployment-specific context with their own resources and start with `live=false`; it is not a shared hosted service configuration.

The root DNS zone remains in this stack. `webDomains` controls only the names served by the lab CloudFront distribution. During restoration, `labs.mergewhy.com,mergewhy.com,www.mergewhy.com` keeps old entry points available. Once the original product origin is healthy, set `webDomains=labs.mergewhy.com`, `productAlbDns` and `productAlbZone`. The same root/www record resources then change their alias target to the product load balancer; the zone remains managed here. Preserve the Clerk DNS records and both lab data tables. The original product uses its own application service and PostgreSQL database.
