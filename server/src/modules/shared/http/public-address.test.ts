import { addressRefusal } from "modules/shared/http/public-address"

describe("addressRefusal", () => {
  const nodeEnv = process.env.NODE_ENV
  afterEach(() => {
    process.env.NODE_ENV = nodeEnv
  })

  it.each([
    ["127.0.0.1", "loopback"],
    ["127.255.255.254", "loopback"],
    ["::1", "loopback"],
    ["::ffff:127.0.0.1", "loopback"],
    ["::ffff:7f00:1", "loopback"],
    ["10.245.0.1", "private"],
    ["172.16.0.1", "private"],
    ["172.31.255.255", "private"],
    ["192.168.1.1", "private"],
    ["fd00:ec2::254", "private"],
    ["fc00::1", "private"],
    ["::ffff:10.0.0.1", "private"],
    ["100.64.0.1", "carrier_nat"],
    ["100.127.255.255", "carrier_nat"],
    ["169.254.169.254", "link_local"],
    ["::ffff:a9fe:a9fe", "link_local"],
    ["fe80::1", "link_local"],
    ["febf::1", "link_local"],
    ["224.0.0.1", "multicast"],
    ["ff02::1", "multicast"],
    ["0.0.0.0", "reserved"],
    ["::", "reserved"],
    ["192.0.0.192", "reserved"],
    ["192.0.2.1", "reserved"],
    ["198.18.0.1", "reserved"],
    ["198.51.100.1", "reserved"],
    ["203.0.113.1", "reserved"],
    ["255.255.255.255", "reserved"],
    ["::10.0.0.1", "reserved"],
    ["::ffff:0:10.0.0.1", "reserved"],
    ["64:ff9b::a00:1", "reserved"],
    ["64:ff9b:1::a00:1", "reserved"],
    ["2002:a00:1::1", "reserved"],
    ["2001:0:4136:e378:8000:63bf:f5ff:fffe", "reserved"],
    ["2001:db8::1", "reserved"],
    ["fec0::1", "reserved"],
  ])("refuses %s as %s", (address, reason) => {
    process.env.NODE_ENV = "production"
    expect(addressRefusal(address)).toBe(reason)
  })

  it.each([
    "1.1.1.1",
    "9.255.255.255",
    "11.0.0.0",
    "100.63.255.255",
    "100.128.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "192.167.255.255",
    "223.255.255.255",
    "2606:4700:4700::1111",
    "2001:660::1",
  ])("accepts the public address %s", (address) => {
    process.env.NODE_ENV = "production"
    expect(addressRefusal(address)).toBeUndefined()
  })

  it.each(["test", "development"])("allows only loopback in %s", (env) => {
    process.env.NODE_ENV = env
    expect(addressRefusal("127.0.0.1")).toBeUndefined()
    expect(addressRefusal("::1")).toBeUndefined()
    expect(addressRefusal("10.0.0.1")).toBe("private")
    expect(addressRefusal("169.254.169.254")).toBe("link_local")
    expect(addressRefusal("0.0.0.0")).toBe("reserved")
  })
})
