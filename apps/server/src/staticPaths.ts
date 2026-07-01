import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

export type ProxyRuntimeVersions = {
  scramjet: string;
  controller: string;
};

function findPackageJsonPath(resolvedPath: string): string | null {
  let current = dirname(resolvedPath);
  while (current !== dirname(current)) {
    const candidate = join(current, "package.json");
    if (existsSync(candidate)) return candidate;
    current = dirname(current);
  }
  return null;
}

function readPackageVersionFromResolvedPath(resolvedPath: string): string {
  const packageJsonPath = findPackageJsonPath(resolvedPath);
  if (!packageJsonPath) return "unknown";

  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      version?: string;
    };
    return packageJson.version || "unknown";
  } catch {
    return "unknown";
  }
}

export function scramjetStaticPath(): string {
  return dirname(require.resolve("@mercuryworkshop/scramjet/bundled-wasm"));
}

export function scramjetControllerStaticPath(): string {
  return dirname(require.resolve("@mercuryworkshop/scramjet-controller"));
}

export function bareTransportStaticPath(): string {
  return join(
    dirname(require.resolve("@mercuryworkshop/bare-as-module3")),
    "../dist"
  );
}

export function proxyRuntimeVersions(): ProxyRuntimeVersions {
  return {
    scramjet: readPackageVersionFromResolvedPath(
      require.resolve("@mercuryworkshop/scramjet/bundled-wasm")
    ),
    controller: readPackageVersionFromResolvedPath(
      require.resolve("@mercuryworkshop/scramjet-controller")
    )
  };
}
