import * as cdk from 'aws-cdk-lib';
import { JeopardyStack } from '../lib/jeopardy-stack.js';

const app = new cdk.App();
new JeopardyStack(app, 'Jeopardy', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  description: 'Jeopardy! game: web (S3+CloudFront) + API (App Runner) — see ADR 0002',
});
