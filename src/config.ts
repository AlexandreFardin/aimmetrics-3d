export const APP_NAME = 'AimMetrics 3D';
export const APP_SUBTITLE = 'Pesquisa de Mira & Mouse';

/**
 * Cole aqui a URL do seu Web App do Google Apps Script (termina com /exec)
 * OU defina a variável de ambiente VITE_CLOUD_ENDPOINT_URL no GitHub Actions.
 * Veja o passo a passo completo em GUIA_PUBLICACAO.md.
 */
const DEFAULT_CLOUD_ENDPOINT_URL =
  'https://script.google.com/macros/s/AKfycbwpNxw--fLLwzrmv9JxenZOd1n0RdWXs9Ny65TRsQ9euaHf_QcY3UjgN0WgLVRodObywg/exec';

export function getCloudEndpointUrl(): string {
  // 1. Optional URL override (?endpoint=https://script.google.com/...)
  try {
    const params = new URLSearchParams(window.location.search);
    const override = params.get('endpoint');
    if (override && override.startsWith('https://')) {
      return override.trim();
    }
  } catch {
    // Ignore URL parsing errors
  }

  // 2. Vite build-time env var (ideal for GitHub Actions Secret)
  const envUrl = (import.meta.env.VITE_CLOUD_ENDPOINT_URL as string | undefined)?.trim();
  if (envUrl && envUrl.startsWith('https://')) {
    return envUrl;
  }

  // 3. Direct fallback in config.ts
  return DEFAULT_CLOUD_ENDPOINT_URL.trim();
}
