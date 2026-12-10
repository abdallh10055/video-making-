const owner = process.env.GITHUB_OWNER;
const repo = process.env.GITHUB_REPO;

export function repositoryReady() {
  return Boolean(owner && repo && process.env.GITHUB_TOKEN);
}

export async function github(path, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `GitHub API returned ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

export function setupError() {
  return Response.json(
    { error: "إعداد GitHub غير مكتمل. راجع متغيرات GITHUB_OWNER وGITHUB_REPO وGITHUB_TOKEN." },
    { status: 503 },
  );
}
