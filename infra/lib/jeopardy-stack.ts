import * as apprunner from '@aws-cdk/aws-apprunner-alpha';
import * as cdk from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import type { Construct } from 'constructs';

const ALERT_EMAIL = 'dkilcullen25@gmail.com';
// Injected by CloudFront on /api/* and required by the API (see above).
const ORIGIN_SECRET = 'jpdy-cf-9c1f4e7a2b8d4d51';
const GITHUB_REPO = 'd-kilc/jeopardy';
// GitHub's OIDC sub claim embeds immutable ids (owner@id/repo@id) — verified
// empirically from a token; ids are rename-proof, so pinning them is stricter.
const GITHUB_REPO_IMMUTABLE = 'd-kilc@59614787/jeopardy@1350839168';
const MONTHLY_BUDGET_USD = 30;

export class JeopardyStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // --- API: container (DB baked in, see ADR 0002) on App Runner ---
    const image = new ecrAssets.DockerImageAsset(this, 'ApiImage', {
      directory: '../apps/api',
      platform: ecrAssets.Platform.LINUX_AMD64,
    });

    // Hard cost ceiling: two instances, ever (the construct requires
    // max > min). Flood traffic degrades service instead of scaling the
    // bill (~$30/mo worst case). Raise deliberately.
    const autoScaling = new apprunner.AutoScalingConfiguration(this, 'ApiAutoScaling', {
      minSize: 1,
      maxSize: 2,
      maxConcurrency: 100,
    });

    const api = new apprunner.Service(this, 'Api', {
      source: apprunner.Source.fromAsset({
        asset: image,
        imageConfiguration: {
          port: 8000,
          environmentVariables: {
            // Requests must arrive via CloudFront (which injects this header);
            // the direct App Runner URL rejects. Not a credential — just forces
            // all traffic through the front door. Repo is private.
            CLOUDFRONT_SECRET: ORIGIN_SECRET,
          },
        },
      }),
      autoScalingConfiguration: autoScaling,
      cpu: apprunner.Cpu.QUARTER_VCPU,
      memory: apprunner.Memory.HALF_GB,
      healthCheck: apprunner.HealthCheck.http({
        path: '/api/health',
        healthyThreshold: 1,
        unhealthyThreshold: 3,
      }),
      autoDeploymentsEnabled: false,
    });

    // --- Web: private bucket behind CloudFront, /api/* proxied to App Runner ---
    const webBucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new origins.HttpOrigin(api.serviceUrl, {
            customHeaders: { 'x-origin-verify': ORIGIN_SECRET },
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
      // SPA routing: missing S3 keys surface as 403 (OAC, no ListBucket) and
      // fall back to the app shell. Deliberately NOT mapping 404 — the API's
      // JSON 404s must pass through untouched.
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.minutes(1),
        },
      ],
      comment: 'Jeopardy! web + /api proxy',
    });

    new s3deploy.BucketDeployment(this, 'WebDeployment', {
      sources: [s3deploy.Source.asset('../apps/web/dist')],
      destinationBucket: webBucket,
      distribution, // invalidates on deploy
      memoryLimit: 512,
    });

    // --- CD: GitHub Actions deploys via OIDC (no stored keys) ---
    const githubOidc = new iam.OpenIdConnectProvider(this, 'GitHubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });
    const deployRole = new iam.Role(this, 'GitHubDeployRole', {
      roleName: 'jeopardy-github-deploy',
      assumedBy: new iam.WebIdentityPrincipal(githubOidc.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        },
        StringLike: {
          // The deploy job uses `environment: production`, which makes the
          // OIDC sub claim environment-based; ref-based subs cover any
          // future jobs without an environment.
          'token.actions.githubusercontent.com:sub': [
            // Both sub formats: immutable-id (what GitHub sends today,
            // verified via a decoded token) and plain (in case of revert).
            // Keep both — narrowing this list is what locked CD out of AWS on
            // 2026-08-30, and only a local deploy can undo that (ADR 0003).
            `repo:${GITHUB_REPO_IMMUTABLE}:environment:production`,
            `repo:${GITHUB_REPO_IMMUTABLE}:ref:refs/tags/v*`,
            `repo:${GITHUB_REPO_IMMUTABLE}:ref:refs/heads/main`,
            `repo:${GITHUB_REPO}:environment:production`,
            `repo:${GITHUB_REPO}:ref:refs/tags/v*`,
            `repo:${GITHUB_REPO}:ref:refs/heads/main`,
          ],
        },
      }),
      description: 'Assumed by GitHub Actions to run cdk deploy',
    });
    // cdk deploy works by assuming the CDK bootstrap roles.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      }),
    );

    // --- Guardrails: budget alert + uptime alarm ---
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: 'jeopardy-monthly',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: MONTHLY_BUDGET_USD, unit: 'USD' },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: 'ACTUAL',
            comparisonOperator: 'GREATER_THAN',
            threshold: 80,
            thresholdType: 'PERCENTAGE',
          },
          subscribers: [{ subscriptionType: 'EMAIL', address: ALERT_EMAIL }],
        },
      ],
    });

    const alertTopic = new sns.Topic(this, 'AlertTopic');
    alertTopic.addSubscription(new subscriptions.EmailSubscription(ALERT_EMAIL));

    const healthCheck = new route53.CfnHealthCheck(this, 'ApiHealthCheck', {
      healthCheckConfig: {
        type: 'HTTPS',
        fullyQualifiedDomainName: distribution.distributionDomainName,
        resourcePath: '/api/health',
        requestInterval: 30,
        failureThreshold: 3,
      },
    });
    new cloudwatch.Alarm(this, 'UptimeAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'AWS/Route53',
        metricName: 'HealthCheckStatus',
        dimensionsMap: { HealthCheckId: healthCheck.attrHealthCheckId },
        statistic: 'Minimum',
        period: cdk.Duration.minutes(1),
      }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 3,
      alarmDescription: 'Jeopardy! /api/health failing via CloudFront',
    }).addAlarmAction(new cloudwatchActions.SnsAction(alertTopic));

    // --- Outputs ---
    new cdk.CfnOutput(this, 'WebUrl', { value: `https://${distribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'ApiDirectUrl', { value: `https://${api.serviceUrl}` });
    new cdk.CfnOutput(this, 'DeployRoleArn', { value: deployRole.roleArn });
  }
}
