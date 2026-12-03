package com.mandaglobalvn.tallyshop.crypto

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.zip.Inflater
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) for the backup password (A008 B-101). The loop is written out over HMAC on the password's
 * BYTES: PBEKeySpec takes a char[] whose encoding into bytes has differed between Android versions, and the key must
 * match what @noble/hashes derives in JS (old files, other phones). AsyncFunction runs off the JS thread.
 *
 * B-17 (A13 release: opening a backup ~7 s): 310 000 rounds of Mac.doFinal cost one JNI round trip + a new array each.
 * A plain-ASCII password (each char = its byte in every encoding, so PBEKeySpec cannot change the bytes) goes to the
 * platform's PBKDF2WithHmacSHA256 in one call; anything else (or a platform that refuses) runs the loop, which now
 * reuses its buffer. JS checks both paths against known vectors before use (kdf.ts SELF_CHECK_VECTORS).
 */
class TallyshopCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TallyshopCrypto")

    AsyncFunction("pbkdf2Sha256") { passwordHex: String, saltHex: String, iterations: Int, keyLength: Int ->
      require(iterations >= 1) { "iterations must be >= 1" }
      require(keyLength in 1..1024) { "bad key length" }
      toHex(pbkdf2(fromHex(passwordHex), fromHex(saltHex), iterations, keyLength))
    }

    // B-17: opening a backup — AES-GCM and inflate were the slow part in JS (no JIT). JS self-checks both before use.
    AsyncFunction("aesGcmDecrypt") { key: ByteArray, nonce: ByteArray, aad: ByteArray, data: ByteArray ->
      aesGcmDecrypt(key, nonce, aad, data)
    }

    AsyncFunction("inflateRaw") { data: ByteArray, size: Int ->
      inflateRaw(data, size)
    }
  }

  companion object {
    private const val H_LEN = 32

    fun pbkdf2(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray {
      platformPbkdf2(password, salt, iterations, keyLength)?.let { return it }
      return pbkdf2Loop(password, salt, iterations, keyLength)
    }

    /** One platform call when every password byte is 1..127 (ASCII, no NUL); null = not taken, use the loop. */
    private fun platformPbkdf2(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray? {
      if (password.isEmpty() || salt.isEmpty()) return null
      for (b in password) if (b <= 0) return null
      val chars = CharArray(password.size) { i -> password[i].toInt().toChar() }
      val spec = PBEKeySpec(chars, salt, iterations, keyLength * 8)
      return try {
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        if (key != null && key.size == keyLength) key else null
      } catch (e: Exception) {
        null
      } finally {
        spec.clearPassword()
        chars.fill(0.toChar())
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
