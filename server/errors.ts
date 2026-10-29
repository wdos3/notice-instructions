export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AppError';
  }
}

/** Keep provider details (which can contain request data) out of public errors. */
export function providerError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const info = error && typeof error === 'object' ? error : {};
  const status = 'status' in info ? info.status : undefined;
  const name = 'name' in info ? info.name : undefined;
  const details =
    'error' in info && info.error && typeof info.error === 'object'
      ? info.error
      : {};
  const code =
    ('code' in info ? info.code : undefined) ??
    ('code' in details ? details.code : undefined);
  const message =
    'message' in details
      ? details.message
      : 'message' in info
        ? info.message
        : undefined;
  // Inspect only known categories; never reflect provider text, keys, or IDs.
  const diagnostic = typeof message === 'string' ? message.slice(0, 4000) : '';
  if ((status === 401 || status === 403) && code === 'invalid_api_key') {
    return new AppError(
      'API_INVALID_KEY',
      'OpenAI rejected the server API key. Replace OPENAI_API_KEY with an active project API key, then restart the server.',
      503,
      { cause: error },
    );
  }
  if ((status === 403 || status === 404) && code === 'model_not_found') {
    return new AppError(
      'API_MODEL_ACCESS',
      'The configured model was not found or this project cannot use it. Check OPENAI_MODEL and the project model permissions.',
      503,
      { cause: error },
    );
  }
  if (status === 401 || status === 403) {
    if (
      code === 'insufficient_permissions' ||
      /\binsufficient permissions\b|\bmissing scopes?\b/i.test(diagnostic)
    ) {
      return new AppError(
        'API_PERMISSION_DENIED',
        "The server API key lacks permissions required for analysis. Ask the project owner to check Responses API write access (api.responses.write), the key's scopes, and project roles.",
        503,
        { cause: error },
      );
    }
    if (
      code === 'unsupported_country_region_territory' ||
      /country, region, or territory (?:is )?not supported|unsupported country, region, or territory/i.test(
        diagnostic,
      )
    ) {
      return new AppError(
        'API_REGION_UNSUPPORTED',
        "OpenAI does not support API access from the server's current country or region. Check the supported regions and your server network configuration.",
        503,
        { cause: error },
      );
    }
    if (
      code === 'ip_not_authorized' ||
      /\bIP (?:address )?(?:is )?not authorized\b|\bIP allowlist\b/i.test(
        diagnostic,
      )
    ) {
      return new AppError(
        'API_IP_RESTRICTED',
        "The server's IP address is not allowed by the OpenAI project or organization. Ask its owner to check the configured IP allowlist.",
        503,
        { cause: error },
      );
    }
    if (/\bmust be a member of an organization\b/i.test(diagnostic)) {
      return new AppError(
        'API_ORGANIZATION_ACCESS',
        'This API account does not have the required organization access. Ask the organization owner to check membership and project access.',
        503,
        { cause: error },
      );
    }
  }
  if (status === 403) {
    return new AppError(
      'API_ACCESS_DENIED',
      "OpenAI denied this server access. Ask the developer to check the key's project and organization permissions, model access, and supported server region.",
      503,
      { cause: error },
    );
  }
  if (status === 401) {
    return new AppError(
      'API_AUTHENTICATION',
      'OpenAI rejected the server credentials. Ask the developer to check the active API key, its project and organization, and endpoint permissions, then restart the server.',
      503,
      { cause: error },
    );
  }
  if (status === 429) {
    return new AppError(
      'API_RATE_LIMIT',
      'The analysis service is busy or its usage limit has been reached. Please try again later.',
      429,
      { cause: error },
    );
  }
  if (
    name === 'APIConnectionTimeoutError' ||
    name === 'AbortError' ||
    status === 408
  ) {
    return new AppError(
      'API_TIMEOUT',
      'The analysis service timed out before finishing. Please try again shortly.',
      504,
      { cause: error },
    );
  }
  if (name === 'APIConnectionError') {
    return new AppError(
      'API_NETWORK',
      'The server could not reach the analysis service. Please try again shortly.',
      502,
      { cause: error },
    );
  }
  if (status === 400 || status === 404 || status === 422) {
    return new AppError(
      'MODEL_CONFIGURATION',
      'The configured model could not process this request. Ask the developer to check support for image input and structured output.',
      503,
      { cause: error },
    );
  }
  if (name === 'LengthFinishReasonError') {
    return new AppError(
      'OUTPUT_LIMIT',
      'This notice exceeded the result size limit. No incomplete instructions were shown. Ask the developer to review the output limit.',
      502,
      { cause: error },
    );
  }
  if (name === 'ContentFilterFinishReasonError') {
    return new AppError(
      'CONTENT_FILTER',
      'The analysis service could not complete this notice. Try another notice or contact the developer.',
      502,
      { cause: error },
    );
  }
  if (name === 'SyntaxError' || name === 'ZodError') {
    return new AppError(
      'MALFORMED_RESPONSE',
      'The analysis service returned an incomplete or invalid result. Please try again.',
      502,
      { cause: error },
    );
  }
  return new AppError(
    'API_SERVER_ERROR',
    'The analysis service could not complete this request. Please try again shortly.',
    502,
    { cause: error },
  );
}
