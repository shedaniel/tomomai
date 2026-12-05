import { z } from "zod";
import { API_ERROR_CODES, AUTH_UNAVAILABLE } from "./error-codes";
import { API_SCOPES, isInternalScope, type ScopeKey } from "./scopes";
import { getRegistry, isGameRoute, requiredScopes, routesByScope, type RouteSpec } from "./registry";
import { errorResponse } from "./schemas";
import "./specs";

/**
 * Build an OpenAPI 3.1 document derived from the route registry + scope
 * catalogue. The result is the single source of truth for the /developer
 * reference page and any external OpenAPI consumers (e.g. Stoplight, code
 * generators).
 */
export function buildOpenApiDocument(baseUrl: string) {
  const routes = getRegistry().filter((r) => !r.internal);
  const scopeRoutes = routesByScope();

  const securitySchemes = {
    BearerApiKey: {
      type: "http",
      scheme: "bearer",
      bearerFormat: "tomomai API key (tmk_…)",
      description:
        "Personal API key. Pass via `Authorization: Bearer tmk_…` or " +
        "`x-api-key: tmk_…`.",
    },
    OAuth2: {
      type: "oauth2",
      description: "OAuth 2.1 with mandatory PKCE.",
      flows: {
        authorizationCode: {
          authorizationUrl: `${baseUrl}/api/auth/oauth2/authorize`,
          tokenUrl: `${baseUrl}/api/auth/oauth2/token`,
          refreshUrl: `${baseUrl}/api/auth/oauth2/token`,
          scopes: Object.fromEntries(
            (Object.keys(API_SCOPES) as ScopeKey[])
              .filter((s) => !isInternalScope(s))
              .map((s) => [s, describeScope(s, scopeRoutes[s])]),
          ),
        },
      },
    },
  };

  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    const openapiPath = route.path; // already in {param} form
    if (!paths[openapiPath]) paths[openapiPath] = {};
    paths[openapiPath][route.method.toLowerCase()] = buildOperation(route);
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "tomomai API",
      description:
        "Public HTTP API for tomomai. Authenticate with a personal API key " +
        "or an OAuth 2.1 access token. See the [Developer Center](" +
        baseUrl +
        "/developer) for guides.",
      version: "1.0.0",
    },
    servers: [{ url: baseUrl, description: "Primary" }],
    components: {
      securitySchemes,
      schemas: {
        Error: safeJsonSchema(errorResponse),
      },
    },
    paths,
  };
}

function buildOperation(route: RouteSpec) {
  const operation: Record<string, unknown> = {
    tags: [route.tag],
    summary: route.summary,
    description: route.description,
    operationId: `${route.method.toLowerCase()}_${route.path
      .replace(/^\/api\/v1\/?/, "")
      .replace(/[/{}]/g, "_")}`,
    deprecated: route.deprecated ?? undefined,
    "x-tomomai-cost": route.cost,
  };

  // Security
  if (route.scope === "public") {
    operation.security = [];
  } else {
    const scopes = requiredScopes(route);
    operation.security = [
      { BearerApiKey: scopes },
      { OAuth2: scopes },
    ];
  }

  const parameters = [...parameterDocs(route.params, "path"), ...parameterDocs(route.query, "query")];
  if (parameters.length) operation.parameters = parameters;
  if (route.body) {
    operation.requestBody = { required: true, content: { "application/json": { schema: safeJsonSchema(route.body) } } };
  }

  // Responses
  const redirect = isGameRoute(route) && route.redirect;
  const responses: Record<string, unknown> = {
    "200": {
      description: redirect ? "The published object the redirect points to" : "Successful response",
      content: {
        "application/json": {
          schema: safeJsonSchema(route.response),
        },
      },
    },
  };
  if (route.scope !== "public") {
    responses["401"] = errorRef("Missing API key");
    responses["403"] = errorRef("Invalid or expired token, or missing required scope");
    responses["503"] = {
      ...errorRef(`${AUTH_UNAVAILABLE}: The token cannot be verified right now. It is not revoked, so retry after Retry-After`),
      headers: RETRY_AFTER,
    };
  }
  if (isGameRoute(route)) {
    responses["400"] = errorRef(`Invalid game, region, path, or query parameter (${apiErrorCodes(400).join(" or ")})`);
    responses["422"] = errorRef(`Game or capability unavailable (${apiErrorCodes(422).join(" or ")})`);
    if (redirect) {
      responses["302"] = { description: "Redirect to this game's published catalog object", headers: { Location: { schema: { type: "string", format: "uri" } } } };
    }
  }
  // Every /api route is limited per address, and keyed routes also per key, per user and per month.
  responses["429"] = {
    ...errorRef(route.scope === "public" ? "Too many requests from this address" : "Rate limit or monthly quota exceeded"),
    headers: RETRY_AFTER,
  };
  for (const [status, errors] of Map.groupBy(route.errors ?? [], error => error.status)) {
    const shared = responses[String(status)] as { description: string; headers?: typeof RETRY_AFTER } | undefined;
    const headers = shared?.headers ?? (errors.some(error => error.retryAfter) ? RETRY_AFTER : undefined);
    responses[String(status)] = {
      ...errorRef([shared && `${shared.description}.`, ...errors.map(error => `${error.code}: ${error.description}`)].filter(Boolean).join(" ")),
      ...(headers && { headers }),
    };
  }
  responses["500"] = errorRef("Internal server error");
  operation.responses = responses;

  return operation;
}

const RETRY_AFTER = { "Retry-After": { description: "Seconds to wait before retrying.", schema: { type: "integer" } } };

function apiErrorCodes(status: number): string[] {
  return API_ERROR_CODES.filter(error => error.status === status).map(error => error.code);
}

function describeScope(scope: ScopeKey, routes: string[] = []): string {
  const { description } = API_SCOPES[scope];
  return routes.length ? `${description} Grants ${new Intl.ListFormat("en").format(routes)}.` : description;
}

function errorRef(description: string) {
  return {
    description,
    content: {
      "application/json": { schema: { $ref: "#/components/schemas/Error" } },
    },
  };
}

export type ParameterDoc = {
  name: string;
  in: "path" | "query";
  required: boolean;
  description: string | undefined;
  schema: Record<string, unknown>;
};

/** A route's path or query parameters as OpenAPI parameter objects. The reference pages render the same objects. */
export function parameterDocs(schema: z.ZodObject | undefined, location: ParameterDoc["in"]): ParameterDoc[] {
  return Object.entries(schema?.shape ?? {}).map(([name, param]) => ({
    name,
    in: location,
    required: location === "path" || !param.safeParse(undefined).success,
    description: param.description,
    schema: safeJsonSchema(param),
  }));
}

function safeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  try {
    return z.toJSONSchema(schema, { target: "draft-2020-12" });
  } catch {
    return { type: "object" };
  }
}
