import { lookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";
import { publicURL, ScoutError } from "../packages/scout/common.mjs";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
])
  blocked.addSubnet(address, prefix, "ipv4");
// Only global unicast IPv6, excluding protocol, documentation, and 6to4 ranges.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
])
  blocked.addSubnet(address, prefix, "ipv6");
export function isPublicAddress(address) {
  const family = isIP(address);
  return family === 4
    ? !blocked.check(address, "ipv4")
    : family === 6 &&
        globalV6.check(address, "ipv6") &&
        !blocked.check(address, "ipv6");
}

export function publicLookup(resolve = lookup) {
  return (hostname, options, callback) => {
    resolve(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) return callback(error);
      if (
        !addresses?.length ||
        addresses.some(({ address }) => !isPublicAddress(address))
      )
        return callback(
          new ScoutError("The source resolved to a non-public address."),
        );
      // Return exactly the checked addresses to the socket. There is no second
      // lookup between validation and connection that could rebind the hostname.
      if (options.all) callback(null, addresses);
      else callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

export function publicFetch(rawURL, options = {}) {
  const url = publicURL(rawURL);
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: "GET",
        headers: options.headers,
        signal: options.signal,
        lookup: publicLookup(),
        agent: false,
      },
      (res) => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          if (Array.isArray(value))
            value.forEach((v) => headers.append(name, v));
          else if (value !== undefined) headers.set(name, value);
        }
      if ([204, 205, 304].includes(res.statusCode)) res.resume();
      resolve(
          new Response(
            [204, 205, 304].includes(res.statusCode)
              ? null
              : Readable.toWeb(res),
            {
              status: res.statusCode,
              headers,
            },
          ),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}
