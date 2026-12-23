import { BlockList, isIPv6 } from "node:net"
import { LinkRefusalReason } from "modules/shared/http/link-refusal"

const blockList = (...subnets: string[]) => {
  const list = new BlockList()
  for (const subnet of subnets) {
    const [network, prefix] = subnet.split("/")
    list.addSubnet(network, Number(prefix), isIPv6(network) ? "ipv6" : "ipv4")
  }
  return list
}

// IANA special-purpose address registries. BlockList also applies the IPv4
// rules to an IPv4 address mapped in IPv6 (::ffff:127.0.0.1).
const NON_PUBLIC: [LinkRefusalReason, BlockList][] = [
  ["loopback", blockList("127.0.0.0/8", "::1/128")],
  [
    "private",
    blockList("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"),
  ],
  ["carrier_nat", blockList("100.64.0.0/10")],
  // Holds the cloud metadata address, 169.254.169.254.
  ["link_local", blockList("169.254.0.0/16", "fe80::/10")],
  ["multicast", blockList("224.0.0.0/4", "ff00::/8")],
  [
    "reserved",
    blockList(
      "0.0.0.0/8",
      "192.0.0.0/24",
      "192.0.2.0/24",
      "192.88.99.0/24",
      "198.18.0.0/15",
      "198.51.100.0/24",
      "203.0.113.0/24",
      "240.0.0.0/4",
      "2001::/23",
      "2001:db8::/32",
      "2002::/16",
      "3fff::/20",
    ),
  ],
]

// The only IPv6 block given to public networks. Everything outside it is
// refused, which covers the other forms that hold an IPv4 address: compatible
// (::10.0.0.1), mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96).
const PUBLIC_IPV6 = blockList("2000::/3")

// Read from the environment and not from `config/constants`, which takes a
// missing NODE_ENV for "development": here a missing value allows nothing.
const isLoopbackAllowed = () =>
  process.env.NODE_ENV === "test" || process.env.NODE_ENV === "development"

/** Why the server must not connect to this IP address, if it must not. */
export const addressRefusal = (
  address: string,
): LinkRefusalReason | undefined => {
  const family = isIPv6(address) ? "ipv6" : "ipv4"
  const reason = NON_PUBLIC.find(([, list]) => list.check(address, family))?.[0]
  if (reason === "loopback" && isLoopbackAllowed()) return undefined
  if (reason) return reason
  return family === "ipv6" && !PUBLIC_IPV6.check(address, family)
    ? "reserved"
    : undefined
}
