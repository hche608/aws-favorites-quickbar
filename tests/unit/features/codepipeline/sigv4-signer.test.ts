import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { executeCodePipelineApi } from '../../../../src/features/codepipeline/sigv4-signer';

describe('CodePipeline sigv4-signer', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('rejects invalid AWS region formats before making any network request', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    await expect(
      executeCodePipelineApi(
        { AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' },
        'GetPipelineState',
        { name: 'my-pipe' },
        'us-east-1.attacker.com'
      )
    ).rejects.toThrow('Invalid AWS region');

    await expect(
      executeCodePipelineApi(
        { AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' },
        'GetPipelineState',
        { name: 'my-pipe' },
        'invalid'
      )
    ).rejects.toThrow('Invalid AWS region');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when AccessKeyId or SecretAccessKey is missing', async () => {
    await expect(
      executeCodePipelineApi({}, 'GetPipelineState', { name: 'my-pipe' }, 'us-east-1')
    ).rejects.toThrow('Missing AWS credentials for SigV4 signing');
  });

  // Known-answer vector: the canonical request construction below was manually
  // cross-checked against the AWS SigV4 documentation on 2026-12-12. If the
  // canonical headers (including their trailing newlines) change, this signature
  // changes and the test fails — which is exactly the production 403 we want to catch.
  it('produces the exact known-answer signature for a frozen clock', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T00:00:00Z'));

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pipelineName: 'my-pipe', stageStates: [] })
    });
    globalThis.fetch = fetchMock;

    try {
      await executeCodePipelineApi(
        {
          AccessKeyId: 'AKIAIOSFODNN7EXAMPLE',
          SecretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
        },
        'GetPipelineState',
        { name: 'my-pipe' },
        'us-west-2'
      );

      const [, init] = fetchMock.mock.calls[0];
      const headers = init.headers as Record<string, string>;
      expect(headers['X-Amz-Date']).toBe('20261212T000000Z');
      expect(headers['Authorization']).toContain(
        'Signature=7e534bf09b3be1913dd1038e552656baa28be8dfbb626e85ac3a272861834c97'
      );
      expect(headers['Authorization']).toMatch(/Signature=[0-9a-f]{64}$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('signs canonical headers and posts to regional CodePipeline endpoint without session token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pipelineName: 'my-pipe', stageStates: [] })
    });
    globalThis.fetch = fetchMock;

    const result = await executeCodePipelineApi(
      {
        AccessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        SecretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
      },
      'GetPipelineState',
      { name: 'my-pipe' },
      'us-west-2'
    );

    expect(result).toEqual({ pipelineName: 'my-pipe', stageStates: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe('https://codepipeline.us-west-2.amazonaws.com/');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"name":"my-pipe"}');

    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/x-amz-json-1.1');
    expect(headers['X-Amz-Target']).toBe('CodePipeline_20150709.GetPipelineState');
    expect(headers['X-Amz-Date']).toMatch(/^\d{8}T\d{6}Z$/);
    expect(headers['X-Amz-Security-Token']).toBeUndefined();
    expect(headers['Authorization']).toContain('AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/');
    expect(headers['Authorization']).toContain('/us-west-2/codepipeline/aws4_request');
    expect(headers['Authorization']).toContain(
      'SignedHeaders=content-type;host;x-amz-date;x-amz-target;x-amz-user-agent'
    );
  });

  it('includes X-Amz-Security-Token in headers and SignedHeaders when session token is present', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pipelineName: 'my-pipe' })
    });
    globalThis.fetch = fetchMock;

    await executeCodePipelineApi(
      {
        accessKeyId: 'ASIAEXAMPLE',
        secretAccessKey: 'secret123',
        securityToken: 'FwoGZXIvYXdzEBYaDH...'
      },
      'GetPipeline',
      { name: 'my-pipe' },
      'ap-southeast-2'
    );

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Amz-Security-Token']).toBe('FwoGZXIvYXdzEBYaDH...');
    expect(headers['Authorization']).toContain(
      'SignedHeaders=content-type;host;x-amz-date;x-amz-security-token;x-amz-target;x-amz-user-agent'
    );
  });

  it('throws formatted error when CodePipeline API returns non-OK status', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'AccessDeniedException'
    });

    await expect(
      executeCodePipelineApi(
        { AccessKeyId: 'AKIAEXAMPLE', SecretAccessKey: 'secret' },
        'GetPipelineState',
        { name: 'my-pipe' },
        'us-east-1'
      )
    ).rejects.toThrow('AWS CodePipeline HTTP 403: AccessDeniedException');
  });
});
