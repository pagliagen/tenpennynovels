import { loadConfig } from './config';
import { connectStore } from './db';
import { createApi } from './http/api';
import { createHttpServer } from './http/server';
import { logger } from './shared/logger';

async function main(): Promise<void> {
  const config = loadConfig();
  const store = await connectStore(config.mongoUri);
  const api = await createApi(config, store);
  const server = createHttpServer(config.port, api.handle);
  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve));
  logger.info('bot-service attivo', { url: `http://${config.host}:${config.port}`, model: config.model, embed: config.embedModel, sorgente: config.sourceUri ? 'configurata' : 'assente' });

  const shutdown = async (): Promise<void> => {
    server.close();
    api.shutdown();
    await store.client.close().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((error: unknown) => {
  logger.error('Avvio fallito', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
