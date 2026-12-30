package com.mylearninghub.monitor

import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

data class ApiResult(
    val ok: Boolean,
    val statusCode: Int,
    val body: JSONObject?,
    val error: String? = null
)

object MonitorApiClient {
    private const val CONNECT_TIMEOUT_MS = 6_000
    private const val READ_TIMEOUT_MS = 8_000

    fun verifyToken(serverUrl: String, token: String): ApiResult {
        val payload = JSONObject().apply {
            put("clientType", "mobile")
            put("browserName", "Android")
        }
        return postJson("$serverUrl/api/monitor?action=ext-verify", token, payload)
    }

    fun sendMobileHeartbeat(serverUrl: String, token: String, payload: JSONObject): ApiResult {
        return postJson("$serverUrl/api/monitor?action=mobile-heartbeat", token, payload)
    }

    private fun postJson(urlStr: String, token: String, body: JSONObject): ApiResult {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("X-Extension-Token", token)
                setRequestProperty("User-Agent", "MLH-Android-Monitor/1.0")
            }

            conn.outputStream.use { os ->
                os.write(body.toString().toByteArray(Charsets.UTF_8))
                os.flush()
            }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.use { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText() }.orEmpty()
            val json = try {
                if (text.isNotBlank()) JSONObject(text) else null
            } catch (_: Exception) {
                null
            }
            if (code in 200..299) {
                ApiResult(ok = true, statusCode = code, body = json)
            } else {
                val errMsg = json?.optJSONObject("error")?.optString("message")?.takeIf { it.isNotBlank() }
                    ?: "HTTP $code"
                ApiResult(ok = false, statusCode = code, body = json, error = errMsg)
            }
        } catch (ex: Exception) {
            ApiResult(ok = false, statusCode = 0, body = null, error = ex.message ?: "Network error")
        } finally {
            conn?.disconnect()
        }
    }
}
