// The CloudFront distribution's contract with the API.
//
// On 2026-12-23 the owner was locked out for days by a routing convenience: a
// distribution-wide "403 → 200 /index.html" error mapping, meant for SPA deep
// links, also replaced the API's own 403 ("not a member") with a cacheable
// HTML page, which the browser then replayed for every sign-in. These tests
// pin the properties that make that impossible.

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';

import { JeopardyStack } from '../lib/jeopardy-stack.js';

interface Behavior {
  PathPattern?: string;
  CachePolicyId?: string;
  FunctionAssociations?: { EventType: string; FunctionARN: unknown }[];
  LambdaFunctionAssociations?: unknown[];
}

interface DistributionConfig {
  CustomErrorResponses?: unknown[];
  DefaultCacheBehavior: Behavior;
  CacheBehaviors: Behavior[];
}

// AWS's managed "CachingDisabled" policy.
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';

let template: Template;
let config: DistributionConfig;

beforeAll(() => {
  // A stand-in bundle, so synthesizing does not depend on a web build.
  const webDist = mkdtempSync(join(tmpdir(), 'jeopardy-web-'));
  writeFileSync(join(webDist, 'index.html'), '<!doctype html>');

  const app = new cdk.App({ outdir: mkdtempSync(join(tmpdir(), 'jeopardy-cdk-')) });
  const stack = new JeopardyStack(app, 'Test', {
    env: { account: '111111111111', region: 'us-east-1' },
    webDist,
  });
  template = Template.fromStack(stack);

  const distributions = Object.values(template.findResources('AWS::CloudFront::Distribution'));
  expect(distributions).toHaveLength(1);
  config = (distributions[0] as { Properties: { DistributionConfig: DistributionConfig } })
    .Properties.DistributionConfig;
}, 120_000);

function apiBehavior(): Behavior {
  const behavior = config.CacheBehaviors.find((b) => b.PathPattern === '/api/*');
  if (!behavior) throw new Error('no /api/* behavior');
  return behavior;
}

/** The SPA routing function's source, as it will be deployed. */
function spaHandler(): (event: { request: { uri: string } }) => { uri: string } {
  const functions = Object.values(template.findResources('AWS::CloudFront::Function'));
  expect(functions).toHaveLength(1);
  const code = (functions[0] as { Properties: { FunctionCode: string } }).Properties.FunctionCode;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running our own template's code is the point
  return new Function(`${code}; return handler;`)() as ReturnType<typeof spaHandler>;
}

describe('API responses pass through CloudFront untouched', () => {
  it('defines no custom error responses', () => {
    // They apply to every behavior, /api/* included. There is no way to scope
    // one to the S3 origin, so the only safe number of them is zero.
    expect(config.CustomErrorResponses ?? []).toEqual([]);
  });

  it('runs no edge code on /api/*', () => {
    const api = apiBehavior();
    expect(api.FunctionAssociations ?? []).toEqual([]);
    expect(api.LambdaFunctionAssociations ?? []).toEqual([]);
  });

  it('never caches /api/*', () => {
    expect(apiBehavior().CachePolicyId).toBe(CACHING_DISABLED);
  });
});

describe('SPA routing', () => {
  it('is a viewer-request function on the default behavior only', () => {
    const associations = config.DefaultCacheBehavior.FunctionAssociations ?? [];
    expect(associations.map((a) => a.EventType)).toEqual(['viewer-request']);
  });

  it.each(['/', '/stats', '/join', '/auth/callback', '/play/'])(
    'serves the app shell for the client route %s',
    (uri) => {
      expect(spaHandler()({ request: { uri } }).uri).toBe('/index.html');
    },
  );

  it.each(['/index.html', '/assets/index-BU0.js', '/favicon.ico'])(
    'leaves the real file %s alone',
    (uri) => {
      expect(spaHandler()({ request: { uri } }).uri).toBe(uri);
    },
  );
});

describe('a deploy reaches browsers that have been here before', () => {
  interface WebDeployment {
    Include?: string[];
    Exclude?: string[];
    Prune?: boolean;
    SystemMetadata?: { 'cache-control'?: string };
    DistributionId?: unknown;
  }

  function deployments(): Record<'shell' | 'assets', WebDeployment> {
    const all = Object.values(template.findResources('Custom::CDKBucketDeployment')).map(
      (resource) => (resource as { Properties: WebDeployment }).Properties,
    );
    const shell = all.filter((d) => d.Include?.includes('index.html'));
    const assets = all.filter((d) => !d.Include?.includes('index.html'));
    expect([shell.length, assets.length]).toEqual([1, 1]);
    return { shell: shell[0]!, assets: assets[0]! };
  }

  it('makes browsers revalidate the app shell', () => {
    // With no Cache-Control a browser guesses a lifetime from Last-Modified,
    // about a tenth of the file's age. A shell deployed in September could
    // still pass for fresh days after December's fix shipped, loading the old
    // bundle, and invalidating CloudFront cannot reach that copy.
    expect(deployments().shell.SystemMetadata?.['cache-control']).toBe('no-cache');
  });

  it('lets them keep the content-hashed assets forever', () => {
    const { assets } = deployments();
    expect(assets.SystemMetadata?.['cache-control']).toBe('public, max-age=31536000, immutable');
    // ...and only those: an immutable index.html could never be replaced.
    expect(assets.Exclude).toEqual(['index.html']);
  });

  it('uploads the shell without deleting the assets it names', () => {
    const { shell } = deployments();
    expect(shell.Exclude).toEqual(['*']);
    expect(shell.Prune).toBe(false);
    expect(shell.DistributionId).toBeDefined();
  });
});
