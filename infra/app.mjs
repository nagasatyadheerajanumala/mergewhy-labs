import * as cdk from "aws-cdk-lib";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { buildSync } from "esbuild";
import { mkdirSync } from "node:fs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
for (const entry of ["api", "worker"]) {
  const out = resolve(root, ".local/lambda", entry);
  mkdirSync(out, { recursive: true });
  buildSync({
    entryPoints: [resolve(root, "server", entry + ".mjs")],
    outfile: resolve(out, "index.mjs"),
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    banner: {
      js: "import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);",
    },
  });
}
export class LabStack extends cdk.Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const {
      aws_s3: s3,
      aws_cloudfront: cf,
      aws_cloudfront_origins: origins,
      aws_dynamodb: ddb,
      aws_lambda: lambda,
      aws_secretsmanager: secrets,
      aws_stepfunctions: sfn,
      aws_stepfunctions_tasks: tasks,
      aws_apigatewayv2: api,
      aws_apigatewayv2_integrations: integrations,
      aws_logs: logs,
    } = cdk;
    const web = new s3.Bucket(this, "Web", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const domain = this.node.tryGetContext("domain");
    // Keep the DNS zone separate from the hostnames served by this app.
    // During migration, include legacy hosts until the product origin is ready.
    const webDomains = domain
      ? (this.node.tryGetContext("webDomains") || `${domain},www.${domain}`)
          .split(",")
          .map((host) => host.trim())
      : [];
    if (
      webDomains.some((host) => host !== domain && !host.endsWith(`.${domain}`))
    )
      throw new Error("Lab hostnames must belong to the configured DNS zone");
    const certificateArn = this.node.tryGetContext("certificateArn");
    const zone = domain
      ? new cdk.aws_route53.PublicHostedZone(this, "DomainZone", {
          zoneName: domain,
        })
      : null;
    if (zone) {
      zone.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);
      new cdk.CfnOutput(this, "HostedZoneId", { value: zone.hostedZoneId });
      new cdk.CfnOutput(this, "Nameservers", {
        value: cdk.Fn.join(",", zone.hostedZoneNameServers),
      });
    }
    const distribution = new cf.Distribution(this, "WebCDN", {
      ...(domain && certificateArn
        ? {
            domainNames: webDomains,
            certificate:
              cdk.aws_certificatemanager.Certificate.fromCertificateArn(
                this,
                "DomainCertificate",
                certificateArn,
              ),
            minimumProtocolVersion: cf.SecurityPolicyProtocol.TLS_V1_2_2021,
          }
        : {}),
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(web),
        viewerProtocolPolicy: cf.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: cf.ResponseHeadersPolicy.SECURITY_HEADERS,
      },
      defaultRootObject: "index.html",
      priceClass: cf.PriceClass.PRICE_CLASS_100,
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
          ttl: cdk.Duration.seconds(0),
        },
      ],
    });
    if (zone && certificateArn) {
      for (const recordName of webDomains) {
        new cdk.aws_route53.ARecord(
          this,
          recordName === domain
            ? "Apex"
            : recordName === "www." + domain
              ? "WWW"
              : "LabHost",
          {
            zone,
            recordName,
            target: cdk.aws_route53.RecordTarget.fromAlias(
              new cdk.aws_route53_targets.CloudFrontTarget(distribution),
            ),
          },
        );
      }
    }
    const productAlbDns = this.node.tryGetContext("productAlbDns");
    const productAlbZone = this.node.tryGetContext("productAlbZone");
    if (productAlbDns || productAlbZone) {
      if (
        !zone ||
        !productAlbDns ||
        !productAlbZone ||
        webDomains.includes(domain) ||
        webDomains.includes("www." + domain)
      )
        throw new Error(
          "Product DNS requires an origin and zone, with root/www removed from lab hostnames",
        );
      for (const [id, name] of [
        ["Apex", domain],
        ["WWW", "www." + domain],
      ]) {
        new cdk.aws_route53.ARecord(this, id, {
          zone,
          recordName: name,
          target: cdk.aws_route53.RecordTarget.fromAlias({
            bind: () => ({
              dnsName: productAlbDns,
              hostedZoneId: productAlbZone,
              evaluateTargetHealth: true,
            }),
          }),
        });
      }
    }
    const runs = new ddb.Table(this, "Runs", {
      partitionKey: { name: "ownerId", type: ddb.AttributeType.STRING },
      sortKey: { name: "id", type: ddb.AttributeType.STRING },
      billingMode: ddb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const usage = new ddb.Table(this, "Usage", {
      partitionKey: { name: "day", type: ddb.AttributeType.STRING },
      sortKey: { name: "id", type: ddb.AttributeType.STRING },
      billingMode: ddb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const secret = new secrets.Secret(this, "RuntimeSecret", {
      description:
        "MergeWhy Labs runtime credentials. Populate privately before activation.",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          OPENAI_API_KEY: "",
          CLERK_SECRET_KEY: "",
          CLERK_PUBLISHABLE_KEY: "",
        }),
        generateStringKey: "installation_nonce",
      },
    });
    const allowed = [
      ...webDomains.map((host) => "https://" + host),
      "https://" + distribution.distributionDomainName,
    ];
    const live = this.node.tryGetContext("live") === "true";
    const env = {
      RUNS_TABLE: runs.tableName,
      USAGE_TABLE: usage.tableName,
      RUNTIME_SECRET_ARN: secret.secretArn,
      WEB_ORIGINS: allowed.join(","),
      MODEL_DAILY_CAP_USD: live ? "5" : "0",
    };
    const make = (name) => {
      const f = new lambda.Function(this, name, {
        runtime: lambda.Runtime.NODEJS_24_X,
        architecture: lambda.Architecture.ARM_64,
        handler: "index.handler",
        code: lambda.Code.fromAsset(resolve(root, ".local/lambda", name)),
        timeout: cdk.Duration.seconds(110),
        memorySize: 256,
        // The starter account has ten total executions; AWS requires all ten
        // to remain unreserved. API throttling and atomic paid-step budgets
        // bound demand without requesting a larger account quota.
        environment: env,
        loggingFormat: lambda.LoggingFormat.JSON,
        logGroup: new logs.LogGroup(this, name + "Logs", {
          retention: logs.RetentionDays.ONE_WEEK,
          removalPolicy: cdk.RemovalPolicy.DESTROY,
        }),
      });
      runs.grantReadWriteData(f);
      usage.grantReadWriteData(f);
      secret.grantRead(f);
      return f;
    };
    const worker = make("worker");
    const failed = new tasks.LambdaInvoke(this, "Record workflow failure", {
      lambdaFunction: worker,
      payload: sfn.TaskInput.fromObject({
        "ownerId.$": "$.ownerId",
        "id.$": "$.id",
        failed: true,
      }),
      payloadResponseOnly: true,
      retryOnServiceExceptions: false,
    });
    const step = new tasks.LambdaInvoke(this, "Advance one research step", {
      lambdaFunction: worker,
      payloadResponseOnly: true,
      retryOnServiceExceptions: false,
    });
    step.addCatch(failed, { resultPath: "$.failure" });
    const wait = new sfn.Wait(this, "Wait before next step", {
      time: sfn.WaitTime.duration(cdk.Duration.seconds(1)),
    });
    const done = new sfn.Succeed(this, "Finished");
    const choice = new sfn.Choice(this, "Research finished?")
      .when(sfn.Condition.booleanEquals("$.done", true), done)
      .otherwise(wait.next(step));
    const workflow = new sfn.StateMachine(this, "ResearchWorkflow", {
      definitionBody: sfn.DefinitionBody.fromChainable(step.next(choice)),
      stateMachineType: sfn.StateMachineType.STANDARD,
      timeout: cdk.Duration.minutes(30),
    });
    const endpoint = make("api");
    endpoint.addEnvironment("WORKFLOW_ARN", workflow.stateMachineArn);
    workflow.grantStartExecution(endpoint);
    const http = new api.HttpApi(this, "HTTP", {
      corsPreflight: {
        allowOrigins: allowed,
        allowHeaders: ["Authorization", "Content-Type"],
        allowMethods: [api.CorsHttpMethod.GET, api.CorsHttpMethod.POST],
        maxAge: cdk.Duration.hours(1),
      },
    });
    http.defaultStage.node.defaultChild.defaultRouteSettings = {
      throttlingBurstLimit: 10,
      throttlingRateLimit: 5,
    };
    http.addRoutes({
      path: "/{proxy+}",
      methods: [api.HttpMethod.ANY],
      integration: new integrations.HttpLambdaIntegration("Routes", endpoint),
    });
    new cdk.CfnOutput(this, "WebURL", {
      value: "https://" + distribution.distributionDomainName,
    });
    new cdk.CfnOutput(this, "WebBucket", { value: web.bucketName });
    new cdk.CfnOutput(this, "DistributionId", {
      value: distribution.distributionId,
    });
    new cdk.CfnOutput(this, "APIURL", { value: http.apiEndpoint });
    new cdk.CfnOutput(this, "RuntimeSecretArn", { value: secret.secretArn });
    const budgetEmail = new cdk.CfnParameter(this, "BudgetEmail", {
      type: "String",
      noEcho: true,
      description: "Owner email for monthly AWS cost alerts",
      allowedPattern: "[^ @]+@[^ @]+[.][^ @]+",
    });
    new cdk.aws_budgets.CfnBudget(this, "MonthlyBudget", {
      budget: {
        budgetName: "MergeWhyLabs-Monthly",
        budgetType: "COST",
        timeUnit: "MONTHLY",
        budgetLimit: { amount: 100, unit: "USD" },
      },
      notificationsWithSubscribers: [80, 100].map((threshold) => ({
        notification: {
          comparisonOperator: "GREATER_THAN",
          notificationType: "ACTUAL",
          threshold,
          thresholdType: "PERCENTAGE",
        },
        subscribers: [
          {
            address: budgetEmail.valueAsString,
            subscriptionType: "EMAIL",
          },
        ],
      })),
    });
    cdk.Tags.of(this).add("Project", "MergeWhyLabs");
  }
}
const app = new cdk.App({ outdir: resolve(root, "cdk.out") });
new LabStack(app, "MergeWhyLabs", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region:
      process.env.AWS_REGION || process.env.CDK_DEFAULT_REGION || "us-east-2",
  },
});
app.synth();
