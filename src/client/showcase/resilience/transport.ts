import {
  resilienceApiPaths, type ApiErrorBody, type ChaosAction, type CorrectionRequest, type CorrectionResponse, type ResilienceState,
  type TransferRequest, type TransferResponse, type TurnRequest, type TurnResult
} from "../../../shared/ministry/resilience/contract";

/** Everything the lab needs from the resilience API. Tests inject a fake; the default talks to the server over HTTP. */
export interface ResilienceTransport {
  getState(): Promise<ResilienceState>;
  setChaos(action: ChaosAction): Promise<ResilienceState>;
  sendTurn(turn: TurnRequest): Promise<TurnResult>;
  transfer(request: TransferRequest): Promise<TransferResponse>;
  correct(request: CorrectionRequest): Promise<CorrectionResponse>;
}

export class TransportError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "TransportError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const isState = (value: unknown): value is ResilienceState =>
  isRecord(value) && value.synthetic === true && Array.isArray(value.dependencies) && isRecord(value.options) && isRecord(value.operationalPlane);

const isTurn = (value: unknown): value is TurnResult =>
  isRecord(value) && typeof value.callId === "string" && Array.isArray(value.stages) && Array.isArray(value.notices) && isRecord(value.operationalPlane);

const isTransfer = (value: unknown): value is TransferResponse =>
  isRecord(value) && Array.isArray(value.missingContext) && isRecord(value.before) && isRecord(value.carried) && isRecord(value.session);

const isCorrection = (value: unknown): value is CorrectionResponse =>
  isRecord(value) && typeof value.callId === "string" && typeof value.to === "string" && isRecord(value.session);

const isApiError = (value: unknown): value is ApiErrorBody => isRecord(value) && typeof value.error === "string";

export const createHttpTransport = (fetchImpl: typeof fetch = (...args) => fetch(...args)): ResilienceTransport => {
  const request = async <T>(path: string, guard: (value: unknown) => value is T, body?: unknown): Promise<T> => {
    let response: Response;
    try {
      response = await fetchImpl(path, body === undefined ? undefined : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
    } catch (error) {
      throw new TransportError(`The resilience API is unreachable (${error instanceof Error ? error.message : "network error"}).`);
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }
    if (!response.ok) {
      const detail = isApiError(payload) ? [payload.error, ...(payload.details ?? [])].join(" ") : `HTTP ${response.status}`;
      throw new TransportError(`The resilience API refused the request: ${detail}`, response.status);
    }
    if (!guard(payload)) throw new TransportError("The resilience API returned an unexpected response.", response.status);
    return payload;
  };

  return {
    getState: () => request(resilienceApiPaths.state, isState),
    setChaos: (action) => request(resilienceApiPaths.chaos, isState, action),
    sendTurn: (turn) => request(resilienceApiPaths.turn, isTurn, turn),
    transfer: (transferRequest) => request(resilienceApiPaths.transfer, isTransfer, transferRequest),
    correct: (correction) => request(resilienceApiPaths.correction, isCorrection, correction)
  };
};

export const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : "The resilience API could not be reached.";
