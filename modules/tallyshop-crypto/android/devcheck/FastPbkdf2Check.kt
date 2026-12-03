/*
 * Dev check for FastPbkdf2.kt on a PC (NOT built by Gradle — outside src/). B-17.
 * Checks the JS self-check vectors, 400 random inputs against the Mac loop, and times 310 000 rounds.
 * Run (JDK 17 + the Kotlin compiler Gradle caches under ~/.gradle; CP = compiler-embeddable + stdlib + script-runtime +
 * reflect + daemon-embeddable + trove4j + annotations + coroutines jars):
 *   java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -cp kotlin-stdlib.jar  *     ../src/main/java/com/mandaglobalvn/tallyshop/crypto/FastPbkdf2.kt FastPbkdf2Check.kt -d out
 *   java -cp "out;kotlin-stdlib.jar" com.mandaglobalvn.tallyshop.crypto.FastPbkdf2CheckKt
 * 2026-12-03, this PC: vectors OK, 400/400 equal, 310 000 rounds fast 255 ms vs Mac loop 409 ms (desktop JIT + SHA
 * instructions; on Android the Mac loop also pays a JNI call per round).
 */
package com.mandaglobalvn.tallyshop.crypto

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.random.Random

fun loop(password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int): ByteArray {
  val mac = Mac.getInstance("HmacSHA256")
  mac.init(SecretKeySpec(if (password.isEmpty()) ByteArray(1) else password, "HmacSHA256"))
  val blocks = (keyLength + 31) / 32
  val out = ByteArray(blocks * 32)
  for (i in 1..blocks) {
    mac.update(salt)
    mac.update(byteArrayOf((i ushr 24).toByte(), (i ushr 16).toByte(), (i ushr 8).toByte(), i.toByte()))
    var u = mac.doFinal()
    val t = u.copyOf()
    for (j in 1 until iterations) { u = mac.doFinal(u); for (k in 0 until 32) t[k] = (t[k].toInt() xor u[k].toInt()).toByte() }
    System.arraycopy(t, 0, out, (i - 1) * 32, 32)
  }
  return out.copyOf(keyLength)
}
fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
fun unhex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

fun main() {
  val vectors = listOf(
    arrayOf("706173737764", "73616c74", "1", "64", "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783"),
    arrayOf("74616c6c7973686f702d6b64662d73656c662d636865636b", "30313233343536373839616263646566", "1000", "32", "5a31aeb3647545bdac6e0aab5ef279456377fcc310c60a148bd2dec4bbf800a7"),
    arrayOf("70c3a4737377c3b6726420e697a5e69cac", "73616c742dc3bc", "2", "32", "e17b39df103d0ab402ed662ae2e568ca7ca54aab77135f263b74b4dcc8d3e869"),
  )
  for (v in vectors) {
    val got = hex(FastPbkdf2.derive(unhex(v[0]), unhex(v[1]), v[2].toInt(), v[3].toInt()))
    println("vector ${v[2]} rounds: " + if (got == v[4]) "OK" else "FAIL $got")
  }
  val r = Random(7)
  var bad = 0
  for (n in 0 until 400) {
    val pw = r.nextBytes(r.nextInt(0, 101))
    val salt = r.nextBytes(r.nextInt(1, 40))
    val it = r.nextInt(1, 60)
    val len = r.nextInt(1, 65)
    if (!FastPbkdf2.derive(pw, salt, it, len).contentEquals(loop(pw, salt, it, len))) bad++
  }
  println("random vs Mac loop: ${400 - bad}/400 equal")
  val pw = "perfpass1".toByteArray(); val salt = ByteArray(16) { it.toByte() }
  repeat(2) { FastPbkdf2.derive(pw, salt, 20000, 32); loop(pw, salt, 20000, 32) }
  var t = System.nanoTime(); val a = FastPbkdf2.derive(pw, salt, 310000, 32); val fast = (System.nanoTime() - t) / 1e6
  t = System.nanoTime(); val b = loop(pw, salt, 310000, 32); val slow = (System.nanoTime() - t) / 1e6
  println("310000 rounds: fast=${"%.0f".format(fast)} ms, Mac loop=${"%.0f".format(slow)} ms, equal=${a.contentEquals(b)}")
}
