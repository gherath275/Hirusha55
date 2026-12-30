import path from 'node:path';

const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  dataFile: env.DATA_FILE || path.join(process.cwd(), 'data', 'db.json'),
  sheetUrl: (env.APPS_SCRIPT_URL || '').trim(),
  sheetSecret: (env.APPS_SCRIPT_SECRET || '').trim(),
  masterEmail: (env.MASTER_ADMIN_EMAIL || 'gherath275@gmail.com').trim().toLowerCase(),
  masterPassword: env.MASTER_ADMIN_PASSWORD || '',
  sessionCookie: 'yte_session',
  playerSessionDays: 14,
  adminSessionHours: 12,
  clientDir: env.CLIENT_DIR || path.join(process.cwd(), 'dist', 'client'),
};

export const isProd = env.NODE_ENV === 'production';
export const sheetsEnabled =
  !!config.sheetUrl && !!config.sheetSecret && env.DB_DRIVER !== 'local';

/** Master admin password is only ever supplied by the deployment environment. */
export function masterPasswordConfigured(): boolean {
  return config.masterPassword.trim().length >= 6;
}
