/**
 * Main-world script running directly in the AWS Console page execution context.
 * Hooks window.fetch and window.XMLHttpRequest, inspects page Webpack modules for
 * the native CodePipeline client, and services GetPipelineState queries.
 *
 * Residual risk: the browser cannot distinguish same-origin page scripts from this
 * extension. Any script on the console origin can drive signed calls or forge bridge
 * results. Mitigations are limited to the global 1 req/s signed-call limit and
 * capturing credentials only on CodePipeline pages; a page script can consume that
 * one-second window so a legitimate hover request is rejected as rate limited.
 */

import { executeCodePipelineApi } from './sigv4-signer';
import { findCodePipelineClient } from './webpack-client';

interface CachedState {
  data: any;
  timestamp: number;
}

console.log('[AWS Quickbar] Main-world bridge initialized');

const capturedPipelineStates = new Map<string, CachedState>();

/** Minimum interval between two new SigV4 signed calls (milliseconds). */
const SIGNED_REQUEST_MIN_INTERVAL_MS = 1000;

/** Last time a new signed request was fired, used for rate limiting. */
let lastSignedCallAt = 0;

/** Signed requests currently in flight, keyed by pipeline name, so concurrent requests share one fetch. */
const inFlightSignedRequests = new Map<string, Promise<any>>();

/**
 * Returns true when a new signed request must be rejected because the previous one
 * started less than the minimum interval ago.
 */
export function shouldThrottle(
  now: number,
  lastCallAt: number,
  minIntervalMs: number = SIGNED_REQUEST_MIN_INTERVAL_MS
): boolean {
  return now - lastCallAt < minIntervalMs;
}

let capturedCredentials: any = null;

// Network hooks are only useful (and only safe) on CodePipeline pages.
const shouldPatchNetwork = window.location.pathname.includes('/codesuite/codepipeline');

// 1. Hook window.XMLHttpRequest to capture CodePipeline SDK calls and responses
function installXhrHooks(): void {
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  const originalXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const originalXhrSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    ...rest: any[]
  ): void {
    (this as any)._url = typeof url === 'string' ? url : url.toString();
    (this as any)._headers = {};
    return (originalXhrOpen as any).apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (header: string, value: string): void {
    if ((this as any)._headers) {
      (this as any)._headers[header.toLowerCase()] = value;
    }
    return originalXhrSetRequestHeader.apply(this, [header, value]);
  };

  XMLHttpRequest.prototype.send = function (body?: any): void {
    const url = (this as any)._url || '';
    const isCodePipeline = url.includes('codepipeline') && url.includes('amazonaws.com');

    if (isCodePipeline) {
      let requestBodyName: string | null = null;
      if (typeof body === 'string') {
        try {
          const parsed = JSON.parse(body);
          requestBodyName = parsed.name || parsed.pipelineName || null;
        } catch {
          // Ignore parse error
        }
      }

      this.addEventListener('load', function () {
        try {
          if (this.responseText && this.status >= 200 && this.status < 300) {
            const data = JSON.parse(this.responseText);
            const pipelineKey =
              data.pipelineName || (data.pipeline && data.pipeline.name) || requestBodyName;

            if (pipelineKey && (data.stageStates || data.pipeline || data.pipelineExecution)) {
              capturedPipelineStates.set(pipelineKey, { data, timestamp: Date.now() });
            }
          }
        } catch {
          // Ignore response parse errors
        }
      });
    }

    return originalXhrSend.apply(this, [body]);
  };
}

// 2. Hook window.fetch at page initialization
function installFetchHook(): void {
  const originalFetch = window.fetch;

  window.fetch = async function (...args: Parameters<typeof fetch>): Promise<Response> {
    const request = args[0];
    const url = typeof request === 'string' ? request : (request && (request as Request).url) || '';

    const response = await originalFetch.apply(this, args);

    try {
      if (url.includes('tb/creds') || url.includes('/creds')) {
        const clone = response.clone();
        clone
          .json()
          .then((data) => {
            if (
              data &&
              (data.AccessKeyId ||
                data.accessKeyId ||
                data.SecretAccessKey ||
                data.secretAccessKey ||
                data.SecurityToken ||
                data.securityToken)
            ) {
              capturedCredentials = data;
            }
          })
          .catch(() => {});
      }

      if (url.includes('codepipeline') && response.ok) {
        const clone = response.clone();
        clone
          .json()
          .then((data) => {
            if (data && data.pipelineName) {
              capturedPipelineStates.set(data.pipelineName, { data, timestamp: Date.now() });
            } else if (data && data.pipeline && data.pipeline.name) {
              capturedPipelineStates.set(data.pipeline.name, { data, timestamp: Date.now() });
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore clone errors
    }

    return response;
  };
}

if (shouldPatchNetwork) {
  installXhrHooks();
  installFetchHook();
}

// 3. Handle requests from the content script via window.postMessage (structured clone)
window.addEventListener('message', async (event: MessageEvent) => {
  if (event.source !== window || !event.data) {
    return;
  }
  if (event.data.type !== 'AWS_FAVORITES_GET_PIPELINE_STATE') {
    return;
  }

  const { pipelineName, requestId, region } = event.data;
  if (!pipelineName || !requestId) {
    return;
  }

  const targetOrigin = window.location.origin;

  const sendResult = (success: boolean, data?: any, error?: string) => {
    window.postMessage(
      {
        type: 'AWS_FAVORITES_PIPELINE_STATE_RESULT',
        requestId,
        success,
        data,
        error
      },
      targetOrigin
    );
  };

  try {
    // 1. Check if we already have captured state for this pipeline
    const cached = capturedPipelineStates.get(pipelineName);
    const now = Date.now();
    const isFresh = cached && now - cached.timestamp < 15000;
    const isInProgress = cached?.data?.stageStates?.some(
      (s: any) => s.latestExecution?.status === 'InProgress'
    );

    // If cached and fresh (and not InProgress or InProgress < 5s old), return cached immediately
    if (cached && isFresh && (!isInProgress || now - cached.timestamp < 5000)) {
      sendResult(true, cached.data);
      return;
    }

    // 2. Query via SigV4 signed request if credentials have been captured
    if (capturedCredentials) {
      // Concurrent requests for the same pipeline share one in-flight signed call.
      const inFlight = inFlightSignedRequests.get(pipelineName);
      if (inFlight) {
        try {
          sendResult(true, await inFlight);
        } catch (inFlightError) {
          sendResult(
            false,
            undefined,
            inFlightError instanceof Error ? inFlightError.message : String(inFlightError)
          );
        }
        return;
      }

      // At most one new signed call per second; reject the rest immediately.
      if (shouldThrottle(Date.now(), lastSignedCallAt)) {
        sendResult(false, undefined, 'rate limited');
        return;
      }

      lastSignedCallAt = Date.now();
      const signedRequest = executeCodePipelineApi(
        capturedCredentials,
        'GetPipelineState',
        { name: pipelineName },
        region || 'ap-southeast-2'
      ).then((data) => {
        if (data) {
          capturedPipelineStates.set(pipelineName, { data, timestamp: Date.now() });
        }
        return data;
      });
      inFlightSignedRequests.set(pipelineName, signedRequest);

      try {
        const data = await signedRequest;
        if (data) {
          sendResult(true, data);
          return;
        }
      } catch (sigv4Error) {
        if (
          sigv4Error instanceof Error &&
          /^AWS CodePipeline HTTP (401|403):/.test(sigv4Error.message)
        ) {
          capturedCredentials = null;
        }
        console.warn('[AWS Quickbar] SigV4 API call failed:', sigv4Error);
      } finally {
        inFlightSignedRequests.delete(pipelineName);
      }
    }

    // 3. Try querying via native page AWS CodePipeline client
    const client = findCodePipelineClient();
    if (client) {
      try {
        const req = client.getPipelineState({ name: pipelineName });
        const data = typeof req.promise === 'function' ? await req.promise() : await req;
        if (data) {
          capturedPipelineStates.set(pipelineName, { data, timestamp: Date.now() });
          sendResult(true, data);
          return;
        }
      } catch (sdkError) {
        console.warn('[AWS Quickbar] Native SDK call failed:', sdkError);
      }
    }

    // 4. Graceful fallback: return cached data if available even if older than TTL
    if (cached) {
      sendResult(true, cached.data);
      return;
    }

    sendResult(
      false,
      undefined,
      'Pipeline execution state not captured yet. Please wait for console list to finish loading.'
    );
  } catch (error) {
    sendResult(false, undefined, error instanceof Error ? error.message : String(error));
  }
});
