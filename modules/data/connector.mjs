/**
 * Pickle AI Village
 * DATA-02 | Read-only Data Connector
 * Version: 0.1.0
 * Dependencies: DATA-01
 *
 * Adapter-based connector.
 * No built-in credentials, external URLs,
 * persistent storage or write operations.
 */

import {
  SOURCE_STATUS,
  SOURCE_TYPE
} from "./registry.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const CONNECTOR_ERROR = Object.freeze({
  SOURCE_NOT_FOUND: "SOURCE_NOT_FOUND",
  SOURCE_DISABLED: "SOURCE_DISABLED",
  ADAPTER_NOT_CONFIGURED: "ADAPTER_NOT_CONFIGURED",
  ACCESS_DENIED: "ACCESS_DENIED",
  NETWORK_ERROR: "NETWORK_ERROR",
  INVALID_RESPONSE: "INVALID_RESPONSE",
  RATE_LIMITED: "RATE_LIMITED",
  TIMEOUT: "TIMEOUT",
  UNKNOWN_ERROR: "UNKNOWN_ERROR"
});

const ALLOWED_ERRORS = new Set(
  Object.values(CONNECTOR_ERROR)
);

const copy = value =>
  JSON.parse(JSON.stringify(value));

function connectorError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function normalizeError(error) {
  return ALLOWED_ERRORS.has(error?.code)
    ? error.code
    : CONNECTOR_ERROR.UNKNOWN_ERROR;
}

function registryError(code) {
  const supported = [
    "ACCESS_DENIED",
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
    "RATE_LIMITED",
    "UNKNOWN_ERROR"
  ];

  if (code === CONNECTOR_ERROR.TIMEOUT) {
    return "NETWORK_ERROR";
  }

  return supported.includes(code)
    ? code
    : "UNKNOWN_ERROR";
}

export function createDataConnector({
  registry,
  adapters = {},
  timeoutMs = 10000,
  staleAfterMs = 24 * 60 * 60 * 1000,
  clock = () => Date.now()
} = {}) {

  if (
    !registry ||
    typeof registry.get !== "function" ||
    typeof registry.recordCheck !== "function"
  ) {
    throw new Error("DATA_REGISTRY_REQUIRED");
  }

  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0
  ) {
    throw new Error("INVALID_TIMEOUT");
  }

  if (
    !Number.isFinite(staleAfterMs) ||
    staleAfterMs <= 0
  ) {
    throw new Error("INVALID_STALE_THRESHOLD");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const adapterMap = new Map();
  const inFlight = new Map();

  for (const [type, adapter] of
    Object.entries(adapters)) {

    if (!Object.values(SOURCE_TYPE).includes(type)) {
      throw new Error("INVALID_ADAPTER_TYPE");
    }

    if (typeof adapter !== "function") {
      throw new Error("INVALID_ADAPTER");
    }

    adapterMap.set(type, adapter);
  }

  function now() {
    return new Date(clock()).toISOString();
  }

  function failure(sourceId, code) {
    return {
      schemaVersion: SCHEMA_VERSION,
      sourceId,
      ok: false,
      status: "error",
      data: null,
      fetchedAt: now(),
      dataAsOf: null,
      isStale: null,
      errorCode: code
    };
  }

  function validateResponse(response) {
    if (
      !response ||
      typeof response !== "object" ||
      Array.isArray(response) ||
      !Object.prototype.hasOwnProperty.call(
        response,
        "data"
      )
    ) {
      throw connectorError(
        CONNECTOR_ERROR.INVALID_RESPONSE
      );
    }

    if (
      response.data === null ||
      typeof response.data !== "object"
    ) {
      throw connectorError(
        CONNECTOR_ERROR.INVALID_RESPONSE
      );
    }

    let data;

    try {
      data = copy(response.data);
    } catch {
      throw connectorError(
        CONNECTOR_ERROR.INVALID_RESPONSE
      );
    }

    const dataAsOf = response.dataAsOf == null
      ? null
      : Date.parse(response.dataAsOf);

    if (
      dataAsOf !== null &&
      (
        !Number.isFinite(dataAsOf) ||
        dataAsOf > clock()
      )
    ) {
      throw connectorError(
        CONNECTOR_ERROR.INVALID_RESPONSE
      );
    }

    return {
      data,
      dataAsOf: dataAsOf === null
        ? null
        : new Date(dataAsOf).toISOString(),
      isStale: dataAsOf === null
        ? null
        : clock() - dataAsOf >= staleAfterMs
    };
  }

  async function execute(source, adapter) {
    const controller = new AbortController();

    let timer;

    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(connectorError(
            CONNECTOR_ERROR.TIMEOUT
          ));
          controller.abort();
        }, timeoutMs);
      });

      const operation = Promise.resolve()
        .then(() => adapter({
          source: copy(source),
          signal: controller.signal,
          accessMode: "read_only"
        }));

      const response = await Promise.race([
        operation,
        timeout
      ]);

      const validated = validateResponse(response);

      const status = validated.isStale === true
        ? SOURCE_STATUS.STALE
        : SOURCE_STATUS.AVAILABLE;

      // Do not overwrite an explicitly disabled source.
      if (
        registry.get(source.id)?.status ===
          SOURCE_STATUS.DISABLED
      ) {
        return failure(
          source.id,
          CONNECTOR_ERROR.SOURCE_DISABLED
        );
      }

      registry.recordCheck(source.id, {
        status
      });

      return {
        schemaVersion: SCHEMA_VERSION,
        sourceId: source.id,
        ok: true,
        status,
        data: validated.data,
        fetchedAt: now(),
        dataAsOf: validated.dataAsOf,
        isStale: validated.isStale,
        errorCode: null
      };

    } catch (error) {
      const code = normalizeError(error);

      if (
        registry.get(source.id)?.status !==
          SOURCE_STATUS.DISABLED
      ) {
        registry.recordCheck(source.id, {
          status: SOURCE_STATUS.ERROR,
          errorCode: registryError(code)
        });
      }

      return failure(source.id, code);

    } finally {
      clearTimeout(timer);
    }
  }

  async function read(sourceId) {
    const source = registry.get(sourceId);

    if (!source) {
      return failure(
        sourceId,
        CONNECTOR_ERROR.SOURCE_NOT_FOUND
      );
    }

    if (source.status === SOURCE_STATUS.DISABLED) {
      return failure(
        sourceId,
        CONNECTOR_ERROR.SOURCE_DISABLED
      );
    }

    const adapter = adapterMap.get(source.type);

    if (!adapter) {
      // Missing adapter does not mean
      // the underlying source has failed.
      return failure(
        sourceId,
        CONNECTOR_ERROR.ADAPTER_NOT_CONFIGURED
      );
    }

    if (inFlight.has(sourceId)) {
      return copy(await inFlight.get(sourceId));
    }

    const operation = execute(source, adapter);

    inFlight.set(sourceId, operation);

    try {
      return copy(await operation);
    } finally {
      inFlight.delete(sourceId);
    }
  }

  function capabilities() {
    return {
      schemaVersion: SCHEMA_VERSION,
      accessMode: "read_only",
      configuredTypes: [...adapterMap.keys()],
      timeoutMs,
      staleAfterMs,
      persistentStorage: false,
      writeSupported: false
    };
  }

  return Object.freeze({
    read,
    capabilities
  });
}
