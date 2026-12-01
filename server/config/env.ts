/**
 * Boot-time environment diagnostics, structured JSON logger, and /healthz payload builder.
 * Never logs or exposes secret values.
 */

export interface EnvReadinessReport {
  ok: boolean;
  environment: string;
  nodeVersion: string;
  uptimeSeconds: number;
  integrations: {
    stripe: boolean;
    stripeWebhook: boolean;
    resend: boolean;
    googleMaps: boolean;
    gemini: boolean;
    templateSigningSecret: boolean;
  };
  warnings: string[];
}

export function evaluateEnvReadiness(
  env: NodeJS.ProcessEnv = process.env,
  uptimeSeconds: number = Math.round(process.uptime())
): EnvReadinessReport {
  const isProd = env.NODE_ENV === 'production';
  const integrations = {
    stripe: Boolean(env.STRIPE_SECRET_KEY?.trim()),
    stripeWebhook: Boolean(env.STRIPE_WEBHOOK_SECRET?.trim()),
    resend: Boolean(env.RESEND_API_KEY?.trim()),
    googleMaps: Boolean(
      env.GOOGLE_MAPS_API_KEY?.trim() || env.VITE_GOOGLE_MAPS_API_KEY?.trim()
    ),
    gemini: Boolean(env.GEMINI_API_KEY?.trim()),
    templateSigningSecret: Boolean(
      env.TEMPLATE_DOWNLOAD_SECRET?.trim() || env.STRIPE_SECRET_KEY?.trim()
    ),
  };

  const warnings: string[] = [];
  if (!integrations.stripe) warnings.push('STRIPE_SECRET_KEY is not configured');
  if (!integrations.stripeWebhook) warnings.push('STRIPE_WEBHOOK_SECRET is not configured');
  if (!integrations.resend) warnings.push('RESEND_API_KEY is not configured');
  if (!integrations.googleMaps) warnings.push('GOOGLE_MAPS_API_KEY is not configured');
  if (isProd && !env.TEMPLATE_DOWNLOAD_SECRET?.trim()) {
    warnings.push('TEMPLATE_DOWNLOAD_SECRET should be explicitly set in production');
  }

  return {
    ok: true,
    environment: isProd ? 'production' : env.NODE_ENV || 'development',
    nodeVersion: process.version,
    uptimeSeconds: Math.max(0, Math.round(uptimeSeconds)),
    integrations,
    warnings,
  };
}

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(meta ?? {}),
  };
  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}
