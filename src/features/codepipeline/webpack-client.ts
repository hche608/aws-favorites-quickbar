/**
 * Locates an existing AWS CodePipeline client in the page's Webpack module cache
 * so GetPipelineState can be issued through the console's own SDK.
 */

let cachedCodePipelineClient: any = null;

/**
 * Searches Webpack modules cache for an existing AWS CodePipeline client.
 */
export function findCodePipelineClient(): any {
  if (cachedCodePipelineClient) {
    return cachedCodePipelineClient;
  }

  for (const key of Object.keys(window)) {
    if (key.startsWith('webpackChunk')) {
      const chunk = (window as any)[key];
      if (Array.isArray(chunk) && typeof chunk.push === 'function') {
        try {
          chunk.push([
            [Symbol()],
            {},
            (require: any) => {
              if (require && require.c) {
                for (const modId of Object.keys(require.c)) {
                  const exp = require.c[modId]?.exports;
                  if (!exp) {
                    continue;
                  }

                  if (typeof exp.getPipelineState === 'function') {
                    cachedCodePipelineClient = exp;
                    return;
                  }
                  if (
                    exp.CodePipeline &&
                    typeof exp.CodePipeline.prototype?.getPipelineState === 'function'
                  ) {
                    try {
                      cachedCodePipelineClient = new exp.CodePipeline();
                      return;
                    } catch (error) {
                      console.debug(
                        'AWS Favorites Quickbar: Failed to instantiate CodePipeline client',
                        error
                      );
                    }
                  }
                  if (exp.default && typeof exp.default.getPipelineState === 'function') {
                    cachedCodePipelineClient = exp.default;
                    return;
                  }
                }
              }
            }
          ]);
        } catch (error) {
          console.debug('AWS Favorites Quickbar: Failed to probe webpackChunk', error);
        }
      }
    }
  }

  return cachedCodePipelineClient;
}
