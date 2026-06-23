/// <reference types="vite/client" />

declare module "@mercuryworkshop/bare-as-module3" {
  type BareHeaders = Record<string, string | string[]>;
  type BareBody = ReadableStream | ArrayBuffer | Blob | string;

  export default class BareClient {
    ready: boolean;
    constructor(server: URL);
    init(): Promise<void>;
    connect(
      url: URL,
      protocols: string[],
      requestHeaders: BareHeaders,
      onopen: (protocol: string) => void,
      onmessage: (data: Blob | ArrayBuffer | string) => void,
      onclose: (code: number, reason: string) => void,
      onerror: (error: string) => void
    ): [
      (data: Blob | ArrayBuffer | string) => void,
      (code: number, reason: string) => void
    ];
    request(
      remote: URL,
      method: string,
      body: BodyInit | null,
      headers: BareHeaders,
      signal: AbortSignal | undefined
    ): Promise<{
      body: BareBody;
      headers: BareHeaders;
      status: number;
      statusText: string;
    }>;
  }
}
