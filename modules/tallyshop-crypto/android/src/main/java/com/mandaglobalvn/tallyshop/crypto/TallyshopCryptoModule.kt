package com.mandaglobalvn.tallyshop.crypto

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.zip.CRC32
import java.util.zip.Deflater
import java.util.zip.Inflater
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) for the backup password (A008 B-101). The loop is written out over HMAC on the password's
 * BYTES: PBEKeySpec takes a char[] whose encoding into bytes has differed between Android versions, and the key must
 * match what @noble/hashes derives in JS (old files, other phones). AsyncFunction runs off the JS thread.
 *
 * B-17: 310 000 rounds of Mac.doFinal cost a JNI round trip each (~1.9 s on the emulator, 85 % of opening a backup).
 * FastPbkdf2 does the rounds in plain Kotlin once it matches the loop in this process; JS still checks the answers
 * against known vectors before use (kdf.ts SELF_CHECK_VECTORS).
 */
class TallyshopCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TallyshopCrypto")

    AsyncFunction("pbkdf2Sha256") { passwordHex: String, saltHex: String, iterations: Int, keyLength: Int ->
      require(iterations >= 1) { "iterations must be >= 1" }
      require(keyLength in 1..1024) { "bad key length" }
      toHex(pbkdf2(fromHex(passwordHex), fromHex(saltHex), iterations, keyLength))
    }

    // B-17 perf trace: which PBKDF2 this process picked and the 20k-round timings it was picked on.
    AsyncFunction("pbkdf2Info") { ->
      kdfChoice.toString()
    }

    // B-17: opening a backup — AES-GCM and inflate were the slow part in JS (no JIT). JS self-checks both before use.
    AsyncFunction("aesGcmDecrypt") { key: ByteArray, nonce: ByteArray, aad: ByteArray, data: ByteArray ->
      aesGcmDecrypt(key, nonce, aad, data)
    }

    AsyncFunction("inflateRaw") { data: ByteArray, size: Int ->
      inflateRaw(data, size)
    }

    // Making a backup (same reason): AES-GCM seal, raw DEFLATE, zip CRC-32, photo SHA-256. JS self-checks each.
    AsyncFunction("aesGcmEncrypt") { key: ByteArray, nonce: ByteArray, aad: ByteArray, data: ByteArray ->
      aesGcmEncrypt(key, nonce, aad, data)
    }

    AsyncFunction("deflateRaw") { data: ByteArray, level: Int ->
      deflateRaw(data, level)
    }

    AsyncFunction("crc32") { data: ByteArray ->
      val c = CRC32()
      c.update(data)
      c.value.toDouble()
    }

    AsyncFunction("sha256") { data: ByteArray ->
      MessageDigest.getInstance("SHA-256").digest(data)
    }
  }

  companion object {
    private const val H_LEN = 32

    fun pbkdf2(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray =
      if (kdfChoice.useFast) FastPbkdf2.derive(password, salt, iterations, keyLength) else pbkdf2Loop(password, salt, iterations, keyLength)

    /** Which PBKDF2 this process uses and why (for the JS perf trace). */
    class KdfChoice(val useFast: Boolean, val fastMs: Double, val loopMs: Double, val equal: Boolean) {
      override fun toString() = "use=${if (useFast) "fast" else "loop"} equal=$equal fast8k=${"%.1f".format(fastMs)}ms loop8k=${"%.1f".format(loopMs)}ms"
    }

    /**
     * Picked once per process (B-17): FastPbkdf2 (pure Kotlin, two SHA-256 compressions a round) must equal the Mac loop
     * on a long password (hashed key), a non-ASCII one and two output blocks; then both are timed for 8 000 rounds on
     * THIS phone and the faster is used (the Mac loop pays a JNI call per round, FastPbkdf2 runs SHA-256 in ART code).
     */
    val kdfChoice: KdfChoice by lazy {
      try {
        val cases = listOf(
          Triple("tallyshop-kdf-self-check".toByteArray(), "0123456789abcdef".toByteArray(), 1000),
          Triple("pässwörd 日本".toByteArray(Charsets.UTF_8), "salt-ü".toByteArray(Charsets.UTF_8), 3),
          Triple(ByteArray(80) { (it * 7).toByte() }, ByteArray(16) { it.toByte() }, 17),
        )
        val equal = cases.all { (p, s, n) -> FastPbkdf2.derive(p, s, n, 64).contentEquals(pbkdf2Loop(p, s, n, 64)) }
        if (!equal) return@lazy KdfChoice(false, 0.0, 0.0, false)
        val p = "speed-check".toByteArray()
        val s = ByteArray(16) { it.toByte() }
        var t = System.nanoTime()
        FastPbkdf2.derive(p, s, 8_000, 32)
        val fastMs = (System.nanoTime() - t) / 1e6
        t = System.nanoTime()
        pbkdf2Loop(p, s, 8_000, 32)
        val loopMs = (System.nanoTime() - t) / 1e6
        KdfChoice(fastMs < loopMs, fastMs, loopMs, true)
      } catch (e: Exception) {
        KdfChoice(false, 0.0, 0.0, false)
      }
    }

    fun pbkdf2Loop(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray {
      val mac = Mac.getInstance("HmacSHA256")
      // SecretKeySpec refuses an empty key; HMAC pads a short key with zeros, so one zero byte is the same key.
      mac.init(SecretKeySpec(if (password.isEmpty()) ByteArray(1) else password, "HmacSHA256"))
      val blocks = (keyLength + H_LEN - 1) / H_LEN
      val out = ByteArray(blocks * H_LEN)
      for (i in 1..blocks) {
        mac.update(salt)
        mac.update(byteArrayOf((i ushr 24).toByte(), (i ushr 16).toByte(), (i ushr 8).toByte(), i.toByte()))
        val u = mac.doFinal()
        val t = u.copyOf()
        for (j in 1 until iterations) {
          // Same as u = mac.doFinal(u), without a new array per round.
          mac.update(u)
          mac.doFinal(u, 0)
          for (k in 0 until H_LEN) t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
        }
        System.arraycopy(t, 0, out, (i - 1) * H_LEN, H_LEN)
      }
      return out.copyOf(keyLength)
    }

    /** `data` = ciphertext + 16-byte tag (as @noble/ciphers gcm writes it). Throws AEADBadTagException on a bad tag. */
    fun aesGcmDecrypt(key: ByteArray, nonce: ByteArray, aad: ByteArray, data: ByteArray): ByteArray {
      require(key.size == 32) { "key must be 32 bytes" }
      require(data.size >= 16) { "data shorter than the tag" }
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
      cipher.updateAAD(aad)
      return cipher.doFinal(data)
    }

    /** Ciphertext + 16-byte tag (as @noble/ciphers gcm writes it). */
    fun aesGcmEncrypt(key: ByteArray, nonce: ByteArray, aad: ByteArray, data: ByteArray): ByteArray {
      require(key.size == 32) { "key must be 32 bytes" }
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
      cipher.updateAAD(aad)
      return cipher.doFinal(data)
    }

    /** Raw DEFLATE (zip method 8, no zlib header). */
    fun deflateRaw(data: ByteArray, level: Int): ByteArray {
      val deflater = Deflater(level.coerceIn(0, 9), true)
      try {
        deflater.setInput(data)
        deflater.finish()
        val out = ByteArrayOutputStream(maxOf(64, data.size / 4))
        val buf = ByteArray(64 * 1024)
        while (!deflater.finished()) {
          val n = deflater.deflate(buf)
          if (n > 0) out.write(buf, 0, n)
        }
        return out.toByteArray()
      } finally {
        deflater.end()
      }
    }

    /** Raw DEFLATE (zip method 8) to exactly `size` bytes; anything else throws. */
    fun inflateRaw(data: ByteArray, size: Int): ByteArray {
      require(size in 0..(512 * 1024 * 1024)) { "bad size" }
      val out = ByteArray(size)
      if (size == 0) return out
      val inflater = Inflater(true)
      try {
        // nowrap mode may need one extra byte after the stream (java.util.zip.Inflater docs).
        val input = data.copyOf(data.size + 1)
        inflater.setInput(input)
        var n = 0
        while (n < size) {
          val r = inflater.inflate(out, n, size - n)
          if (r == 0) break // finished, out of input, or needs a dictionary: never loop on no progress
          n += r
        }
        require(n == size) { "inflated size mismatch" }
        return out
      } finally {
        inflater.end()
      }
    }

    private fun fromHex(s: String): ByteArray {
      require(s.length % 2 == 0) { "odd hex length" }
      return ByteArray(s.length / 2) { i -> s.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
    }

    private fun toHex(b: ByteArray): String {
      val sb = StringBuilder(b.size * 2)
      for (x in b) sb.append(String.format("%02x", x.toInt() and 0xff))
      return sb.toString()
    }
  }
}
