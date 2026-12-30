import * as apprunner from '@aws-cdk/aws-apprunner-alpha';
import * as cdk from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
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
// Cognito hosted-UI subdomain: https://<prefix>.auth.<region>.amazoncognito.com
// Must be globally unique; changing it invalidates every configured OAuth
// callback, so treat it as permanent.
const COGNITO_DOMAIN_PREFIX = 'jeopardy-auth';
// Where Cognito may send a user back after sign-in / sign-out. The CloudFront
// URL is production; localhost keeps the hosted UI usable in dev.
const OAUTH_CALLBACK_URLS = [
  'https://d10klp8tisxm5n.cloudfront.net/auth/callback',
  'http://localhost:5173/auth/callback',
];
const OAUTH_LOGOUT_URLS = ['https://d10klp8tisxm5n.cloudfront.net/', 'http://localhost:5173/'];
// Google OAuth client id. Not a credential — it ships to every browser that
// starts a sign-in. Its secret lives in Secrets Manager, set out of band.
const GOOGLE_CLIENT_ID =
  '1045546247257-fq9g4iv9hsk55bus6gorg0jhk4fvfs0s.apps.googleusercontent.com';

export interface JeopardyStackProps extends cdk.StackProps {
  /** The built web bundle. Overridable so tests can synthesize without a build. */
  readonly webDist?: string;
}

export class JeopardyStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: JeopardyStackProps) {
    super(scope, id, props);

    // --- Accounts: identity (Cognito) and the user-data connection string ---
    //
    // No VPC anywhere in this stack, deliberately. Attaching an App Runner VPC
    // connector routes *all* egress through the VPC, which would cut the API
    // off from Cognito's JWKS endpoint — restoring that costs a NAT gateway
    // (~$32/mo) or interface endpoints. Managed Postgres reached over TLS on
    // the public internet avoids the whole problem (ADR 0006).
    //
    // CDK creates the secret; its *value* is set out of band (console or
    // `aws secretsmanager put-secret-value`) so no connection string or client
    // secret ever lands in this repo. Placeholders keep the first deploy from
    // failing before those values exist.
    const databaseUrlSecret = new secretsmanager.Secret(this, 'DatabaseUrl', {
      secretName: 'jeopardy/database-url',
      description: 'Postgres connection string for user data (set manually; see DEPLOYMENT.md)',
      // generateSecretString, NOT secretStringValue: a literal SecretString is
      // re-applied on every stack update, which would overwrite the real
      // connection string with a placeholder on each deploy. CloudFormation
      // generates this once at create and leaves it alone afterwards, so the
      // value set out of band survives.
      generateSecretString: { passwordLength: 16, excludePunctuation: true },
    });

    const userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: 'jeopardy-users',
      // Google holds credentials (ADR 0005), so there is no self-signup here
      // and no password policy worth tuning: invite gating lives in our own
      // database, not in Cognito.
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      // Accounts are the durable identity behind game history — never let a
      // stack operation quietly delete the directory.
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // The hosted UI domain must exist before a Google OAuth client can be
    // created, because Google needs its /oauth2/idpresponse callback URL.
    const userPoolDomain = userPool.addDomain('UserPoolDomain', {
      cognitoDomain: { domainPrefix: COGNITO_DOMAIN_PREFIX },
    });

    const googleClientSecret = new secretsmanager.Secret(this, 'GoogleClientSecret', {
      secretName: 'jeopardy/google-client-secret',
      description: 'Google OAuth client secret (set manually; see DEPLOYMENT.md)',
      // Same generate-once reasoning as the database URL: a literal
      // secretStringValue would be re-applied on every deploy and clobber the
      // real secret.
      generateSecretString: { passwordLength: 24, excludePunctuation: true },
    });

    // Google holds credentials; Cognito federates to it (ADR 0005). The
    // attribute mapping is what puts email and name into the token, which is
    // all the API needs to create a user row.
    const googleIdp = new cognito.UserPoolIdentityProviderGoogle(this, 'Google', {
      userPool,
      clientId: GOOGLE_CLIENT_ID,
      clientSecretValue: googleClientSecret.secretValue,
      scopes: ['openid', 'email', 'profile'],
      attributeMapping: {
        email: cognito.ProviderAttribute.GOOGLE_EMAIL,
        fullname: cognito.ProviderAttribute.GOOGLE_NAME,
      },
    });

    const userPoolClient = userPool.addClient('WebClient', {
      userPoolClientName: 'jeopardy-web',
      // A browser (and later a phone) can't keep a secret: public client,
      // authorization code + PKCE. No implicit flow.
      generateSecret: false,
      authFlows: { userSrp: false, userPassword: false },
      oAuth: {
        flows: { authorizationCodeGrant: true, implicitCodeGrant: false },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: OAUTH_CALLBACK_URLS,
        logoutUrls: OAUTH_LOGOUT_URLS,
      },
      preventUserExistenceErrors: true,
      // Google only: the pool holds no passwords of its own, so offering the
      // Cognito provider would present a sign-in form nobody can use.
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE],
    });
    // The client references the provider by name, so the provider must exist
    // first — CloudFormation won't infer this ordering on its own.
    userPoolClient.node.addDependency(googleIdp);

    // --- API: container (clue DB baked in, see ADR 0002) on App Runner ---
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
            // Token verification: the API fetches this pool's JWKS and accepts
            // only tokens minted for this client (ADR 0005).
            COGNITO_USER_POOL_ID: userPool.userPoolId,
            COGNITO_CLIENT_ID: userPoolClient.userPoolClientId,
            COGNITO_REGION: this.region,
          },
          environmentSecrets: {
            // Injected at runtime from Secrets Manager, never baked into the
            // image or the template. Unset/placeholder means clue-only mode,
            // so the API still serves clues before the database exists.
            DATABASE_URL: apprunner.Secret.fromSecretsManager(databaseUrlSecret),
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

    // SPA routing: a client-side route (/stats, /join) is not an S3 key, so
    // rewrite extensionless paths to the app shell before S3 is asked.
    //
    // This replaces a distribution-level custom error response (403 → 200
    // /index.html). Custom error responses apply to *every* behavior, so that
    // mapping also swallowed the API's own 403s: "not a member" reached the
    // browser as a 200 HTML page with no Cache-Control, which browsers then
    // cached for days and replayed for /api/me whoever signed in. A function
    // on the default behavior cannot touch /api/* at all.
    const spaFallback = new cloudfront.Function(this, 'SpaFallback', {
      comment: 'Serve the app shell for client-side routes',
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        [
          'function handler(event) {',
          '  var request = event.request;',
          "  var lastSegment = request.uri.substring(request.uri.lastIndexOf('/') + 1);",
          "  if (lastSegment.indexOf('.') === -1) request.uri = '/index.html';",
          '  return request;',
          '}',
        ].join('\n'),
      ),
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [
          { function: spaFallback, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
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
      // No errorResponses, deliberately: they are distribution-wide and would
      // rewrite the API's status codes too. See SpaFallback above.
      comment: 'Jeopardy! web + /api proxy',
    });

    // Two deployments because the app shell and the assets need opposite cache
    // policies. With no policy at all a browser guesses one, and a shell it
    // cached before a deploy keeps loading the previous bundle for days.
    // Invalidating CloudFront does nothing about a copy already on a device.
    const webSource = s3deploy.Source.asset(props?.webDist ?? '../apps/web/dist');

    // Vite content-hashes these filenames, so a changed file is a different
    // URL and the old one can never go stale.
    const webAssets = new s3deploy.BucketDeployment(this, 'WebAssets', {
      sources: [webSource],
      destinationBucket: webBucket,
      exclude: ['index.html'],
      cacheControl: [
        s3deploy.CacheControl.setPublic(),
        s3deploy.CacheControl.maxAge(cdk.Duration.days(365)),
        s3deploy.CacheControl.immutable(),
      ],
      memoryLimit: 512,
    });

    // index.html names the current hashes, so it has to be revalidated every
    // time. `no-cache` still allows a cached copy; it costs one conditional
    // request to confirm it.
    const webShell = new s3deploy.BucketDeployment(this, 'WebShell', {
      sources: [webSource],
      destinationBucket: webBucket,
      exclude: ['*'],
      include: ['index.html'],
      cacheControl: [s3deploy.CacheControl.noCache()],
      prune: false, // or it would delete the assets uploaded above
      distribution, // invalidates on deploy
      memoryLimit: 512,
    });
    // The new shell must never be live before the files it points at.
    webShell.node.addDependency(webAssets);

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
    // The deploy workflow syncs the Google client secret into the user pool
    // after deploying, because a rotated secret produces no template diff and
    // CloudFormation skips the provider. Scoped to exactly that one secret and
    // that one pool — this role should never be able to read anything else.
    googleClientSecret.grantRead(deployRole);
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['cognito-idp:UpdateIdentityProvider'],
        resources: [userPool.userPoolArn],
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
    new cdk.CfnOutput(this, 'UserPoolId', { value: userPool.userPoolId });
    new cdk.CfnOutput(this, 'UserPoolClientId', { value: userPoolClient.userPoolClientId });
    // The Google OAuth client's authorized redirect URI is this + /oauth2/idpresponse.
    new cdk.CfnOutput(this, 'HostedUiDomain', {
      value: `https://${userPoolDomain.domainName}.auth.${this.region}.amazoncognito.com`,
    });
    new cdk.CfnOutput(this, 'DatabaseUrlSecret', { value: databaseUrlSecret.secretName });
    new cdk.CfnOutput(this, 'GoogleClientSecretName', { value: googleClientSecret.secretName });
  }
}
