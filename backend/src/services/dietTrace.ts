// Opt-in diagnostics. Do not log bearer tokens or full chat messages.
export function traceDiet(stage: string, details: Record<string, unknown>): void {
  if (process.env.TWIGGY_DIET_TRACE === 'true') {
    console.info('DIET_TRACE ' + JSON.stringify({ stage, ...details }));
  }
}
