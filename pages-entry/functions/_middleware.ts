interface Env {
  LUMOS: Fetcher;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const headers = new Headers(request.headers);

  // Preserve the original public origin/host so the Worker can build
  // origin-aware Spotify callbacks, download links, and redirects.
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });

  return env.LUMOS.fetch(forwarded);
};
