/**
 * The raw message of a failed request, in words that can be read aloud to a customer. What the server itself explained is
 * left as it said it; only what the browser or a proxy produced (a refused connection, a bare status code) is rewritten.
 */
export const plainFailure = (message: string): string => {
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "The server did not answer. Check that the API is running and the network is up.";
  }
  const status = message.match(/^Request failed with status (\d{3})$/)?.[1];
  if (status) return status.startsWith("5") ? "The server could not handle the request right now." : "The server refused the request.";
  return message;
};
