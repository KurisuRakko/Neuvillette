import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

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
