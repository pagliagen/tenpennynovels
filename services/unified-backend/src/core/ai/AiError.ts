/** Errore da mostrare a una persona: il messaggio è già in italiano e senza dettagli tecnici. */
export class AiGatewayError extends Error {
  constructor(readonly userMessage: string, readonly status: number, readonly code?: string) {
    super(userMessage);
  }
}
