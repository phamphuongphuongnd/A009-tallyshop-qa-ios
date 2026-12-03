import CommonCrypto
import Compression
import CryptoKit
import ExpoModulesCore
import Foundation

/**
 * PBKDF2-HMAC-SHA256 for the backup password (A008 B-101) with CommonCrypto — same bytes in, same key out as @noble/hashes
 * in JS (old files stay readable). AsyncFunction runs on the module's queue, off the JS thread.
 */
public class TallyshopCryptoModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TallyshopCrypto")

    AsyncFunction("pbkdf2Sha256") { (passwordHex: String, saltHex: String, iterations: Int, keyLength: Int) throws -> String in
      guard iterations >= 1, iterations <= Int(UInt32.max), keyLength >= 1, keyLength <= 1024 else {
        throw Exception(name: "BadArgs", description: "bad iterations or key length")
      }
      guard let password = Self.bytes(passwordHex), let salt = Self.bytes(saltHex) else {
        throw Exception(name: "BadHex", description: "bad hex")
      }
      var out = [UInt8](repeating: 0, count: keyLength)
      let status = password.withUnsafeBytes { pw in
        salt.withUnsafeBufferPointer { s in
          CCKeyDerivationPBKDF(
            CCPBKDFAlgorithm(kCCPBKDF2),
            pw.baseAddress?.assumingMemoryBound(to: CChar.self), password.count,
            s.baseAddress, salt.count,
            CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations),
            &out, keyLength)
        }
      }
      guard Int(status) == kCCSuccess else {
        throw Exception(name: "Pbkdf2Failed", description: "CCKeyDerivationPBKDF \(status)")
      }
      return out.map { String(format: "%02x", $0) }.joined()
    }

    // B-17: opening a backup — AES-GCM and inflate were the slow part in JS (no JIT). JS self-checks both before use.
    AsyncFunction("aesGcmDecrypt") { (key: Data, nonce: Data, aad: Data, data: Data) throws -> Data in
      guard key.count == 32, data.count >= 16 else {
        throw Exception(name: "BadArgs", description: "bad key or data length")
      }
      let box = try AES.GCM.SealedBox(
        nonce: AES.GCM.Nonce(data: nonce),
        ciphertext: data.prefix(data.count - 16),
        tag: data.suffix(16))
      return try AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: aad)
    }

    AsyncFunction("inflateRaw") { (data: Data, size: Int) throws -> Data in
      guard size >= 0, size <= 512 * 1024 * 1024 else {
        throw Exception(name: "BadArgs", description: "bad size")
      }
      if size == 0 { return Data() }
      guard !data.isEmpty else {
        throw Exception(name: "InflateFailed", description: "no input")
      }
      // COMPRESSION_ZLIB = raw DEFLATE (RFC 1951), the zip method 8 stream.
      var out = Data(count: size)
      let written = out.withUnsafeMutableBytes { (dst: UnsafeMutableRawBufferPointer) -> Int in
        data.withUnsafeBytes { (src: UnsafeRawBufferPointer) -> Int in
          guard let d = dst.bindMemory(to: UInt8.self).baseAddress,
                let s = src.bindMemory(to: UInt8.self).baseAddress else { return 0 }
          return compression_decode_buffer(d, size, s, data.count, nil, COMPRESSION_ZLIB)
        }
      }
      guard written == size else {
        throw Exception(name: "InflateFailed", description: "inflated \(written) of \(size) bytes")
      }
      return out
    }

    // Making a backup (same reason): AES-GCM seal, raw DEFLATE, zip CRC-32, photo SHA-256. JS self-checks each.
    AsyncFunction("aesGcmEncrypt") { (key: Data, nonce: Data, aad: Data, data: Data) throws -> Data in
      guard key.count == 32 else {
        throw Exception(name: "BadArgs", description: "bad key length")
      }
      let box = try AES.GCM.seal(data, using: SymmetricKey(data: key), nonce: AES.GCM.Nonce(data: nonce), authenticating: aad)
      var out = Data(box.ciphertext)
      out.append(box.tag)
      return out
    }

    AsyncFunction("deflateRaw") { (data: Data, level: Int) throws -> Data in
      // Compression's COMPRESSION_ZLIB writes raw DEFLATE (its own fixed level; `level` is ignored here).
      if data.isEmpty { return Data([0x03, 0x00]) } // empty final block
      let capacity = data.count + data.count / 8 + 1024
      var out = Data(count: capacity)
      let written = out.withUnsafeMutableBytes { (dst: UnsafeMutableRawBufferPointer) -> Int in
        data.withUnsafeBytes { (src: UnsafeRawBufferPointer) -> Int in
          guard let d = dst.bindMemory(to: UInt8.self).baseAddress,
                let s = src.bindMemory(to: UInt8.self).baseAddress else { return 0 }
          return compression_encode_buffer(d, capacity, s, data.count, nil, COMPRESSION_ZLIB)
        }
      }
      guard written > 0 else {
        throw Exception(name: "DeflateFailed", description: "compression_encode_buffer returned 0")
      }
      return out.prefix(written)
    }

    AsyncFunction("crc32") { (data: Data) -> Double in
      return Double(Self.crc32(data))
    }

    AsyncFunction("sha256") { (data: Data) -> Data in
      return Data(SHA256.hash(data: data))
    }
  }

  private static let crcTable: [UInt32] = (0..<256).map { i -> UInt32 in
    var c = UInt32(i)
    for _ in 0..<8 { c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1) }
    return c
  }

  private static func crc32(_ data: Data) -> UInt32 {
    var c: UInt32 = 0xFFFFFFFF
    data.withUnsafeBytes { (buf: UnsafeRawBufferPointer) in
      for b in buf { c = crcTable[Int((c ^ UInt32(b)) & 0xFF)] ^ (c >> 8) }
    }
    return c ^ 0xFFFFFFFF
  }

  private static func bytes(_ hex: String) -> [UInt8]? {
    let chars = Array(hex.utf8)
    guard chars.count % 2 == 0 else { return nil }
    var out = [UInt8]()
    out.reserveCapacity(chars.count / 2)
    var i = 0
    while i < chars.count {
      guard let v = UInt8(String(decoding: chars[i..<i + 2], as: UTF8.self), radix: 16) else { return nil }
      out.append(v)
      i += 2
    }
    return out
  }
}
