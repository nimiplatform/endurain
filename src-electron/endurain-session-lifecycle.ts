export interface EndurainSessionLifecycleOptions {
  readonly onClearCredentials?: () => Promise<void> | void;
  readonly resetRenderer: () => void;
}

export interface EndurainSessionLifecycleController {
  readonly onSessionInvalidated: () => void;
}

export function createEndurainSessionLifecycleHandlers(
  options: EndurainSessionLifecycleOptions,
): EndurainSessionLifecycleController {
  return {
    onSessionInvalidated(): void {
      void Promise.resolve(options.onClearCredentials?.()).finally(() => {
        options.resetRenderer();
      });
    },
  };
}
