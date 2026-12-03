package com.mandaglobalvn.tallyshop.crypto

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 with the HMAC key's inner / outer pads hashed once, so every one of the 310 000 rounds is exactly
 * two SHA-256 compressions on int words — no JNI call, no allocation (B-17: the Mac.doFinal / platform
 * SecretKeyFactory paths took ~1.9 s on the emulator, 85 % of opening a backup). Plain JVM code: unit-run against
 * RFC 7914 vectors and the Mac loop with the local Kotlin compiler; TallyshopCryptoModule also checks it against the
 * Mac loop once per process before using it, and JS checks the module's answers (kdf.ts SELF_CHECK_VECTORS).
 */
internal object FastPbkdf2 {
  private val K = intArrayOf(
    0x428a2f98, 0x71374491, 0xb5c0fbcf.toInt(), 0xe9b5dba5.toInt(), 0x3956c25b, 0x59f111f1, 0x923f82a4.toInt(), 0xab1c5ed5.toInt(),
    0xd807aa98.toInt(), 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe.toInt(), 0x9bdc06a7.toInt(), 0xc19bf174.toInt(),
    0xe49b69c1.toInt(), 0xefbe4786.toInt(), 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152.toInt(), 0xa831c66d.toInt(), 0xb00327c8.toInt(), 0xbf597fc7.toInt(), 0xc6e00bf3.toInt(), 0xd5a79147.toInt(), 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e.toInt(), 0x92722c85.toInt(),
    0xa2bfe8a1.toInt(), 0xa81a664b.toInt(), 0xc24b8b70.toInt(), 0xc76c51a3.toInt(), 0xd192e819.toInt(), 0xd6990624.toInt(), 0xf40e3585.toInt(), 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814.toInt(), 0x8cc70208.toInt(), 0x90befffa.toInt(), 0xa4506ceb.toInt(), 0xbef9a3f7.toInt(), 0xc67178f2.toInt(),
  )
  private val IV = intArrayOf(
    0x6a09e667, 0xbb67ae85.toInt(), 0x3c6ef372, 0xa54ff53a.toInt(), 0x510e527f, 0x9b05688c.toInt(), 0x1f83d9ab, 0x5be0cd19,
  )
  private const val H_LEN = 32

  /** One SHA-256 compression: `state` (8 words) updated in place with block `w[0..15]`; `w` has room for 64 words. */
  private fun compress(state: IntArray, w: IntArray) {
    for (t in 16 until 64) {
      val x = w[t - 15]
      val y = w[t - 2]
      val s0 = Integer.rotateRight(x, 7) xor Integer.rotateRight(x, 18) xor (x ushr 3)
      val s1 = Integer.rotateRight(y, 17) xor Integer.rotateRight(y, 19) xor (y ushr 10)
      w[t] = w[t - 16] + s0 + w[t - 7] + s1
    }
    var a = state[0]
    var b = state[1]
    var c = state[2]
    var d = state[3]
    var e = state[4]
    var f = state[5]
    var g = state[6]
    var h = state[7]
    for (t in 0 until 64) {
      val s1 = Integer.rotateRight(e, 6) xor Integer.rotateRight(e, 11) xor Integer.rotateRight(e, 25)
      val ch = (e and f) xor (e.inv() and g)
      val t1 = h + s1 + ch + K[t] + w[t]
      val s0 = Integer.rotateRight(a, 2) xor Integer.rotateRight(a, 13) xor Integer.rotateRight(a, 22)
      val maj = (a and b) xor (a and c) xor (b and c)
      val t2 = s0 + maj
      h = g
      g = f
      f = e
      e = d + t1
      d = c
      c = b
      b = a
      a = t1 + t2
    }
    state[0] += a
    state[1] += b
    state[2] += c
    state[3] += d
    state[4] += e
    state[5] += f
    state[6] += g
    state[7] += h
  }

  /** SHA-256 state after one block of `key` (≤ 64 bytes, zero padded) xor `pad`. */
  private fun padState(key: ByteArray, pad: Int): IntArray {
    val w = IntArray(64)
    for (i in 0 until 64) {
      val k = if (i < key.size) key[i].toInt() and 0xff else 0
      w[i ushr 2] = w[i ushr 2] or ((k xor pad) shl (24 - 8 * (i and 3)))
    }
    val s = IV.copyOf()
    compress(s, w)
    return s
  }

  fun derive(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray {
    require(iterations >= 1) { "iterations must be >= 1" }
    // HMAC: a key longer than the block is hashed first; a short one is zero padded (also covers the empty password).
    val key = if (password.size > 64) java.security.MessageDigest.getInstance("SHA-256").digest(password) else password
    val inner = padState(key, 0x36)
    val outer = padState(key, 0x5c)
    // U1 = HMAC(P, S ‖ INT(i)) — variable length, once per block: the platform Mac.
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(if (password.isEmpty()) ByteArray(1) else password, "HmacSHA256"))

    val blocks = (keyLength + H_LEN - 1) / H_LEN
    val out = ByteArray(blocks * H_LEN)
    val u = IntArray(8)
    val t = IntArray(8)
    val st = IntArray(8)
    val w = IntArray(64)
    for (i in 1..blocks) {
      mac.update(salt)
      mac.update(byteArrayOf((i ushr 24).toByte(), (i ushr 16).toByte(), (i ushr 8).toByte(), i.toByte()))
      val u1 = mac.doFinal()
      for (k in 0 until 8) {
        u[k] = ((u1[4 * k].toInt() and 0xff) shl 24) or ((u1[4 * k + 1].toInt() and 0xff) shl 16) or
          ((u1[4 * k + 2].toInt() and 0xff) shl 8) or (u1[4 * k + 3].toInt() and 0xff)
        t[k] = u[k]
      }
      for (j in 1 until iterations) {
        // inner = SHA-256(ipad ‖ U): one block = U (8 words) ‖ 0x80 ‖ zeros ‖ bit length (64 + 32) * 8 = 768.
        System.arraycopy(inner, 0, st, 0, 8)
        System.arraycopy(u, 0, w, 0, 8)
        w[8] = Int.MIN_VALUE
        for (k in 9 until 15) w[k] = 0
        w[15] = 768
        compress(st, w)
        // outer = SHA-256(opad ‖ inner), the same shape.
        System.arraycopy(st, 0, w, 0, 8)
        w[8] = Int.MIN_VALUE
        for (k in 9 until 15) w[k] = 0
        w[15] = 768
        System.arraycopy(outer, 0, u, 0, 8)
        compress(u, w)
        for (k in 0 until 8) t[k] = t[k] xor u[k]
      }
      val base = (i - 1) * H_LEN
      for (k in 0 until 8) {
        out[base + 4 * k] = (t[k] ushr 24).toByte()
        out[base + 4 * k + 1] = (t[k] ushr 16).toByte()
        out[base + 4 * k + 2] = (t[k] ushr 8).toByte()
        out[base + 4 * k + 3] = t[k].toByte()
      }
    }
    return out.copyOf(keyLength)
  }
}
