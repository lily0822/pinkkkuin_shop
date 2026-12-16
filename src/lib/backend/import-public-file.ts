import "server-only";

import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) blocked.addSubnet(address, prefix, "ipv4");

export function publicImportUrl(input: string) {
  if (input.length > 2048) throw new Error("網址過長。");
  const url = new URL(input);
  if (url.protocol !== "https:" || url.port || url.username || url.password
    || !url.hostname.includes(".") || isIP(url.hostname) || url.hostname.endsWith(".")
    || /\.(?:local|internal|localhost|test|onion|home\.arpa)$/i.test(url.hostname)) {
    throw new Error("請輸入公開網站的 HTTPS 網址。");
  }
  url.hash = "";
  return url;
}

export async function readPublicImportFile(input: string, maxBytes: number, accept: string, redirects = 3): Promise<{
  url: URL;
  bytes: Buffer;
  type: string;
}> {
  const url = publicImportUrl(input);
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  const addresses = await resolver.resolve4(url.hostname);
  if (!addresses.length || addresses.some((address) => blocked.check(address, "ipv4"))) {
    throw new Error("來源網址未指向可讀取的公開網站。");
  }

  const result = await new Promise<{ bytes: Buffer; type: string; location?: string }>((resolve, reject) => {
    const req = request(url, {
      agent: false,
      family: 4,
      signal: AbortSignal.timeout(7500),
      // 老實標明是辦公室的匯入程式（Shopify 會擋掉完全沒有 User-Agent 的請求）
      headers: { accept, "accept-language": "ja-JP,ja;q=0.9", "user-agent": "PinkkkuinOffice/1.0" },
      // DNS is checked above, and this connection uses that exact address.
      lookup: (_hostname, _options, callback) => callback(null, addresses[0], 4),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        res.resume();
        resolve({ bytes: Buffer.alloc(0), type: "", location: res.headers.location });
        return;
      }
      if (status !== 200 || Number(res.headers["content-length"] ?? 0) > maxBytes) {
        res.destroy();
        reject(new Error(status === 429 ? "來源網站暫時限制讀取，請稍後重試。" : status !== 200 ? `來源回傳 HTTP ${status}。` : "來源檔案過大。"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          reject(new Error("來源檔案過大。"));
          req.destroy();
        } else chunks.push(chunk);
      });
      res.on("end", () => resolve({ bytes: Buffer.concat(chunks), type: res.headers["content-type"] || "" }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });

  if (!result.location) return { ...result, url };
  if (!redirects) throw new Error("來源轉址過多。");
  return readPublicImportFile(new URL(result.location, url).href, maxBytes, accept, redirects - 1);
}
