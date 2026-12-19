import type { BotEnvironment } from '../bot/environment';
import { logger } from '../shared/logger';

/**
 * Il meteo di Londra da Open-Meteo, in frasi per il bot. È l'unica uscita in rete del servizio ed è facoltativa:
 * senza risposta il bot NON indovina il tempo, ammette di non saperlo. In prova si può forzare a mano (`WeatherSource.override`).
 */
export type Condition = 'clear' | 'cloudy' | 'fog' | 'rain';
export const CONDITIONS: readonly Condition[] = ['clear', 'cloudy', 'fog', 'rain'];

const CONDITION: Record<Condition, { description: string; words: string[]; modifier: number }> = {
  clear: { description: 'il cielo è sereno', words: ['sereno', 'sole'], modifier: +2 },
  cloudy: { description: 'il cielo è coperto', words: ['coperto', 'nuvole', 'nuvoloso'], modifier: +1 },
  fog: { description: "c'è nebbia", words: ['nebbia'], modifier: -1 },
  rain: { description: 'piove', words: ['piove', 'pioggia', 'pioggerella'], modifier: 0 },
};

/** Codice WMO di Open-Meteo → condizione. La neve conta come pioggia (Londra vittoriana); il resto, nebbia. */
export function mapWeatherCode(code: number): Condition {
  if (code <= 1) return 'clear';
  if (code <= 3) return 'cloudy';
  if (code >= 45 && code <= 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 71 && code <= 77) || (code >= 80 && code <= 99)) return 'rain';
  return 'fog';
}

/** Com'è la temperatura a sentirla, senza numeri. */
export function feelsLike(temperature: number): string {
  if (temperature <= 2) return 'fa un freddo gelido';
  if (temperature <= 8) return 'fa freddo';
  if (temperature <= 14) return 'fa fresco';
  if (temperature <= 20) return 'il tempo è mite';
  return 'fa caldo';
}

export function toBotEnvironment(condition: Condition, rawTemperature: number): BotEnvironment {
  const c = CONDITION[condition];
  return { condition, description: c.description, feel: feelsLike(Math.round(rawTemperature + c.modifier)), words: c.words };
}

const TTL_MS = 30 * 60 * 1000;
const URL_ = 'https://api.open-meteo.com/v1/forecast?latitude=51.5074&longitude=-0.1278&current=temperature_2m,weather_code&timezone=Europe/London';

export class WeatherSource {
  private cache: { at: number; value: BotEnvironment } | null = null;
  private forced: BotEnvironment | null = null;

  constructor(private enabled = true, private readonly fetchImpl: typeof fetch = fetch) {}

  /** Accende o spegne la chiamata a Open-Meteo (le impostazioni del sito). Spenta, il bot non sa che tempo fa. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Forza un tempo (solo per provare); `null` torna al meteo vero. */
  override(condition: Condition | null, temperature = 12): void {
    this.forced = condition ? toBotEnvironment(condition, temperature) : null;
  }

  get forcedCondition(): Condition | null {
    return (this.forced?.condition as Condition | undefined) ?? null;
  }

  async current(): Promise<BotEnvironment | null> {
    if (this.forced) return this.forced;
    if (!this.enabled) return null;
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.value;
    try {
      const response = await this.fetchImpl(URL_, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`Open-Meteo ${response.status}`);
      const data = (await response.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
      const { temperature_2m: t, weather_code: code } = data.current ?? {};
      if (typeof t !== 'number' || typeof code !== 'number') throw new Error('risposta inattesa');
      const value = toBotEnvironment(mapWeatherCode(code), t);
      this.cache = { at: Date.now(), value };
      return value;
    } catch (error: unknown) {
      logger.warn('Meteo non disponibile', { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }
}
