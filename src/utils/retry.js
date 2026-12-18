const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 2000;
const MAX_DELAY_MS = 5 * 60 * 1000;

export const calculateRetryDelay = (attemptNumber, retryAfter = null) => {
  const exponentialDelay = Math.min(
    BASE_DELAY_MS * Math.pow(2, attemptNumber - 1),
    MAX_DELAY_MS
  );

  const minimumDelay = exponentialDelay / 2;

  const jitteredDelay = Math.floor(
    minimumDelay + Math.random() * minimumDelay
  );

  // Respect the receiver's requested delay.
  const serverDelay = parseRetryAfter(retryAfter);

  if (serverDelay !== null) {
    return Math.max(jitteredDelay, serverDelay);
  }

  return jitteredDelay;
};

export const shouldRetry = (statusCode) => {
  if (!statusCode) return true;

  return (
    statusCode === 408 ||
    statusCode === 429 ||
    (statusCode >= 500 && statusCode <= 599)
  );
};

export const hasAttemptsRemaining = (attemptNumber) => {
  return attemptNumber < MAX_ATTEMPTS;
};

export const parseRetryAfter = (retryAfter) => {
  if (!retryAfter) return null;

  // Format 1: Number of seconds
  const seconds = Number(retryAfter);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }

  // Format 2: HTTP date
  const retryDate = Date.parse(retryAfter);

  if (Number.isNaN(retryDate)) {
    return null;
  }

  return Math.max(0, retryDate - Date.now());
};