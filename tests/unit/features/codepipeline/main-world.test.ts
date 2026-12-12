import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockExecuteCodePipelineApi = vi.fn();

vi.mock('../../../../src/features/codepipeline/sigv4-signer', () => ({
  executeCodePipelineApi: mockExecuteCodePipelineApi
}));

describe('CodePipeline main-world bridge', () => {
  let originalFetch: typeof window.fetch;
  let originalXhrOpen: typeof XMLHttpRequest.prototype.open;
  let originalXhrSetRequestHeader: typeof XMLHttpRequest.prototype.setRequestHeader;
  let originalXhrSend: typeof XMLHttpRequest.prototype.send;
  let addedListeners: Array<(e: MessageEvent) => void> = [];
  let originalAddEventListener: typeof window.addEventListener;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete (window as any).location;
    (window as any).location = new URL(
      'https://console.aws.amazon.com/codesuite/codepipeline/pipelines'
    );
    originalFetch = window.fetch;
    originalXhrOpen = XMLHttpRequest.prototype.open;
    originalXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
    originalXhrSend = XMLHttpRequest.prototype.send;
    originalAddEventListener = window.addEventListener.bind(window);
    addedListeners = [];

    vi.spyOn(window, 'addEventListener').mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions
    ) => {
      if (type === 'message' && typeof listener === 'function') {
        addedListeners.push(listener as (e: MessageEvent) => void);
      }
      return originalAddEventListener(type, listener, options);
    }) as typeof window.addEventListener);
  });

  afterEach(() => {
    for (const listener of addedListeners) {
      window.removeEventListener('message', listener);
    }
    window.fetch = originalFetch;
    XMLHttpRequest.prototype.open = originalXhrOpen;
    XMLHttpRequest.prototype.setRequestHeader = originalXhrSetRequestHeader;
    XMLHttpRequest.prototype.send = originalXhrSend;
    vi.restoreAllMocks();
  });

  it('ignores postMessage events whose source is not window', async () => {
    await import('../../../../src/features/codepipeline/main-world');
    const postSpy = vi.spyOn(window, 'postMessage');

    window.dispatchEvent(
      new MessageEvent('message', {
        source: null,
        data: {
          type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
          pipelineName: 'my-pipe',
          requestId: 'req-1'
        }
      })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('captures credentials in memory without sessionStorage and services SigV4 requests', async () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem');
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    const creds = {
      AccessKeyId: 'ASIAEXAMPLE',
      SecretAccessKey: 'secret',
      SessionToken: 'token123'
    };
    window.fetch = vi.fn().mockResolvedValue({
      ok: true,
      clone: () => ({
        json: async () => creds
      })
    }) as any;

    mockExecuteCodePipelineApi.mockResolvedValue({
      pipelineName: 'my-pipe',
      stageStates: []
    });

    await import('../../../../src/features/codepipeline/main-world');
    expect(getItemSpy).not.toHaveBeenCalled();

    // Trigger fetch to /tb/creds
    await window.fetch('https://console.aws.amazon.com/tb/creds');
    await new Promise((r) => setTimeout(r, 10));
    expect(setItemSpy).not.toHaveBeenCalled();

    const postSpy = vi.spyOn(window, 'postMessage');
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
          pipelineName: 'my-pipe',
          requestId: 'req-2',
          region: 'ap-southeast-2'
        }
      })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(mockExecuteCodePipelineApi).toHaveBeenCalledWith(
      creds,
      'GetPipelineState',
      { name: 'my-pipe' },
      'ap-southeast-2'
    );
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'AWS_FAVORITES_PIPELINE_STATE_RESULT',
        requestId: 'req-2',
        success: true,
        data: { pipelineName: 'my-pipe', stageStates: [] }
      }),
      'https://console.aws.amazon.com'
    );
  });

  it('clears capturedCredentials on 401/403 so expired tokens are not retried', async () => {
    const creds = {
      AccessKeyId: 'ASIAEXPIRED',
      SecretAccessKey: 'secret',
      SessionToken: 'expired-token'
    };
    window.fetch = vi.fn().mockResolvedValue({
      ok: true,
      clone: () => ({
        json: async () => creds
      })
    }) as any;

    mockExecuteCodePipelineApi.mockRejectedValue(
      new Error('AWS CodePipeline HTTP 401: ExpiredTokenException')
    );

    await import('../../../../src/features/codepipeline/main-world');
    await window.fetch('https://console.aws.amazon.com/tb/creds');
    await new Promise((r) => setTimeout(r, 10));

    // First request fails with 401 and clears credentials
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
          pipelineName: 'pipe-a',
          requestId: 'req-3',
          region: 'us-east-1'
        }
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(mockExecuteCodePipelineApi).toHaveBeenCalledTimes(1);

    // Second request should not call executeCodePipelineApi again
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
          pipelineName: 'pipe-b',
          requestId: 'req-4',
          region: 'us-east-1'
        }
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(mockExecuteCodePipelineApi).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent requests for the same pipeline into one signed call', async () => {
    const creds = {
      AccessKeyId: 'ASIAEXAMPLE',
      SecretAccessKey: 'secret',
      SessionToken: 'token123'
    };
    window.fetch = vi.fn().mockResolvedValue({
      ok: true,
      clone: () => ({ json: async () => creds })
    }) as any;

    let resolveSigned!: (value: any) => void;
    mockExecuteCodePipelineApi.mockReturnValue(
      new Promise((resolve) => {
        resolveSigned = resolve;
      })
    );

    await import('../../../../src/features/codepipeline/main-world');
    await window.fetch('https://console.aws.amazon.com/tb/creds');
    await new Promise((r) => setTimeout(r, 10));

    const postSpy = vi.spyOn(window, 'postMessage');
    const dispatch = (requestId: string) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          data: {
            type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
            pipelineName: 'same-pipe',
            requestId,
            region: 'us-east-1'
          }
        })
      );

    dispatch('req-a');
    dispatch('req-b');
    await new Promise((r) => setTimeout(r, 10));

    expect(mockExecuteCodePipelineApi).toHaveBeenCalledTimes(1);

    resolveSigned({ pipelineName: 'same-pipe', stageStates: [] });
    await new Promise((r) => setTimeout(r, 20));

    const results = postSpy.mock.calls
      .map((call) => call[0] as any)
      .filter((data) => data?.type === 'AWS_FAVORITES_PIPELINE_STATE_RESULT');

    expect(results.map((r) => r.requestId).sort()).toEqual(['req-a', 'req-b']);
    expect(results.every((r) => r.success)).toBe(true);
  });

  it('rejects a new signed call within one second without fetching again', async () => {
    const creds = {
      AccessKeyId: 'ASIAEXAMPLE',
      SecretAccessKey: 'secret',
      SessionToken: 'token123'
    };
    window.fetch = vi.fn().mockResolvedValue({
      ok: true,
      clone: () => ({ json: async () => creds })
    }) as any;

    mockExecuteCodePipelineApi.mockResolvedValue({
      pipelineName: 'pipe-a',
      stageStates: []
    });

    await import('../../../../src/features/codepipeline/main-world');
    await window.fetch('https://console.aws.amazon.com/tb/creds');
    await new Promise((r) => setTimeout(r, 10));

    const postSpy = vi.spyOn(window, 'postMessage');
    const dispatch = (pipelineName: string, requestId: string) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          data: {
            type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
            pipelineName,
            requestId,
            region: 'us-east-1'
          }
        })
      );

    dispatch('pipe-a', 'req-a');
    await new Promise((r) => setTimeout(r, 20));
    expect(mockExecuteCodePipelineApi).toHaveBeenCalledTimes(1);

    dispatch('pipe-b', 'req-b');
    await new Promise((r) => setTimeout(r, 20));

    expect(mockExecuteCodePipelineApi).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'AWS_FAVORITES_PIPELINE_STATE_RESULT',
        requestId: 'req-b',
        success: false,
        error: 'rate limited'
      }),
      'https://console.aws.amazon.com'
    );
  });

  it('replies with an error when signing throws synchronously', async () => {
    const creds = {
      AccessKeyId: 'ASIAEXAMPLE',
      SecretAccessKey: 'secret',
      SessionToken: 'token123'
    };
    window.fetch = vi.fn().mockResolvedValue({
      ok: true,
      clone: () => ({ json: async () => creds })
    }) as any;

    mockExecuteCodePipelineApi.mockImplementation(() => {
      throw new Error('Invalid AWS region: bad');
    });

    await import('../../../../src/features/codepipeline/main-world');
    await window.fetch('https://console.aws.amazon.com/tb/creds');
    await new Promise((r) => setTimeout(r, 10));

    const postSpy = vi.spyOn(window, 'postMessage');
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: {
          type: 'AWS_FAVORITES_GET_PIPELINE_STATE',
          pipelineName: 'pipe-x',
          requestId: 'req-sync-error',
          region: 'bad'
        }
      })
    );

    await new Promise((r) => setTimeout(r, 20));

    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'AWS_FAVORITES_PIPELINE_STATE_RESULT',
        requestId: 'req-sync-error',
        success: false,
        error: 'Invalid AWS region: bad'
      }),
      'https://console.aws.amazon.com'
    );
  });

  it('does not patch fetch or XHR outside CodePipeline pages', async () => {
    delete (window as any).location;
    (window as any).location = new URL('https://console.aws.amazon.com/console/home');

    const untouchedFetch = window.fetch;
    const untouchedXhrOpen = XMLHttpRequest.prototype.open;

    vi.resetModules();
    await import('../../../../src/features/codepipeline/main-world');

    expect(window.fetch).toBe(untouchedFetch);
    expect(XMLHttpRequest.prototype.open).toBe(untouchedXhrOpen);
  });
});
