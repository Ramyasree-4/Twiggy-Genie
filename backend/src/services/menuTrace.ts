// Opt-in diagnostics for tracing menu requests. Never include auth headers.
export function traceMenu(stage: string, details: Record<string, unknown>): void {
  if (process.env.TWIGGY_MENU_TRACE === 'true') {
    console.info('MENU_TRACE ' + JSON.stringify({ stage, ...details }));
  }
}
