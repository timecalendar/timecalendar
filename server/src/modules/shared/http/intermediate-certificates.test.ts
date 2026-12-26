import { X509Certificate } from "node:crypto"
import tls from "node:tls"
import { INTERMEDIATE_CERTIFICATES } from "modules/shared/http/intermediate-certificates"

const commonName = (certificate: X509Certificate) =>
  /^CN=(.*)$/m.exec(certificate.subject)?.[1]

describe("intermediate certificates", () => {
  const certificates = INTERMEDIATE_CERTIFICATES.map(
    (pem) => new X509Certificate(pem),
  )

  it("holds only the certificates their issuers publish", () => {
    expect(
      Object.fromEntries(
        certificates.map((certificate) => [
          commonName(certificate),
          certificate.fingerprint256.replace(/:/g, "").toLowerCase(),
        ]),
      ),
    ).toEqual({
      "GEANT TLS RSA 1":
        "5b678dc44095a52895b63b31f27227f4b36c3e347491bf2bfa691837a5fb8c79",
      "GEANT TLS ECC 1":
        "6cdf0ba1711e856d228ba00ca04c5c1c3d79944c037b713b155a4ee4b47ec53c",
      GandiCert:
        "3337d4e4b4ef6a94f04915d2e86b1f8f47a3c83667da2519d9b95ae7270affe1",
      "Sectigo Public Server Authentication CA OV R36":
        "6542d176bed50f193c0ce297ae44ecd8a0a86bec2ede682769344059b4e78530",
      "Sectigo Public Server Authentication CA DV R36":
        "8c54c334b66ba4e426772af4a3f9136c19a1aec729fdb28c535c07a5a4ef22e0",
    })
  })

  it.each(
    certificates.map((certificate) => ({
      name: commonName(certificate),
      certificate,
    })),
  )(
    "$name is an intermediate signed by a root Node trusts, still valid in a month",
    ({ certificate }) => {
      const { ca, subject, issuer, validFrom, validTo } = certificate
      expect(ca).toBe(true)
      expect(subject).not.toBe(issuer)
      const roots = tls
        .getCACertificates("bundled")
        .map((pem) => new X509Certificate(pem))
        .filter(
          (root) =>
            certificate.checkIssued(root) && certificate.verify(root.publicKey),
        )
      expect(roots).toHaveLength(1)
      expect(Date.parse(validFrom)).toBeLessThan(Date.now())
      const inAMonth = Date.now() + 30 * 24 * 60 * 60 * 1000
      expect(Date.parse(validTo)).toBeGreaterThan(inAMonth)
    },
  )
})
